"use server";

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { coldCallLeads, inquiries, outreachStatuses, prospects, touchEvents, type TouchKind } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import {
  isChannel,
  listTagFromImport,
  isLinkedinStatus,
  isSequenceKey,
  isStepKey,
  nextAction,
  pathwayOf,
  primaryOf,
  sequenceIndex,
  stepChannel,
  type LinkedinStatus,
  type StepKey,
} from "@/lib/cadence";
import { IMPORT_FIELDS, mapRows, parseCsv, type ImportField } from "@/lib/csv";
import { linkedinKey } from "@/lib/dedupe";
import { appTimeZone, todayISO } from "@/lib/dates";
import { fetchSheetCsv } from "@/lib/sheets";
import { accessToken, createDraft, threadMessages } from "@/lib/gmail";
import {
  buildFollowUpBody,
  buildInterviewEmail,
  buildLoomEmail,
  firstEmailSubject,
  firstNameOf,
  isOutreachType,
  replySubject,
} from "@/lib/outreach-templates";
import { ensureDailyBatches, saveEmailBatchSizes } from "@/lib/outreach-batches";
import { checkReplies } from "@/lib/reply-check";
import { mailtoHref, safeWebUrl } from "@/lib/links";
import { EMAIL_FOLLOW_UP_TOUCHPOINT, metaAdsLabel } from "@/lib/queues";
import { isOutcome } from "@/lib/outcomes";
import { clip, isUuid } from "@/lib/text";

function refresh() {
  revalidatePath("/outreach");
  revalidatePath("/outreach/email");
  revalidatePath("/metrics");
}

const TEXT_FIELDS = {
  name: 200,
  role: 120,
  linkedinUrl: 500,
  email: 320,
  firm: 300,
  location: 160,
  state: 40,
  emailStatus: 60,
  emailConfidence: 60,
  source: 200,
  website: 500,
  metaAds: 500,
  metaAdsUrl: 1000,
  loomUrl: 1000,
  callTime: 120,
  phone: 50,
  notes: 10000,
} as const;

type TextField = keyof typeof TEXT_FIELDS;

/**
 * The legacy Status column still needs a value on new rows (it's NOT NULL so an older
 * build can still run). New code never reads it.
 */
async function legacyStatusId() {
  const rows = await db.select().from(outreachStatuses).orderBy(asc(outreachStatuses.position));
  return rows.find((status) => status.key === "not_contacted")?.id ?? rows[0]?.id ?? null;
}

/** "Status" in an imported sheet sets LinkedIn status when it names one. */
function linkedinFromImport(value: string | null | undefined): LinkedinStatus {
  const text = value?.trim().toLowerCase() ?? "";
  if (text === "invite sent" || text === "invited" || text === "connection request sent") return "invite_sent";
  if (text === "connected") return "connected";
  return "not_connected";
}

export async function loadSheetCsv(url: string) {
  await requireSession();
  try {
    const csv = await fetchSheetCsv(url);
    if (csv.length > 2_000_000) return { ok: false as const, error: "That sheet is too large." };
    return { ok: true as const, csv };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Could not read that sheet.",
    };
  }
}

/**
 * Imports people into Outreach. With dryRun it only counts what would be added and why the rest are skipped;
 * nothing is written and nothing is sent. Duplicates are matched against everyone already in Outreach and
 * Cold Calls by email, LinkedIn profile, and name plus firm. The same firm may appear more than once.
 */
export async function importProspects(csvText: string, mapping: ImportField[], dryRun = false) {
  await requireSession();
  if (csvText.length > 2_000_000) return { ok: false as const, error: "That file is too large." };
  if (!mapping.every((field) => field === "skip" || (IMPORT_FIELDS as readonly string[]).includes(field))) {
    return { ok: false as const, error: "Column mapping is not valid." };
  }
  const { headers, rows } = parseCsv(csvText);
  if (headers.length === 0) return { ok: false as const, error: "The CSV has no header row." };
  if (!mapping.includes("name")) return { ok: false as const, error: "Map one column to Name." };

  const limited = rows.slice(0, 2000);
  const mapped = mapRows(headers, limited, mapping);
  const existing = await db
    .select({
      email: prospects.email,
      linkedinUrl: prospects.linkedinUrl,
      name: prospects.name,
      firm: prospects.firm,
      website: prospects.website,
    })
    .from(prospects);
  const cold = await db
    .select({ email: coldCallLeads.email, linkedinUrl: coldCallLeads.linkedinUrl, website: coldCallLeads.website })
    .from(coldCallLeads);
  const emails = new Set([...existing, ...cold].map((row) => row.email?.trim().toLowerCase()).filter(Boolean));
  const links = new Set([...existing, ...cold].map((row) => linkedinKey(row.linkedinUrl)).filter(Boolean));
  const names = new Set(
    existing.map((row) => `${row.name.trim().toLowerCase()}|${(row.firm ?? "").trim().toLowerCase()}`),
  );
  const statusId = await legacyStatusId();
  if (!statusId) return { ok: false as const, error: "The Status table is empty." };

  const values: (typeof prospects.$inferInsert)[] = [];
  const reasons = { email: 0, linkedin: 0, name: 0, domain: 0, noName: mapped.skipped, overLimit: Math.max(0, rows.length - limited.length) };
  const now = new Date();

  for (const prospect of mapped.prospects) {
    const email = prospect.email?.trim().toLowerCase() ?? "";
    const linkedin = linkedinKey(prospect.linkedinUrl);
    const nameKey = `${prospect.name.toLowerCase()}|${(prospect.firm ?? "").toLowerCase()}`;
    if (email && emails.has(email)) reasons.email += 1;
    else if (linkedin && links.has(linkedin)) reasons.linkedin += 1;
    else if (names.has(nameKey)) reasons.name += 1;
    else {
      if (email) emails.add(email);
      if (linkedin) links.add(linkedin);
      names.add(nameKey);

      const listTag = listTagFromImport(prospect.list);
      const linkedinStatus = linkedinFromImport(prospect.status);
      const wasInvited = linkedinStatus !== "not_connected";
      values.push({
        name: prospect.name,
        role: prospect.role,
        linkedinUrl: prospect.linkedinUrl,
        email: prospect.email,
        firm: prospect.firm,
        location: prospect.location,
        website: prospect.website,
        metaAds: prospect.metaAds,
        phone: prospect.phone,
        notes: prospect.notes,
        listTag,
        source: prospect.source,
        state: prospect.state,
        emailStatus: prospect.emailStatus,
        emailConfidence: prospect.emailConfidence,
        emailVerifiedAt: prospect.emailStatus ? now : null,
        linkedinStatus,
        // Email list people always go by email. Otherwise no LinkedIn profile means email is the only way in.
        primaryChannel:
          listTag === "Email list" || !prospect.linkedinUrl ? "email" : linkedinStatus === "connected" ? "linkedin" : null,
        contactedAt: wasInvited ? now : null,
        inviteSentAt: wasInvited ? now : null,
        statusId,
        statusChangedAt: now,
      });
    }
  }
  const skipped = reasons.email + reasons.linkedin + reasons.name + reasons.domain + reasons.noName + reasons.overLimit;

  if (!dryRun) {
    for (let index = 0; index < values.length; index += 100) {
      await db.insert(prospects).values(values.slice(index, index + 100));
    }
    refresh();
  }
  return { ok: true as const, imported: values.length, skipped, reasons, dryRun };
}

export async function addPerson() {
  await requireSession();
  const statusId = await legacyStatusId();
  if (!statusId) redirect("/outreach?tab=people&error=status");
  await db.insert(prospects).values({ name: "", statusId, statusChangedAt: new Date() });
  refresh();
  redirect("/outreach?tab=people");
}

export async function updateProspectField(id: string, field: string, value: string) {
  await requireSession();
  if (!isUuid(id) || !(field in TEXT_FIELDS)) return;
  const key = field as TextField;
  const stored = key === "name" || key === "notes" ? (clip(value, TEXT_FIELDS[key]) ?? "") : clip(value, TEXT_FIELDS[key]);
  const patch = {
    name: key === "name" ? stored ?? "" : undefined,
    role: key === "role" ? stored : undefined,
    linkedinUrl: key === "linkedinUrl" ? stored : undefined,
    email: key === "email" ? stored : undefined,
    firm: key === "firm" ? stored : undefined,
    location: key === "location" ? stored : undefined,
    state: key === "state" ? stored : undefined,
    emailStatus: key === "emailStatus" ? stored : undefined,
    emailConfidence: key === "emailConfidence" ? stored : undefined,
    source: key === "source" ? stored : undefined,
    website: key === "website" ? stored : undefined,
    metaAds: key === "metaAds" ? stored : undefined,
    metaAdsUrl: key === "metaAdsUrl" ? stored : undefined,
    loomUrl: key === "loomUrl" ? stored : undefined,
    callTime: key === "callTime" ? stored : undefined,
    metaAdsCheckedAt: key === "metaAdsUrl" ? new Date() : undefined,
    phone: key === "phone" ? stored : undefined,
    notes: key === "notes" ? stored ?? "" : undefined,
    updatedAt: new Date(),
  };
  await db.update(prospects).set(patch).where(eq(prospects.id, id));
  refresh();
}

/**
 * Applies a Follow-up step change and logs what it means for Metrics: first contact,
 * the Loom, or a sequence step (a message). The change date is what the next
 * step is counted from. Picking a step that was already done (going back) logs nothing.
 */
async function applyStepChange(id: string, step: StepKey | null) {
  const [current] = await db
    .select({
      step: prospects.step,
      contactedAt: prospects.contactedAt,
      loomSentAt: prospects.loomSentAt,
      primaryChannel: prospects.primaryChannel,
      linkedinStatus: prospects.linkedinStatus,
      email: prospects.email,
      linkedinUrl: prospects.linkedinUrl,
    })
    .from(prospects)
    .where(eq(prospects.id, id));
  if (!current || current.step === step) return false;
  const now = new Date();
  const primary = primaryOf(current);
  const patch: Partial<typeof prospects.$inferInsert> = {
    step,
    stepChangedAt: step ? now : null,
    updatedAt: now,
  };
  const events: { kind: TouchKind; channel: string | null }[] = [];

  if (step && current.contactedAt == null) {
    patch.contactedAt = now;
    events.push({ kind: "contacted", channel: null });
  }
  const from = sequenceIndex(current.step);
  const to = sequenceIndex(step);
  // Any Follow-up step at or past Loom sent means the Loom went out, even if
  // the column was jumped straight to a later step (so Metrics doesn't miss them).
  if (to >= 0) {
    if (!isChannel(current.primaryChannel)) patch.primaryChannel = primary;
    if (current.loomSentAt == null) {
      patch.loomSentAt = now;
      patch.loomChannel = primary;
      patch.lastTouchedAt = now;
      events.push({ kind: "loom_sent", channel: primary });
    }
  }
  if (to > 0 && to > from && isSequenceKey(step)) {
    events.push({ kind: "follow_up", channel: stepChannel(step, current) });
    patch.lastTouchedAt = now;
    if (step === "follow_up_1") patch.followUpAt = now;
  }

  await db.update(prospects).set(patch).where(eq(prospects.id, id));
  if (events.length > 0) {
    await db
      .insert(touchEvents)
      .values(events.map((event) => ({ prospectId: id, kind: event.kind, channel: event.channel, occurredAt: now })));
  }
  return true;
}

/** Follow-up column. "" clears it (takes them out of the sequence). */
export async function setStep(id: string, value: string) {
  await requireSession();
  if (!isUuid(id)) return;
  const step = value === "" ? null : isStepKey(value) ? value : undefined;
  if (step === undefined) return;
  await applyStepChange(id, step);
  refresh();
}

/**
 * LinkedIn status column. Leaving Not connected counts as first contact.
 * Connected makes LinkedIn the Primary method, unless they're already in the
 * sequence on email (then the connection just updates).
 */
export async function setLinkedinStatus(id: string, value: string) {
  await requireSession();
  if (!isUuid(id) || !isLinkedinStatus(value)) return;
  const [current] = await db
    .select({ linkedinStatus: prospects.linkedinStatus, contactedAt: prospects.contactedAt, step: prospects.step })
    .from(prospects)
    .where(eq(prospects.id, id));
  if (!current || current.linkedinStatus === value) return;
  const now = new Date();
  const patch: Partial<typeof prospects.$inferInsert> = { linkedinStatus: value, updatedAt: now };
  if (value === "connected" && current.step == null) patch.primaryChannel = "linkedin";
  if (value === "invite_sent") patch.inviteSentAt = now;
  if (value === "connected") patch.acceptedAt = now;
  const firstContact = value !== "not_connected" && current.contactedAt == null;
  if (firstContact) patch.contactedAt = now;
  await db.update(prospects).set(patch).where(eq(prospects.id, id));
  if (firstContact) await db.insert(touchEvents).values({ prospectId: id, kind: "contacted", occurredAt: now });
  refresh();
}

/** Primary column: LinkedIn or Email. Switching keeps their Follow-up step and its due date. */
export async function setPrimaryChannel(id: string, value: string) {
  await requireSession();
  if (!isUuid(id)) return;
  const channel = value === "" ? null : isChannel(value) ? value : undefined;
  if (channel === undefined) return;
  await db.update(prospects).set({ primaryChannel: channel, updatedAt: new Date() }).where(eq(prospects.id, id));
  refresh();
}

/** Tracking only. Does not change the Follow-up step, Loom sent date, or Looms sent metric. */
export async function setLinkedinInvite(id: string, value: boolean) {
  await requireSession();
  if (!isUuid(id) || typeof value !== "boolean") return;
  await db.update(prospects).set({ linkedinInvite: value, updatedAt: new Date() }).where(eq(prospects.id, id));
  refresh();
}

export async function setLoomMade(id: string, value: boolean) {
  await requireSession();
  if (!isUuid(id) || typeof value !== "boolean") return;
  await db.update(prospects).set({ loomMade: value, updatedAt: new Date() }).where(eq(prospects.id, id));
  refresh();
}

export async function resetPeopleToFreshList() {
  await requireSession();
  const statusId = await legacyStatusId();
  if (!statusId) return { ok: false as const, error: "The Status table is empty." };
  const now = new Date();
  const [peopleBefore] = await db.select({ total: sql<number>`count(*)::int` }).from(prospects);
  const [notesBefore] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(prospects)
    .where(sql`${prospects.notes} <> ''`);
  const [inquiriesBefore] = await db.select({ total: sql<number>`count(*)::int` }).from(inquiries);
  await db.update(prospects).set({
    statusId,
    statusChangedAt: now,
    linkedinStatus: "not_connected",
    primaryChannel: sql`case when nullif(trim(${prospects.linkedinUrl}), '') is null then 'email' else null end`,
    step: null,
    stepChangedAt: null,
    lastTouchedAt: null,
    contactedAt: null,
    loomSentAt: null,
    loomChannel: null,
    loomMade: false,
    loomViews: 0,
    loomWatchSeconds: null,
    loomWatchPercent: null,
    loomLastViewedAt: null,
    loomStatsSyncedAt: null,
    followUpAt: null,
    calledAt: null,
    positiveReplyAt: null,
    callBookedAt: null,
    closedAt: null,
    outcome: null,
    updatedAt: now,
  });
  await db.delete(touchEvents);
  const [peopleAfter] = await db.select({ total: sql<number>`count(*)::int` }).from(prospects);
  const [notesAfter] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(prospects)
    .where(sql`${prospects.notes} <> ''`);
  const [inquiriesAfter] = await db.select({ total: sql<number>`count(*)::int` }).from(inquiries);
  const [touched] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(prospects)
    .where(sql`${prospects.contactedAt} is not null or ${prospects.lastTouchedAt} is not null or ${prospects.loomSentAt} is not null or ${prospects.followUpAt} is not null or ${prospects.calledAt} is not null`);
  refresh();
  return {
    ok: true as const,
    peopleBefore: peopleBefore?.total ?? 0,
    peopleAfter: peopleAfter?.total ?? 0,
    notesBefore: notesBefore?.total ?? 0,
    notesAfter: notesAfter?.total ?? 0,
    inquiriesBefore: inquiriesBefore?.total ?? 0,
    inquiriesAfter: inquiriesAfter?.total ?? 0,
    stillTouched: touched?.total ?? 0,
  };
}

type Marker = "positive_reply" | "call_booked" | "closed";

export async function setMarker(id: string, kind: Marker, on: boolean) {
  await requireSession();
  if (!isUuid(id)) return;
  const now = new Date();
  if (on) {
    await db
      .update(prospects)
      .set({
        positiveReplyAt: kind === "positive_reply" ? now : undefined,
        callBookedAt: kind === "call_booked" ? now : undefined,
        closedAt: kind === "closed" ? now : undefined,
        lastTouchedAt: now,
        updatedAt: now,
      })
      .where(eq(prospects.id, id));
    await db.insert(touchEvents).values({ prospectId: id, kind, occurredAt: now });
  } else {
    await db
      .update(prospects)
      .set({
        positiveReplyAt: kind === "positive_reply" ? null : undefined,
        callBookedAt: kind === "call_booked" ? null : undefined,
        closedAt: kind === "closed" ? null : undefined,
        updatedAt: now,
      })
      .where(eq(prospects.id, id));
    await db
      .delete(touchEvents)
      .where(and(eq(touchEvents.prospectId, id), eq(touchEvents.kind, kind)));
  }
  refresh();
}

export async function deletePeople(formData: FormData) {
  await requireSession();
  const ids = formData.getAll("id").map(String).filter(isUuid);
  if (ids.length === 0) redirect("/outreach?tab=people");
  await db.delete(prospects).where(inArray(prospects.id, ids));
  refresh();
  redirect("/outreach?tab=people");
}

export async function clearPeople() {
  await requireSession();
  await db.delete(prospects);
  refresh();
  redirect("/outreach?tab=people");
}

const OUTCOME_EVENT = {
  replied: "reply",
  positive_reply: "positive_reply",
  negative_reply: "negative_reply",
  neutral_reply: "reply",
  booked: "call_booked",
  closed: "closed",
} as const;

const OUTCOME_EVENT_KINDS: TouchKind[] = ["positive_reply", "negative_reply", "reply", "call_booked", "closed"];

export async function setOutcome(id: string, value: string) {
  await requireSession();
  if (!isUuid(id)) return { ok: false as const };
  const outcome = value === "" ? null : isOutcome(value) ? value : undefined;
  if (outcome === undefined) return { ok: false as const };
  const now = new Date();
  await db
    .update(prospects)
    .set({
      outcome,
      positiveReplyAt:
        outcome === "positive_reply" || outcome === "booked" || outcome === "closed"
          ? sql`coalesce(${prospects.positiveReplyAt}, ${now})`
          : null,
      callBookedAt: outcome === "booked" || outcome === "closed" ? sql`coalesce(${prospects.callBookedAt}, ${now})` : null,
      closedAt: outcome === "closed" ? sql`coalesce(${prospects.closedAt}, ${now})` : null,
      lastTouchedAt: outcome && outcome !== "no_reply" ? now : undefined,
      updatedAt: now,
    })
    .where(eq(prospects.id, id));
  await db
    .delete(touchEvents)
    .where(and(eq(touchEvents.prospectId, id), inArray(touchEvents.kind, OUTCOME_EVENT_KINDS)));
  if (outcome && outcome !== "no_reply") {
    await db.insert(touchEvents).values({ prospectId: id, kind: OUTCOME_EVENT[outcome], occurredAt: now });
  }
  refresh();
  return { ok: true as const };
}

/**
 * Done on Today: moves the person to the Follow-up step that was due,
 * which schedules the step after it. A double click or a stale screen can't skip a step.
 */
export async function advanceStepQuick(id: string, step: string) {
  await requireSession();
  if (!isUuid(id) || !isStepKey(step)) return;
  const [row] = await db
    .select({
      step: prospects.step,
      stepChangedAt: prospects.stepChangedAt,
      loomSentAt: prospects.loomSentAt,
      outcome: prospects.outcome,
      primaryChannel: prospects.primaryChannel,
      linkedinStatus: prospects.linkedinStatus,
      email: prospects.email,
      linkedinUrl: prospects.linkedinUrl,
    })
    .from(prospects)
    .where(eq(prospects.id, id));
  if (!row) return;
  const zone = appTimeZone();
  const next = nextAction(row, todayISO(new Date(), zone), zone);
  if (!next || next.step !== step) return;
  await applyStepChange(id, step);
  refresh();
}

type DraftResult = { ok: true; note?: string } | { ok: false; error: string };

/** Saves the first email as a Gmail DRAFT (never sent), keeps its thread for follow ups, and moves them to Follow-up. */
async function saveFirstDraft(id: string, to: string, mail: { subject: string; body: string }, type: "pitch" | "interview"): Promise<DraftResult> {
  let draft: Awaited<ReturnType<typeof createDraft>>;
  try {
    draft = await createDraft({ to, subject: mail.subject, body: mail.body });
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not create the draft." };
  }
  await db
    .update(prospects)
    .set({
      loomDraftAt: type === "pitch" ? new Date() : undefined,
      outreachType: type,
      gmailThreadId: draft.threadId || null,
      gmailMessageId: draft.messageId || null,
      updatedAt: new Date(),
    })
    .where(eq(prospects.id, id));
  await applyStepChange(id, "loom_sent");
  refresh();
  return { ok: true };
}

/**
 * Email queue "Send a Loom" (pitch): saves a Gmail DRAFT only (nothing is sent), then moves the
 * person into Follow-up. If the draft fails, nothing changes.
 */
export async function sendLoomDraft(id: string): Promise<DraftResult> {
  await requireSession();
  if (!isUuid(id)) return { ok: false, error: "Unknown person." };
  const [person] = await db.select().from(prospects).where(eq(prospects.id, id));
  if (!person) return { ok: false, error: "Unknown person." };
  const loomUrl = safeWebUrl(person.loomUrl);
  const callTime = (person.callTime ?? "").trim();
  const to = mailtoHref(person.email) ? (person.email ?? "").trim() : "";
  if (!loomUrl) return { ok: false, error: "Paste the Loom link first." };
  if (!callTime) return { ok: false, error: "Add a call time first, for example Tuesday at 3 pm." };
  if (!to) return { ok: false, error: "This person has no valid email." };
  const mail = buildLoomEmail({
    firstName: firstNameOf(person.name),
    firm: person.firm ?? "",
    loomUrl,
    callTime,
    runsMetaAds: metaAdsLabel(person) !== "",
  });
  return saveFirstDraft(id, to, mail, "pitch");
}

/** Email queue "Send interview ask": same draft only flow, no Loom link needed. */
export async function sendInterviewDraft(id: string): Promise<DraftResult> {
  await requireSession();
  if (!isUuid(id)) return { ok: false, error: "Unknown person." };
  const [person] = await db.select().from(prospects).where(eq(prospects.id, id));
  if (!person) return { ok: false, error: "Unknown person." };
  const to = mailtoHref(person.email) ? (person.email ?? "").trim() : "";
  if (!to) return { ok: false, error: "This person has no valid email." };
  const mail = buildInterviewEmail({ firstName: firstNameOf(person.name), firm: person.firm ?? "" });
  return saveFirstDraft(id, to, mail, "interview");
}

/**
 * Follow-up tab: saves the due email touchpoint (days 2, 5, 9, 12) as a Gmail DRAFT reply in the
 * first email's thread, then marks the step done. No thread on file: a new draft, and the note says so.
 */
export async function createFollowUpDraft(id: string, step: string): Promise<DraftResult> {
  await requireSession();
  if (!isUuid(id) || !isStepKey(step)) return { ok: false, error: "Unknown step." };
  const touchpoint = EMAIL_FOLLOW_UP_TOUCHPOINT[step];
  const [person] = await db.select().from(prospects).where(eq(prospects.id, id));
  if (!person || !touchpoint) return { ok: false, error: "Unknown step." };
  if (pathwayOf(person) !== "email") return { ok: false, error: "Drafts are for the email pathway." };
  const zone = appTimeZone();
  const next = nextAction(person, todayISO(new Date(), zone), zone);
  if (!next || next.step !== step) return { ok: false, error: "That touchpoint is not due." };
  const to = mailtoHref(person.email) ? (person.email ?? "").trim() : "";
  if (!to) return { ok: false, error: "This person has no valid email." };
  const type = isOutreachType(person.outreachType) ? person.outreachType : "pitch";
  const names = { firstName: firstNameOf(person.name), firm: person.firm ?? "" };
  const body = buildFollowUpBody(type, touchpoint, names);
  const fallbackSubject = firstEmailSubject(type, names);
  let note: string | undefined;
  let draft: Awaited<ReturnType<typeof createDraft>>;
  try {
    const token = await accessToken();
    if (person.gmailThreadId) {
      // Needs the read scope; without it, reply in the thread by id and the original subject.
      const messages = await threadMessages(person.gmailThreadId, token).catch(() => undefined);
      if (messages === null) {
        note = "Gmail thread not found, saved as a new email";
        draft = await createDraft({ to, subject: fallbackSubject, body }, token);
      } else if (messages === undefined) {
        draft = await createDraft({ to, subject: replySubject(fallbackSubject), body, threadId: person.gmailThreadId }, token);
      } else {
        const sent = messages.filter((m) => m.labelIds.includes("SENT"));
        if (sent.length === 0) return { ok: false, error: "Send the first email in Gmail first." };
        const last = sent[sent.length - 1];
        const inReplyTo = last.headers["message-id"] ?? "";
        const references = `${last.headers.references ?? ""} ${inReplyTo}`.trim();
        draft = await createDraft(
          { to, subject: replySubject(sent[0].headers.subject || fallbackSubject), body, threadId: person.gmailThreadId, inReplyTo, references },
          token,
        );
      }
    } else {
      note = "No Gmail thread on file, saved as a new email";
      draft = await createDraft({ to, subject: fallbackSubject, body }, token);
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not create the draft." };
  }
  if (!person.gmailThreadId && draft.threadId) {
    await db.update(prospects).set({ gmailThreadId: draft.threadId, gmailMessageId: draft.messageId || null }).where(eq(prospects.id, id));
  }
  await applyStepChange(id, step);
  refresh();
  return note ? { ok: true, note } : { ok: true };
}

/** Person popup: Interview or Pitch (or blank). */
export async function setOutreachType(id: string, value: string) {
  await requireSession();
  if (!isUuid(id) || !(value === "" || isOutreachType(value))) return;
  await db
    .update(prospects)
    .set({ outreachType: value || null, updatedAt: new Date() })
    .where(eq(prospects.id, id));
  refresh();
}

/** Email queue setting: daily pitch and interview batch sizes. Tops up today's batch right away. */
export async function setEmailBatchSizes(pitch: number, interview: number) {
  await requireSession();
  const saved = await saveEmailBatchSizes({ pitch, interview });
  await ensureDailyBatches({ force: true });
  refresh();
  return saved;
}

/** Follow-up tab load: checks Gmail for replies (at most every 2 minutes). */
export async function checkRepliesNow() {
  await requireSession();
  try {
    const result = await checkReplies({ minIntervalMs: 120_000, budgetMs: 20_000 });
    if (result.replied > 0) refresh();
    return { replied: result.replied };
  } catch {
    return { replied: 0 };
  }
}

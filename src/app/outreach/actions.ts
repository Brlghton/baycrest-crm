"use server";

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { inquiries, outreachStatuses, prospects, touchEvents, type TouchKind } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import {
  isChannel,
  isLinkedinStatus,
  isSequenceKey,
  isStepKey,
  nextAction,
  primaryOf,
  sequenceIndex,
  stepChannel,
  type LinkedinStatus,
  type StepKey,
} from "@/lib/cadence";
import { IMPORT_FIELDS, mapRows, parseCsv, type ImportField } from "@/lib/csv";
import { appTimeZone, todayISO } from "@/lib/dates";
import { fetchSheetCsv } from "@/lib/sheets";
import { isOutcome } from "@/lib/outcomes";
import { clip, isUuid } from "@/lib/text";

function refresh() {
  revalidatePath("/outreach");
}

const TEXT_FIELDS = {
  name: 200,
  role: 120,
  linkedinUrl: 500,
  email: 320,
  firm: 300,
  location: 160,
  website: 500,
  metaAds: 500,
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
  if (text === "invite sent" || text === "invited") return "invite_sent";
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

export async function importProspects(csvText: string, mapping: ImportField[]) {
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
    .select({ email: prospects.email, linkedinUrl: prospects.linkedinUrl, name: prospects.name, firm: prospects.firm })
    .from(prospects);
  const emails = new Set(existing.map((row) => row.email?.trim().toLowerCase()).filter(Boolean));
  const links = new Set(existing.map((row) => row.linkedinUrl?.trim().toLowerCase()).filter(Boolean));
  const names = new Set(
    existing.map((row) => `${row.name.trim().toLowerCase()}|${(row.firm ?? "").trim().toLowerCase()}`),
  );
  const statusId = await legacyStatusId();
  if (!statusId) return { ok: false as const, error: "The Status table is empty." };

  const values: (typeof prospects.$inferInsert)[] = [];
  let skipped = mapped.skipped + Math.max(0, rows.length - limited.length);
  const now = new Date();

  for (const prospect of mapped.prospects) {
    const email = prospect.email?.toLowerCase() ?? "";
    const linkedin = prospect.linkedinUrl?.toLowerCase() ?? "";
    const nameKey = `${prospect.name.toLowerCase()}|${(prospect.firm ?? "").toLowerCase()}`;
    if ((email && emails.has(email)) || (linkedin && links.has(linkedin)) || names.has(nameKey)) {
      skipped += 1;
      continue;
    }
    if (email) emails.add(email);
    if (linkedin) links.add(linkedin);
    names.add(nameKey);

    const linkedinStatus = linkedinFromImport(prospect.status);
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
      linkedinStatus,
      // No LinkedIn profile means email is the only way in.
      primaryChannel: !prospect.linkedinUrl ? "email" : linkedinStatus === "connected" ? "linkedin" : null,
      contactedAt: linkedinStatus === "not_connected" ? null : now,
      statusId,
      statusChangedAt: now,
    });
  }

  for (let index = 0; index < values.length; index += 100) {
    await db.insert(prospects).values(values.slice(index, index + 100));
  }
  refresh();
  return { ok: true as const, imported: values.length, skipped };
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
    website: key === "website" ? stored : undefined,
    metaAds: key === "metaAds" ? stored : undefined,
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

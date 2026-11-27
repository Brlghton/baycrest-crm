"use server";

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { inquiries, outreachStatuses, prospects, touchEvents, type TouchKind } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { STEP_KIND, followUpChannel, isSequenceKey, nextAction, sequenceIndex } from "@/lib/cadence";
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

async function statuses() {
  return db.select().from(outreachStatuses).orderBy(asc(outreachStatuses.position), asc(outreachStatuses.label));
}

async function defaultStatusId(rows = statuses()) {
  const list = await rows;
  return list.find((status) => status.key === "not_contacted")?.id ?? list[0]?.id ?? null;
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
  const statusRows = await statuses();
  const fallback = statusRows.find((status) => status.key === "not_contacted") ?? statusRows[0];
  if (!fallback) return { ok: false as const, error: "Add a status before importing." };

  const byLabel = new Map(statusRows.map((status) => [status.label.trim().toLowerCase(), status]));
  let position = statusRows.reduce((max, status) => Math.max(max, status.position), -1);
  const values = [];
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

    let status = fallback;
    const wanted = prospect.status?.trim().toLowerCase();
    if (wanted) {
      const found = byLabel.get(wanted);
      if (found) {
        status = found;
      } else {
        position += 1;
        const [created] = await db
          .insert(outreachStatuses)
          .values({ label: prospect.status!.trim().slice(0, 80), position })
          .returning();
        status = created;
        byLabel.set(wanted, created);
      }
    }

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
      statusId: status.id,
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
  const statusId = await defaultStatusId();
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
 * Applies a Status change and logs what it means for Metrics: first contact,
 * the Loom, a sequence step (follow-up, email or call), or a reply.
 * The change date is what the next sequence step is counted from.
 */
async function applyStatusChange(id: string, statusId: string) {
  const [current] = await db
    .select({
      statusId: prospects.statusId,
      statusKey: outreachStatuses.key,
      contactedAt: prospects.contactedAt,
      loomSentAt: prospects.loomSentAt,
      linkedinUrl: prospects.linkedinUrl,
      email: prospects.email,
    })
    .from(prospects)
    .innerJoin(outreachStatuses, eq(prospects.statusId, outreachStatuses.id))
    .where(eq(prospects.id, id));
  if (!current || current.statusId === statusId) return false;
  const [next] = await db.select().from(outreachStatuses).where(eq(outreachStatuses.id, statusId));
  if (!next) return false;
  const now = new Date();
  const patch: Partial<typeof prospects.$inferInsert> = { statusId, statusChangedAt: now, updatedAt: now };
  const events: { kind: TouchKind; channel: string | null }[] = [];

  if (current.statusKey === "not_contacted" && next.key !== "not_contacted" && current.contactedAt == null) {
    patch.contactedAt = now;
    events.push({ kind: "contacted", channel: null });
  }
  if (next.key === "loom_sent" && current.loomSentAt == null) {
    const channel = followUpChannel(current);
    patch.loomSentAt = now;
    patch.loomChannel = channel === "linkedin" || channel === "email" ? channel : null;
    patch.lastTouchedAt = now;
    events.push({ kind: "loom_sent", channel });
  }
  const from = sequenceIndex(current.statusKey);
  const to = sequenceIndex(next.key);
  if (to > 0 && to > from && isSequenceKey(next.key)) {
    const kind = STEP_KIND[next.key];
    const channel = kind === "call" ? "phone" : kind === "email" ? "email" : followUpChannel(current);
    events.push({ kind: kind === "call" ? "call" : "follow_up", channel });
    patch.lastTouchedAt = now;
    if (next.key === "follow_up_sent") patch.followUpAt = now;
    if (kind === "call") patch.calledAt = now;
  }
  if (next.key === "replied" && current.statusKey !== "replied") {
    events.push({ kind: "reply", channel: null });
  }

  await db.update(prospects).set(patch).where(eq(prospects.id, id));
  if (events.length > 0) {
    await db
      .insert(touchEvents)
      .values(events.map((event) => ({ prospectId: id, kind: event.kind, channel: event.channel, occurredAt: now })));
  }
  return true;
}

export async function setOutreachStatus(id: string, statusId: string) {
  await requireSession();
  if (!isUuid(id) || !isUuid(statusId)) return;
  await applyStatusChange(id, statusId);
  refresh();
}

export async function resetPeopleToFreshList() {
  await requireSession();
  const statusId = await defaultStatusId();
  if (!statusId) return { ok: false as const, error: "Add a Not contacted status first." };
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
    lastTouchedAt: null,
    contactedAt: null,
    loomSentAt: null,
    loomChannel: null,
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

export async function addStatus(formData: FormData) {
  await requireSession();
  const label = clip(formData.get("label"), 80);
  if (!label) redirect("/outreach?tab=people");
  const [last] = await db
    .select({ position: outreachStatuses.position })
    .from(outreachStatuses)
    .orderBy(sql`${outreachStatuses.position} desc`)
    .limit(1);
  await db.insert(outreachStatuses).values({ label, position: (last?.position ?? -1) + 1 });
  refresh();
  redirect("/outreach?tab=people");
}

export async function renameStatus(formData: FormData) {
  await requireSession();
  const id = String(formData.get("id") ?? "");
  const label = clip(formData.get("label"), 80);
  if (!isUuid(id) || !label) redirect("/outreach?tab=people");
  await db.update(outreachStatuses).set({ label }).where(eq(outreachStatuses.id, id));
  refresh();
  redirect("/outreach?tab=people");
}

export async function moveStatus(formData: FormData) {
  await requireSession();
  const id = String(formData.get("id") ?? "");
  const direction = String(formData.get("direction") ?? "");
  if (!isUuid(id) || (direction !== "up" && direction !== "down")) redirect("/outreach?tab=people");
  const rows = await statuses();
  const index = rows.findIndex((status) => status.id === id);
  const swapWith = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || swapWith < 0 || swapWith >= rows.length) redirect("/outreach?tab=people");
  const current = rows[index];
  const other = rows[swapWith];
  await db.update(outreachStatuses).set({ position: other.position }).where(eq(outreachStatuses.id, current.id));
  await db.update(outreachStatuses).set({ position: current.position }).where(eq(outreachStatuses.id, other.id));
  refresh();
  redirect("/outreach?tab=people");
}

export async function removeStatus(formData: FormData) {
  await requireSession();
  const id = String(formData.get("id") ?? "");
  const replacement = String(formData.get("replacement") ?? "");
  if (!isUuid(id)) redirect("/outreach?tab=people&error=status");
  const rows = await statuses();
  if (rows.length <= 1) redirect("/outreach?tab=people&error=status");
  const [used] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(prospects)
    .where(eq(prospects.statusId, id));
  if ((used?.total ?? 0) > 0) {
    if (!isUuid(replacement) || replacement === id) redirect("/outreach?tab=people&error=replacement");
    await db.update(prospects).set({ statusId: replacement, updatedAt: new Date() }).where(eq(prospects.statusId, id));
  }
  await db.delete(outreachStatuses).where(eq(outreachStatuses.id, id));
  refresh();
  redirect("/outreach?tab=people");
}

const OUTCOME_EVENT = {
  positive_reply: "positive_reply",
  negative_reply: "negative_reply",
  booked: "call_booked",
  closed: "closed",
} as const;

const OUTCOME_EVENT_KINDS: TouchKind[] = ["positive_reply", "negative_reply", "call_booked", "closed"];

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

export async function addStatusQuick(label: string) {
  await requireSession();
  const clean = clip(label, 80);
  if (!clean) return { ok: false as const };
  const [last] = await db
    .select({ position: outreachStatuses.position })
    .from(outreachStatuses)
    .orderBy(sql`${outreachStatuses.position} desc`)
    .limit(1);
  await db.insert(outreachStatuses).values({ label: clean, position: (last?.position ?? -1) + 1 });
  refresh();
  return { ok: true as const };
}

export async function renameStatusQuick(id: string, label: string) {
  await requireSession();
  const clean = clip(label, 80);
  if (!isUuid(id) || !clean) return { ok: false as const };
  await db.update(outreachStatuses).set({ label: clean }).where(eq(outreachStatuses.id, id));
  refresh();
  return { ok: true as const };
}

export async function removeStatusQuick(id: string) {
  await requireSession();
  if (!isUuid(id)) return { ok: false as const, error: "Not found." };
  const rows = await statuses();
  if (rows.length <= 1) return { ok: false as const, error: "Keep at least one status." };
  const [used] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(prospects)
    .where(eq(prospects.statusId, id));
  if ((used?.total ?? 0) > 0) return { ok: false as const, error: "In use." };
  await db.delete(outreachStatuses).where(eq(outreachStatuses.id, id));
  refresh();
  return { ok: true as const };
}

/**
 * Done on Today: moves the person to the Status of the step that was due,
 * which schedules the step after it. A double click or a stale screen can't skip a step.
 */
export async function advanceStepQuick(id: string, step: string) {
  await requireSession();
  if (!isUuid(id) || !isSequenceKey(step)) return;
  const [row] = await db
    .select({
      statusKey: outreachStatuses.key,
      statusChangedAt: prospects.statusChangedAt,
      outcome: prospects.outcome,
      linkedinUrl: prospects.linkedinUrl,
      email: prospects.email,
      phone: prospects.phone,
    })
    .from(prospects)
    .innerJoin(outreachStatuses, eq(prospects.statusId, outreachStatuses.id))
    .where(eq(prospects.id, id));
  if (!row) return;
  const zone = appTimeZone();
  const next = nextAction(row, todayISO(new Date(), zone), zone);
  if (!next || next.step !== step) return;
  const [target] = await db
    .select({ id: outreachStatuses.id })
    .from(outreachStatuses)
    .where(eq(outreachStatuses.key, step));
  if (!target) return;
  await applyStatusChange(id, target.id);
  refresh();
}

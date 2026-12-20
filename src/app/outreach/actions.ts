"use server";

import { asc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { coldCallLeads, inquiries, outreachStatuses, prospects, touchEvents } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { listTagFromImport, type LinkedinStatus } from "@/lib/cadence";
import { IMPORT_FIELDS, mapRows, parseCsv, type ImportField } from "@/lib/csv";
import { linkedinKey } from "@/lib/dedupe";
import { fetchSheetCsv } from "@/lib/sheets";
import { clip, isUuid } from "@/lib/text";

function refresh() {
  revalidatePath("/outreach");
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
        primaryChannel: linkedinStatus === "connected" ? "linkedin" : null,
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

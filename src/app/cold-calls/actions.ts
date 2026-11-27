"use server";

import { desc, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { coldCallDials, coldCallLeads } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { DIAL_CORRECTION_MS, countsAsDial, isColdOutcome } from "@/lib/cold-calls";
import { IMPORT_FIELDS, mapRows, parseCsv, type ImportField } from "@/lib/csv";
import { clip, isUuid } from "@/lib/text";

function refresh() {
  revalidatePath("/cold-calls");
}

const TEXT_FIELDS = {
  name: 200,
  role: 120,
  firm: 300,
  phone: 50,
  email: 320,
  linkedinUrl: 500,
  location: 160,
  website: 500,
  metaAds: 500,
  notes: 10000,
} as const;

type TextField = keyof typeof TEXT_FIELDS;

function digits(value: string | null | undefined) {
  return (value ?? "").replace(/\D/g, "");
}

/** Same import as Outreach People: a CSV or a shared Google Sheet, with columns matched in the dialog. */
export async function importColdCallLeads(csvText: string, mapping: ImportField[]) {
  await requireSession();
  if (csvText.length > 2_000_000) return { ok: false as const, error: "That file is too large." };
  if (!mapping.every((field) => field === "skip" || (IMPORT_FIELDS as readonly string[]).includes(field))) {
    return { ok: false as const, error: "Column mapping is not valid." };
  }
  const { headers, rows } = parseCsv(csvText);
  if (headers.length === 0) return { ok: false as const, error: "The CSV has no header row." };
  if (!mapping.includes("name")) return { ok: false as const, error: "Map one column to Name." };

  const limited = rows.slice(0, 5000);
  const mapped = mapRows(headers, limited, mapping);
  const existing = await db
    .select({ name: coldCallLeads.name, firm: coldCallLeads.firm, phone: coldCallLeads.phone })
    .from(coldCallLeads);
  const phones = new Set(existing.map((row) => digits(row.phone)).filter((value) => value.length >= 7));
  const names = new Set(
    existing.map((row) => `${row.name.trim().toLowerCase()}|${(row.firm ?? "").trim().toLowerCase()}`),
  );

  const values = [];
  let skipped = mapped.skipped + Math.max(0, rows.length - limited.length);
  for (const lead of mapped.prospects) {
    const phone = digits(lead.phone);
    const nameKey = `${lead.name.toLowerCase()}|${(lead.firm ?? "").toLowerCase()}`;
    if ((phone.length >= 7 && phones.has(phone)) || names.has(nameKey)) {
      skipped += 1;
      continue;
    }
    if (phone.length >= 7) phones.add(phone);
    names.add(nameKey);
    values.push({
      name: lead.name,
      role: lead.role,
      firm: lead.firm,
      phone: lead.phone,
      email: lead.email,
      linkedinUrl: lead.linkedinUrl,
      location: lead.location,
      website: lead.website,
      metaAds: lead.metaAds,
      notes: lead.notes,
    });
  }

  for (let index = 0; index < values.length; index += 100) {
    await db.insert(coldCallLeads).values(values.slice(index, index + 100));
  }
  refresh();
  return { ok: true as const, imported: values.length, skipped };
}

export async function updateColdCallLeadField(id: string, field: string, value: string) {
  await requireSession();
  if (!isUuid(id) || !(field in TEXT_FIELDS)) return;
  const key = field as TextField;
  const stored = clip(value, TEXT_FIELDS[key]);
  const patch: Partial<typeof coldCallLeads.$inferInsert> = { updatedAt: new Date() };
  if (key === "name" || key === "notes") patch[key] = stored ?? "";
  else patch[key] = stored;
  await db.update(coldCallLeads).set(patch).where(eq(coldCallLeads.id, id));
  refresh();
}

/**
 * Outcome is the only pick. Each pick logs one dial, except Closed, which marks a booked lead
 * as a client and adds no dial. A second pick within two minutes corrects that dial instead of
 * adding another; Clear removes it (clearing Closed puts the lead back to Booked).
 */
export async function setColdCallOutcome(id: string, value: string) {
  await requireSession();
  if (!isUuid(id)) return;
  const outcome = value === "" ? null : isColdOutcome(value) ? value : undefined;
  if (outcome === undefined) return;
  const [lead] = await db
    .select({ outcome: coldCallLeads.outcome, bookedAt: coldCallLeads.bookedAt, closedAt: coldCallLeads.closedAt })
    .from(coldCallLeads)
    .where(eq(coldCallLeads.id, id));
  if (!lead) return;

  const now = new Date();
  const wasClosed = lead.outcome === "closed";

  if (outcome !== null && !countsAsDial(outcome)) {
    await db
      .update(coldCallLeads)
      .set({ outcome, bookedAt: lead.bookedAt ?? now, closedAt: lead.closedAt ?? now, updatedAt: now })
      .where(eq(coldCallLeads.id, id));
    refresh();
    return;
  }

  if (wasClosed && (outcome === null || outcome === "booked")) {
    await db
      .update(coldCallLeads)
      .set({ outcome: lead.bookedAt || outcome === "booked" ? "booked" : null, closedAt: null, updatedAt: now })
      .where(eq(coldCallLeads.id, id));
    refresh();
    return;
  }

  const [last] = await db
    .select()
    .from(coldCallDials)
    .where(eq(coldCallDials.leadId, id))
    .orderBy(desc(coldCallDials.occurredAt))
    .limit(1);
  const recent = last && now.getTime() - last.occurredAt.getTime() < DIAL_CORRECTION_MS ? last : null;

  if (outcome === null) {
    if (recent) await db.delete(coldCallDials).where(eq(coldCallDials.id, recent.id));
    const unbook = recent?.outcome === "booked";
    await db
      .update(coldCallLeads)
      .set({ outcome: null, bookedAt: unbook ? null : undefined, updatedAt: now })
      .where(eq(coldCallLeads.id, id));
    refresh();
    return;
  }

  if (recent) {
    await db.update(coldCallDials).set({ outcome }).where(eq(coldCallDials.id, recent.id));
  } else {
    await db.insert(coldCallDials).values({ leadId: id, outcome, occurredAt: now });
  }
  const unbook = recent?.outcome === "booked" && outcome !== "booked";
  await db
    .update(coldCallLeads)
    .set({
      outcome,
      bookedAt: outcome === "booked" ? (lead.bookedAt ?? now) : unbook ? null : undefined,
      closedAt: wasClosed ? null : undefined,
      updatedAt: now,
    })
    .where(eq(coldCallLeads.id, id));
  refresh();
}

export async function addColdCallLead() {
  await requireSession();
  await db.insert(coldCallLeads).values({ name: "" });
  refresh();
}

export async function deleteColdCallLeads(ids: string[]) {
  await requireSession();
  const clean = ids.filter(isUuid);
  if (clean.length === 0) return;
  await db.delete(coldCallLeads).where(inArray(coldCallLeads.id, clean));
  refresh();
}

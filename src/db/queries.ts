import "server-only";

import { and, asc, count, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { coldCallDials, coldCallLeads, inquiries, outreachStatuses, prospects, touchEvents } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import type { InquiryStatus } from "@/lib/inquiries";
import { isUuid } from "@/lib/text";

export async function listInquiries(filter: { status?: InquiryStatus; q?: string }) {
  await requireSession();
  const clauses = [];
  if (filter.status) clauses.push(eq(inquiries.status, filter.status));
  if (filter.q) {
    const term = `%${filter.q.replaceAll("%", "").replaceAll("_", "")}%`;
    clauses.push(
      or(
        ilike(inquiries.name, term),
        ilike(inquiries.email, term),
        ilike(inquiries.phone, term),
        ilike(inquiries.firm, term),
        ilike(inquiries.caseDetails, term),
      ),
    );
  }

  return db
    .select()
    .from(inquiries)
    .where(clauses.length ? and(...clauses) : undefined)
    .orderBy(desc(inquiries.createdAt))
    .limit(500);
}

export async function getInquiry(id: string) {
  await requireSession();
  if (!isUuid(id)) return null;
  const [row] = await db.select().from(inquiries).where(eq(inquiries.id, id)).limit(1);
  return row ?? null;
}

const personSort = {
  name: prospects.name,
  role: prospects.role,
  linkedin: prospects.linkedinUrl,
  email: prospects.email,
  firm: prospects.firm,
  location: prospects.location,
  website: prospects.website,
  metaAds: prospects.metaAds,
  phone: prospects.phone,
  lastTouched: prospects.lastTouchedAt,
  notes: prospects.notes,
  status: outreachStatuses.position,
} as const;

export type PersonSort = keyof typeof personSort;

export async function listStatuses() {
  await requireSession();
  return db.select().from(outreachStatuses).orderBy(asc(outreachStatuses.position), asc(outreachStatuses.label));
}

export async function listPeople(filter: {
  q?: string;
  statusId?: string;
  sort?: PersonSort;
  dir?: "asc" | "desc";
}) {
  await requireSession();
  const clauses = [];
  if (filter.statusId && isUuid(filter.statusId)) clauses.push(eq(prospects.statusId, filter.statusId));
  if (filter.q) {
    const term = `%${filter.q.replaceAll("%", "").replaceAll("_", "")}%`;
    clauses.push(
      or(
        ilike(prospects.name, term),
        ilike(prospects.firm, term),
        ilike(prospects.email, term),
        ilike(prospects.phone, term),
        ilike(prospects.role, term),
        ilike(prospects.location, term),
        ilike(prospects.notes, term),
        ilike(prospects.metaAds, term),
      ),
    );
  }
  const sort = filter.sort && filter.sort in personSort ? personSort[filter.sort] : prospects.name;
  const direction = filter.dir === "desc" ? desc : asc;

  return db
    .select({
      id: prospects.id,
      name: prospects.name,
      role: prospects.role,
      linkedinUrl: prospects.linkedinUrl,
      email: prospects.email,
      firm: prospects.firm,
      location: prospects.location,
      website: prospects.website,
      metaAds: prospects.metaAds,
      phone: prospects.phone,
      notes: prospects.notes,
      statusId: prospects.statusId,
      statusLabel: outreachStatuses.label,
      statusKey: outreachStatuses.key,
      statusPosition: outreachStatuses.position,
      statusChangedAt: prospects.statusChangedAt,
      lastTouchedAt: prospects.lastTouchedAt,
      contactedAt: prospects.contactedAt,
      loomSentAt: prospects.loomSentAt,
      loomChannel: prospects.loomChannel,
      followUpAt: prospects.followUpAt,
      calledAt: prospects.calledAt,
      positiveReplyAt: prospects.positiveReplyAt,
      callBookedAt: prospects.callBookedAt,
      closedAt: prospects.closedAt,
      outcome: prospects.outcome,
    })
    .from(prospects)
    .innerJoin(outreachStatuses, eq(prospects.statusId, outreachStatuses.id))
    .where(clauses.length ? and(...clauses) : undefined)
    .orderBy(direction(sort), asc(prospects.name))
    .limit(1000);
}

export async function statusUsage() {
  await requireSession();
  const rows = await db
    .select({ statusId: prospects.statusId, total: count() })
    .from(prospects)
    .groupBy(prospects.statusId);
  return new Map(rows.map((row) => [row.statusId, row.total]));
}

export async function listTouchEvents() {
  await requireSession();
  return db
    .select({
      kind: touchEvents.kind,
      occurredAt: touchEvents.occurredAt,
    })
    .from(touchEvents);
}

export async function funnelCounts() {
  await requireSession();
  return db
    .select({
      statusId: outreachStatuses.id,
      label: outreachStatuses.label,
      total: sql<number>`count(${prospects.id})::int`,
    })
    .from(outreachStatuses)
    .leftJoin(prospects, eq(prospects.statusId, outreachStatuses.id))
    .groupBy(outreachStatuses.id, outreachStatuses.label, outreachStatuses.position)
    .orderBy(asc(outreachStatuses.position));
}

/** Everything the Outreach tabs need, fetched once in parallel so tab switches never hit the server. */
export async function loadOutreach() {
  await requireSession();
  const [statuses, people, events] = await Promise.all([
    listStatuses(),
    listPeople({ sort: "name", dir: "asc" }),
    listTouchEvents(),
  ]);
  return { statuses, people, events };
}

/** Cold Calls People, newest first. */
export async function listColdCallLeads() {
  await requireSession();
  return db
    .select()
    .from(coldCallLeads)
    .orderBy(desc(coldCallLeads.createdAt), asc(coldCallLeads.name))
    .limit(5000);
}

/** Every Cold Calls dial, for Metrics. */
export async function listColdCallDials() {
  await requireSession();
  return db
    .select({ leadId: coldCallDials.leadId, outcome: coldCallDials.outcome, occurredAt: coldCallDials.occurredAt })
    .from(coldCallDials);
}

import "server-only";

import { and, asc, desc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, coldCallDials, coldCallLeads, contractDrafts, inquiries, prospects, touchEvents } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { contractStage } from "@/lib/contracts";
import { FLOW_TEMPLATE_KEY, sanitizeTemplates, type DealCounts } from "@/lib/flow";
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
  linkedinStatus: prospects.linkedinStatus,
  primary: prospects.primaryChannel,
  step: prospects.step,
} as const;

export type PersonSort = keyof typeof personSort;

export async function listPeople(filter: {
  q?: string;
  sort?: PersonSort;
  dir?: "asc" | "desc";
}) {
  await requireSession();
  const clauses = [];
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
      metaAdsUrl: prospects.metaAdsUrl,
      metaAdsCheckedAt: prospects.metaAdsCheckedAt,
      linkedinInvite: prospects.linkedinInvite,
      loomUrl: prospects.loomUrl,
      callTime: prospects.callTime,
      loomDraftAt: prospects.loomDraftAt,
      outreachType: prospects.outreachType,
      batchDate: prospects.batchDate,
      gmailThreadId: prospects.gmailThreadId,
      repliedAt: prospects.repliedAt,
      phone: prospects.phone,
      notes: prospects.notes,
      linkedinStatus: prospects.linkedinStatus,
      primaryChannel: prospects.primaryChannel,
      loomMade: prospects.loomMade,
      listTag: prospects.listTag,
      source: prospects.source,
      state: prospects.state,
      emailStatus: prospects.emailStatus,
      emailConfidence: prospects.emailConfidence,
      emailVerifiedAt: prospects.emailVerifiedAt,
      createdAt: prospects.createdAt,
      inviteSentAt: prospects.inviteSentAt,
      acceptedAt: prospects.acceptedAt,
      step: prospects.step,
      stepChangedAt: prospects.stepChangedAt,
      lastTouchedAt: prospects.lastTouchedAt,
      contactedAt: prospects.contactedAt,
      loomSentAt: prospects.loomSentAt,
      loomChannel: prospects.loomChannel,
      loomViews: prospects.loomViews,
      loomWatchSeconds: prospects.loomWatchSeconds,
      loomWatchPercent: prospects.loomWatchPercent,
      loomLastViewedAt: prospects.loomLastViewedAt,
      loomStatsSyncedAt: prospects.loomStatsSyncedAt,
      followUpAt: prospects.followUpAt,
      calledAt: prospects.calledAt,
      positiveReplyAt: prospects.positiveReplyAt,
      callBookedAt: prospects.callBookedAt,
      closedAt: prospects.closedAt,
      outcome: prospects.outcome,
      liFlow: prospects.liFlow,
      liFollowedUpAt: prospects.liFollowedUpAt,
      liConnectNote: prospects.liConnectNote,
      liConnectSentAt: prospects.liConnectSentAt,
      liAcceptedAt: prospects.liAcceptedAt,
      liInterviewAskedAt: prospects.liInterviewAskedAt,
      liRepliedAt: prospects.liRepliedAt,
      liBookedAt: prospects.liBookedAt,
      liSkippedAt: prospects.liSkippedAt,
      emailFlow: prospects.emailFlow,
      emailSentAt: prospects.emailSentAt,
      emailRepliedAt: prospects.emailRepliedAt,
      emailBookedAt: prospects.emailBookedAt,
      emailPassedAt: prospects.emailPassedAt,
      emailTheirLastAt: prospects.emailTheirLastAt,
      emailMyLastAt: prospects.emailMyLastAt,
      emailReplyThreadId: prospects.emailReplyThreadId,
    })
    .from(prospects)
    .where(clauses.length ? and(...clauses) : undefined)
    .orderBy(direction(sort), asc(prospects.name))
    .limit(5000);
}

export async function listTouchEvents() {
  await requireSession();
  return db
    .select({
      prospectId: touchEvents.prospectId,
      kind: touchEvents.kind,
      occurredAt: touchEvents.occurredAt,
    })
    .from(touchEvents);
}

/** Everything the Outreach tabs need, fetched once in parallel so tab switches never hit the server. */
export async function loadOutreach() {
  await requireSession();
  const [people, events] = await Promise.all([listPeople({ sort: "name", dir: "asc" }), listTouchEvents()]);
  return { people, events };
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

export async function loadFlowTemplates() {
  await requireSession();
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, FLOW_TEMPLATE_KEY)).limit(1);
  return sanitizeTemplates(row?.value);
}

export async function loadDealCounts(): Promise<DealCounts> {
  await requireSession();
  const rows = await db
    .select({
      docusealSubmissionId: contractDrafts.docusealSubmissionId,
      docusealStatus: contractDrafts.docusealStatus,
      baycrestStatus: contractDrafts.baycrestStatus,
      firmStatus: contractDrafts.firmStatus,
      archivedAt: contractDrafts.archivedAt,
      completedAt: contractDrafts.completedAt,
      declinedAt: contractDrafts.declinedAt,
    })
    .from(contractDrafts);
  const counts: DealCounts = { signed: 0, inProgress: 0, drafts: 0 };
  for (const row of rows) {
    const stage = contractStage(row);
    if (stage === "signed") counts.signed += 1;
    else if (stage === "awaiting_baycrest" || stage === "sent_to_firm" || stage === "firm_opened") counts.inProgress += 1;
    else if (stage === "draft") counts.drafts += 1;
  }
  return counts;
}

/** Every Cold Calls dial, for Metrics. */
export async function listColdCallDials() {
  await requireSession();
  return db
    .select({ leadId: coldCallDials.leadId, outcome: coldCallDials.outcome, occurredAt: coldCallDials.occurredAt })
    .from(coldCallDials);
}

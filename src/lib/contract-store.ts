import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { contractDrafts, inquiries, type ContractDraft, type Inquiry } from "@/db/schema";
import {
  DEFAULT_PRICE_PER_CONSULTATION,
  DEFAULT_QUALIFICATION_CRITERIA,
  needsStatusRefresh,
  prefillFromInquiry,
  statusFromSubmission,
} from "@/lib/contracts";
import { getSubmission } from "@/lib/docuseal";

/** Finds the inquiry's draft, making it from the inquiry on first open. Fills blanks later details can fill. */
async function ensureDraft(inquiry: Inquiry, existing: ContractDraft | null): Promise<ContractDraft> {
  const prefill = prefillFromInquiry(inquiry);
  let draft = existing;
  if (!draft) {
    const [created] = await db
      .insert(contractDrafts)
      .values({
        inquiryId: inquiry.id,
        ...prefill,
        pricePerConsultation: DEFAULT_PRICE_PER_CONSULTATION,
        qualificationCriteria: DEFAULT_QUALIFICATION_CRITERIA,
      })
      .onConflictDoNothing({ target: contractDrafts.inquiryId })
      .returning();
    if (created) return created;
    // Another request created the draft after the initial read.
    [draft] = await db.select().from(contractDrafts).where(eq(contractDrafts.inquiryId, inquiry.id)).limit(1);
  }
  if (draft.docusealSubmissionId) return draft;

  const fill: Partial<ContractDraft> = {};
  for (const [key, value] of Object.entries(prefill) as [keyof typeof prefill, string][]) {
    if (value && !draft[key]) fill[key] = value;
  }
  if (!Object.keys(fill).length) return draft;
  const [updated] = await db
    .update(contractDrafts)
    .set({ ...fill, updatedAt: new Date() })
    .where(eq(contractDrafts.id, draft.id))
    .returning();
  return updated;
}

export async function loadInquiryWithDraft(inquiryId: string) {
  const [row] = await db.select({ inquiry: inquiries, draft: contractDrafts })
    .from(inquiries)
    .leftJoin(contractDrafts, eq(contractDrafts.inquiryId, inquiries.id))
    .where(eq(inquiries.id, inquiryId))
    .limit(1);
  if (!row) return null;
  return { inquiry: row.inquiry, draft: await ensureDraft(row.inquiry, row.draft) };
}

/** Reads the submission from DocuSeal and stores its status. Never throws. */
export async function refreshDraftStatus(draft: ContractDraft): Promise<ContractDraft> {
  if (!draft.docusealSubmissionId) return draft;
  try {
    const submission = await getSubmission(draft.docusealSubmissionId);
    const status = statusFromSubmission(submission);
    const [updated] = await db
      .update(contractDrafts)
      .set({
        ...status,
        baycrestSignUrl: status.baycrestSignUrl ?? draft.baycrestSignUrl,
        firmSignUrl: status.firmSignUrl ?? draft.firmSignUrl,
        documentUrl: status.documentUrl ?? draft.documentUrl,
        statusCheckedAt: new Date(),
        docusealError: null,
        updatedAt: new Date(),
      })
      .where(eq(contractDrafts.id, draft.id))
      .returning();
    return updated;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not reach DocuSeal.";
    const [updated] = await db
      .update(contractDrafts)
      .set({ docusealError: message.slice(0, 300), statusCheckedAt: new Date() })
      .where(eq(contractDrafts.id, draft.id))
      .returning();
    return updated;
  }
}

const LIVE_REFRESH_TIMEOUT_MS = 5_000;

/** Refresh every sent, unfinished draft from DocuSeal. Times out quietly so a list page stays fast. */
export async function refreshLiveDrafts(drafts: ContractDraft[]): Promise<ContractDraft[]> {
  return Promise.all(
    drafts.map(async (draft) => {
      if (!needsStatusRefresh(draft)) return draft;
      try {
        return await Promise.race([
          refreshDraftStatus(draft),
          new Promise<ContractDraft>((resolve) => {
            setTimeout(() => resolve(draft), LIVE_REFRESH_TIMEOUT_MS);
          }),
        ]);
      } catch {
        return draft;
      }
    }),
  );
}

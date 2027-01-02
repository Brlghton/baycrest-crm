import type { ContractDraft } from "@/db/schema";

// A removed draft is retained for reopening until its lead is explicitly deleted.
// A failed or interrupted send may already have created an external submission.
const activity = [
  "docusealSubmissionId", "docusealStatus", "baycrestStatus", "firmStatus",
  "baycrestSignUrl", "firmSignUrl", "documentUrl", "sentAt", "baycrestSignedAt",
  "firmViewedAt", "firmSignedAt", "completedAt", "declinedAt", "archivedAt",
  "lastEvent", "docusealError", "paidAt", "paidAmountCents", "stripeSessionId",
] as const;

type Draft = Pick<ContractDraft, "inquiryId" | "plan" | (typeof activity)[number]>;

export function deletionBlock(removedIds: ReadonlySet<string>, drafts: readonly Draft[]) {
  for (const draft of drafts) {
    if (activity.some(field => draft[field] !== null)) return "contract";
    if (!removedIds.has(draft.inquiryId) || draft.plan !== null) return "draft";
  }
  return null;
}

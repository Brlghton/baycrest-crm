"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { contractDrafts, inquiries, type ContractDraft } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { loadInquiryWithDraft, refreshDraftStatus } from "@/lib/contract-store";
import {
  CONTRACT_PLANS,
  PLAN_NOT_READY,
  DEFAULT_BATCHES,
  DEFAULT_CONSULTATIONS_PER_BATCH,
  DEFAULT_PRICE_PER_CONSULTATION,
  buildSubmissionRequest,
  clampInt,
  contractStage,
  canChoosePlan,
  hasBracketedBlanks,
  isContractPlan,
  isEmail,
  isLive,
  isPlanReady,
  totalDue,
  withClientReferenceId,
  wrongPaymentLink,
  type DraftTerms,
} from "@/lib/contracts";
import { appTimeZone, isIsoDate, todayISO } from "@/lib/dates";
import { archiveSubmission, baycrestSigner, createSubmission, docusealConnected } from "@/lib/docuseal";
import { isUuid } from "@/lib/text";

export type ContractResult =
  | { ok: true; draft: ContractDraft; url?: string }
  | { ok: false; error: string; draft?: ContractDraft };

function str(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function cleanTerms(input: Partial<Record<keyof DraftTerms, unknown>>): DraftTerms {
  const effective = str(input.effectiveDate, 10);
  return {
    firmName: str(input.firmName, 300),
    firmAddress: str(input.firmAddress, 500),
    state: str(input.state, 100),
    signerName: str(input.signerName, 200),
    signerTitle: str(input.signerTitle, 200),
    signerEmail: str(input.signerEmail, 320),
    signerPhone: str(input.signerPhone, 50),
    effectiveDate: isIsoDate(effective) ? effective : null,
    startDate: str(input.startDate, 200),
    batches: clampInt(input.batches, 1, 100, DEFAULT_BATCHES),
    consultationsPerBatch: clampInt(input.consultationsPerBatch, 1, 1000, DEFAULT_CONSULTATIONS_PER_BATCH),
    pricePerConsultation: clampInt(input.pricePerConsultation, 0, 1_000_000, DEFAULT_PRICE_PER_CONSULTATION),
    paymentLink: str(input.paymentLink, 1000),
    exclusivityArea: str(input.exclusivityArea, 500),
    specialTerms: str(input.specialTerms, 5000),
    qualificationCriteria: str(input.qualificationCriteria, 5000),
  };
}

async function load(inquiryId: string) {
  await requireSession();
  if (!isUuid(inquiryId)) return null;
  return loadInquiryWithDraft(inquiryId);
}

function locked(draft: ContractDraft) {
  return isLive(contractStage(draft));
}

export async function saveContractDraft(
  inquiryId: string,
  input: Partial<Record<keyof DraftTerms, unknown>>,
): Promise<ContractResult> {
  const found = await load(inquiryId);
  if (!found) return { ok: false, error: "Inquiry not found." };
  if (locked(found.draft)) return { ok: false, error: "Already sent. Start over to edit.", draft: found.draft };
  const terms = cleanTerms(input);
  terms.paymentLink = withClientReferenceId(terms.paymentLink, found.draft.id);
  const [draft] = await db
    .update(contractDrafts)
    .set({ ...terms, updatedAt: new Date() })
    .where(eq(contractDrafts.id, found.draft.id))
    .returning();
  return { ok: true, draft };
}

export async function sendContract(
  inquiryId: string,
  input: Partial<Record<keyof DraftTerms, unknown>>,
): Promise<ContractResult> {
  const found = await load(inquiryId);
  if (!found) return { ok: false, error: "Inquiry not found." };

  if (locked(found.draft)) {
    const draft = await refreshDraftStatus(found.draft);
    if (draft.baycrestSignUrl && draft.baycrestStatus !== "completed") {
      return { ok: true, draft, url: draft.baycrestSignUrl };
    }
    return { ok: false, error: "Already sent.", draft };
  }

  if (!docusealConnected()) return { ok: false, error: "DocuSeal is not connected yet.", draft: found.draft };

  const terms = cleanTerms(input);
  terms.paymentLink = withClientReferenceId(terms.paymentLink, found.draft.id);
  const { plan } = found.draft;
  if (!isContractPlan(plan)) return { ok: false, error: "Choose a contract type first.", draft: found.draft };
  if (!isPlanReady(plan)) return { ok: false, error: PLAN_NOT_READY, draft: found.draft };
  if (!isEmail(terms.signerEmail)) return { ok: false, error: "Add the signer email first.", draft: found.draft };
  if (hasBracketedBlanks(terms.qualificationCriteria)) {
    return { ok: false, error: "Fill in the [bracketed] parts of the criteria.", draft: found.draft };
  }
  if (wrongPaymentLink(terms.paymentLink, plan, totalDue(terms, plan))) {
    return { ok: false, error: "The payment link does not match the amount due.", draft: found.draft };
  }

  // Mark the send before contacting DocuSeal so a concurrent removal cannot
  // make this draft look unused. Removing a draft clears its selected plan.
  const [saved] = await db
    .update(contractDrafts)
    .set({ ...terms, lastEvent: "submission.requested", updatedAt: new Date() })
    .where(and(eq(contractDrafts.id, found.draft.id), eq(contractDrafts.plan, plan)))
    .returning();
  if (!saved) return { ok: false, error: "The draft changed. Reopen it before sending." };

  const effectiveDate = terms.effectiveDate ?? todayISO(new Date(), appTimeZone());
  const signer = baycrestSigner();
  try {
    const submitters = await createSubmission(
      buildSubmissionRequest({
        terms,
        effectiveDate,
        draftId: saved.id,
        baycrestEmail: signer.email,
        baycrestName: signer.name,
        plan,
      }),
    );
    const baycrest = submitters.find((s) => s.role === "Baycrest");
    const firm = submitters.find((s) => s.role === "Firm");
    const submissionId = baycrest?.submission_id ?? submitters[0]?.submission_id;
    if (!submissionId || !baycrest?.embed_src) {
      return { ok: false, error: "DocuSeal did not return a signing link.", draft: saved };
    }
    const now = new Date();
    const [draft] = await db
      .update(contractDrafts)
      .set({
        effectiveDate,
        docusealSubmissionId: submissionId,
        docusealStatus: "pending",
        baycrestStatus: baycrest.status ?? "awaiting",
        firmStatus: firm?.status ?? "awaiting",
        baycrestSignUrl: baycrest.embed_src,
        firmSignUrl: firm?.embed_src ?? null,
        documentUrl: null,
        sentAt: now,
        baycrestSignedAt: null,
        firmViewedAt: null,
        firmSignedAt: null,
        completedAt: null,
        declinedAt: null,
        archivedAt: null,
        lastEvent: "submission.created",
        statusCheckedAt: now,
        docusealError: null,
        updatedAt: now,
      })
      .where(eq(contractDrafts.id, saved.id))
      .returning();
    revalidatePath("/contracts");
    return { ok: true, draft, url: baycrest.embed_src };
  } catch (error) {
    const message = error instanceof Error ? error.message : "DocuSeal failed.";
    const [draft] = await db
      .update(contractDrafts)
      .set({ docusealError: message.slice(0, 300), updatedAt: new Date() })
      .where(eq(contractDrafts.id, saved.id))
      .returning();
    return { ok: false, error: `DocuSeal: ${message}`, draft };
  }
}

export async function refreshContract(inquiryId: string): Promise<ContractResult> {
  const found = await load(inquiryId);
  if (!found) return { ok: false, error: "Inquiry not found." };
  if (!found.draft.docusealSubmissionId || !docusealConnected()) return { ok: true, draft: found.draft };
  return { ok: true, draft: await refreshDraftStatus(found.draft) };
}

/** Archives the unsigned submission in DocuSeal and unlocks the draft. Nothing is emailed. */
export async function startOverContract(inquiryId: string): Promise<ContractResult> {
  const found = await load(inquiryId);
  if (!found) return { ok: false, error: "Inquiry not found." };
  const { draft } = found;
  if (contractStage(draft) === "signed") return { ok: false, error: "Signed contracts stay as they are.", draft };
  if (draft.docusealSubmissionId && !draft.archivedAt && docusealConnected()) {
    try {
      await archiveSubmission(draft.docusealSubmissionId);
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status !== 404) {
        const message = error instanceof Error ? error.message : "DocuSeal failed.";
        return { ok: false, error: `DocuSeal: ${message}`, draft };
      }
    }
  }
  const [updated] = await db
    .update(contractDrafts)
    .set({
      docusealSubmissionId: null,
      docusealStatus: null,
      baycrestStatus: null,
      firmStatus: null,
      baycrestSignUrl: null,
      firmSignUrl: null,
      documentUrl: null,
      sentAt: null,
      baycrestSignedAt: null,
      firmViewedAt: null,
      firmSignedAt: null,
      completedAt: null,
      declinedAt: null,
      archivedAt: null,
      lastEvent: null,
      docusealError: null,
      updatedAt: new Date(),
    })
    .where(eq(contractDrafts.id, draft.id))
    .returning();
  revalidatePath("/contracts");
  return { ok: true, draft: updated };
}

/** Sets which contract this person gets and loads that plan's payment link. Puts them back on the Contracts tab. */
export async function chooseContractPlan(inquiryId: string, plan: string): Promise<ContractResult> {
  const found = await load(inquiryId);
  if (!found) return { ok: false, error: "Inquiry not found." };
  if (!canChoosePlan(plan)) return { ok: false, error: "This contract type is not available.", draft: found.draft };
  if (locked(found.draft)) return { ok: false, error: "Already sent. Start over to change it.", draft: found.draft };
  const [draft] = await db
    .update(contractDrafts)
    .set({
      plan,
      consultationsPerBatch: CONTRACT_PLANS[plan].leadsPerBatch,
      paymentLink: withClientReferenceId(CONTRACT_PLANS[plan].paymentLink, found.draft.id),
      updatedAt: new Date(),
    })
    .where(eq(contractDrafts.id, found.draft.id))
    .returning();
  if (found.inquiry.contractsRemovedAt) {
    await db.update(inquiries).set({ contractsRemovedAt: null }).where(eq(inquiries.id, inquiryId));
  }
  if (!found.draft.plan || found.inquiry.contractsRemovedAt) revalidatePath("/contracts");
  return { ok: true, draft };
}

/** Takes a person off the Contracts tab. The inquiry stays, and DocuSeal is not touched. */
export async function removeFromContracts(inquiryId: string): Promise<{ ok: boolean }> {
  const found = await load(inquiryId);
  if (!found) return { ok: false };
  if (!locked(found.draft)) {
    await db.update(contractDrafts).set({ plan: null }).where(eq(contractDrafts.id, found.draft.id));
  }
  await db.update(inquiries).set({ contractsRemovedAt: new Date() }).where(eq(inquiries.id, inquiryId));
  revalidatePath("/contracts");
  return { ok: true };
}

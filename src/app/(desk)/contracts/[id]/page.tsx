import Link from "next/link";
import { notFound } from "next/navigation";
import { ContractPanel } from "@/components/contract-panel";
import { requireSession } from "@/lib/auth";
import { inquiryTitle } from "@/lib/contracts";
import { loadInquiryWithDraft, refreshDraftStatus } from "@/lib/contract-store";
import { appTimeZone, formatWhen, todayISO } from "@/lib/dates";
import { docusealConnected, docusealTestMode } from "@/lib/docuseal";
import { isUuid } from "@/lib/text";

export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const found = await loadInquiryWithDraft(id);
  if (!found) notFound();
  const connected = docusealConnected();
  // Fallback to the webhook: check DocuSeal every time the panel opens.
  const draft = connected && found.draft.docusealSubmissionId ? await refreshDraftStatus(found.draft) : found.draft;
  const zone = appTimeZone();
  return (
    <div className="mx-auto w-full max-w-3xl">
      <Link href="/inquiries" className="text-sm text-ink/60 underline-offset-4 hover:underline">
        Inquiries
      </Link>
      <header className="mt-2 mb-5">
        <h1 className="text-[clamp(1.75rem,6vw,2.5rem)] font-semibold leading-tight tracking-[-0.04em]">
          Contract for {draft.firmName || inquiryTitle(found.inquiry)}
        </h1>
        <p className="mt-1 text-sm text-ink/60">
          Inquiry from {inquiryTitle(found.inquiry)} on {formatWhen(found.inquiry.createdAt, zone)}
        </p>
      </header>
      <ContractPanel
        key={draft.id}
        inquiryId={found.inquiry.id}
        draft={draft}
        connected={connected}
        testMode={docusealTestMode()}
        today={todayISO(new Date(), zone)}
        zone={zone}
      />
    </div>
  );
}

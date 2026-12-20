import { and, desc, eq, isNotNull, isNull, or } from "drizzle-orm";
import { ContractsList } from "@/components/contracts-list";

import { db } from "@/db";
import { contractDrafts, inquiries } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { bookingFacts } from "@/lib/booked";
import { refreshLiveDrafts } from "@/lib/contract-store";
import { contractStage, inquiryTitle } from "@/lib/contracts";
import { appTimeZone, formatWhen } from "@/lib/dates";
import { docusealConnected, docusealTestMode } from "@/lib/docuseal";

export const dynamic = "force-dynamic";

export default async function ContractsPage() {
  await requireSession();
  const rows = await db
    .select({ inquiry: inquiries, draft: contractDrafts })
    .from(inquiries)
    .leftJoin(contractDrafts, eq(contractDrafts.inquiryId, inquiries.id))
    .where(and(isNull(inquiries.contractsRemovedAt), or(eq(inquiries.status, "booked"), isNotNull(contractDrafts.id))))
    .orderBy(desc(inquiries.createdAt))
    .limit(500);
  const connected = docusealConnected();
  const refreshed = connected
    ? await refreshLiveDrafts(rows.map(({ draft }) => draft).filter((draft) => draft !== null))
    : [];
  const byDraftId = new Map(refreshed.map((draft) => [draft.id, draft]));
  const zone = appTimeZone();
  const items = rows.map(({ inquiry, draft }) => {
    const current = draft ? (byDraftId.get(draft.id) ?? draft) : draft;
    const booking = bookingFacts(inquiry);
    return {
      id: inquiry.id,
      title: inquiryTitle(inquiry),
      firm: current?.firmName || inquiry.firm || "",
      email: inquiry.email ?? "",
      when: formatWhen(inquiry.createdAt, zone),
      stage: current ? contractStage(current) : ("draft" as const),
      paid: Boolean(current?.paidAt),
      phone: inquiry.phone ?? "",
      bookedStart: booking.bookedStart,
      bookedEvent: booking.bookedStart ? "Intro call" : booking.bookedEvent,
    };
  });
  return (
    <div className="mx-auto max-w-[1030px]">
      <ContractsList items={items} connected={connected} testMode={docusealTestMode()} />
    </div>
  );
}

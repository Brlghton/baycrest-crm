import { and, desc, eq, isNotNull, isNull, or } from "drizzle-orm";
import { ContractsList } from "@/components/contracts-list";

import { db } from "@/db";
import { contractDrafts, inquiries } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { bookingFacts } from "@/lib/booked";
import { refreshLiveDrafts } from "@/lib/contract-store";
import { contractStage, inquiryTitle, needsStatusRefresh } from "@/lib/contracts";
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
  // Stream only the refreshed status fields. The stored list is usable while DocuSeal responds.
  const pending = rows.map(({ draft }) => draft).filter((d) => d !== null).filter(needsStatusRefresh);
  const updates = connected && pending.length
    ? refreshLiveDrafts(pending).then(drafts => drafts.map(d => ({
        id: d.inquiryId, stage: contractStage(d), paid: Boolean(d.paidAt),
      })))
    : undefined;
  const zone = appTimeZone();
  const items = rows.map(({ inquiry, draft }) => {
    const booking = bookingFacts(inquiry);
    return {
      id: inquiry.id,
      title: inquiryTitle(inquiry),
      firm: draft?.firmName || inquiry.firm || "",
      email: inquiry.email ?? "",
      when: formatWhen(inquiry.createdAt, zone),
      stage: draft ? contractStage(draft) : ("draft" as const),
      paid: Boolean(draft?.paidAt),
      phone: inquiry.phone ?? "",
      bookedStart: booking.bookedStart,
      bookedEvent: booking.bookedStart ? "Intro call" : booking.bookedEvent,
    };
  });
  return (
    <div className="desk-directory">
      <ContractsList items={items} updates={updates} connected={connected} testMode={docusealTestMode()} />
    </div>
  );
}

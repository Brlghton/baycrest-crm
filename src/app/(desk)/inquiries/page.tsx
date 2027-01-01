import "../../inbound-overview.css";
import "../../inbound.css";
import { desc, eq } from "drizzle-orm";
import { Inbound } from "@/components/inbound";
import { db } from "@/db";
import { inquiries, inboundCalls, contractDrafts as draft } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { bookingFacts } from "@/lib/booked";
import { contractStage } from "@/lib/contracts";
import type { Call } from "@/lib/inbound-metrics";
import { appTimeZone, formatWhen } from "@/lib/dates";
import { isHiddenInquiryField, questionAnswerLabel, questionLabel } from "@/lib/inquiries";

export default async function InquiriesPage() {
  await requireSession();
  const zone = appTimeZone();
  const rows = await db
    .select({
      id: inquiries.id,
      name: inquiries.name,
      firm: inquiries.firm,
      email: inquiries.email,
      phone: inquiries.phone,
      source: inquiries.source,
      status: inquiries.status,
      notes: inquiries.notes,
      caseDetails: inquiries.caseDetails,
      createdAt: inquiries.createdAt,
      formAnswers: inquiries.formAnswers,
      firstResponseAt: inquiries.firstResponseAt,
      contract: {
        docusealSubmissionId: draft.docusealSubmissionId,
        docusealStatus: draft.docusealStatus,
        baycrestStatus: draft.baycrestStatus,
        firmStatus: draft.firmStatus,
        archivedAt: draft.archivedAt,
        completedAt: draft.completedAt,
        declinedAt: draft.declinedAt,
      },
    })
    .from(inquiries)
    .leftJoin(draft, eq(draft.inquiryId, inquiries.id))
    .orderBy(desc(inquiries.createdAt));
  const calls = await db.select().from(inboundCalls).orderBy(desc(inboundCalls.loggedAt));
  const history = new Map<string, Call[]>();
  for (const c of calls) {
    const entries = history.get(c.inquiryId) ?? [];
    entries.push({
      id: c.id,
      result: c.result,
      when: formatWhen(c.loggedAt, zone),
      at: c.loggedAt.getTime(),
      triage: c.triageCompleted,
      closing: c.closingAt?.getTime() ?? null,
      attendance: c.attendance,
      closingResult: c.closingResult,
    });
    history.set(c.inquiryId, entries);
  }
  return (
    <Inbound
      timeZone={zone}
      now={new Date().getTime()}
      items={rows.map(({ createdAt, formAnswers, firstResponseAt, contract, ...lead }) => ({
        ...lead,
        signed: !!contract && contractStage(contract) === "signed",
        created: createdAt.getTime(),
        response: firstResponseAt?.getTime() ?? null,
        discovery: Date.parse(String(formAnswers.booked_start_iso ?? "")) || null,
        calls: history.get(lead.id) ?? [],
        when: formatWhen(createdAt, zone),
        booking: bookingFacts({ ...lead, formAnswers }).bookedStart,
        answers: Object.entries(formAnswers)
          .filter(([key]) => !isHiddenInquiryField(key) && !key.startsWith("booked"))
          .map(([key, value]) => ({ label: questionLabel(key), value: questionAnswerLabel(key, value) })),
      }))}
    />
  );
}

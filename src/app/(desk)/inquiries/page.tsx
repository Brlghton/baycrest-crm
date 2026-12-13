import { desc } from "drizzle-orm";
import { Inbound } from "@/components/inbound";
import { db } from "@/db";
import { inquiries, inboundCalls } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { bookingFacts } from "@/lib/booked";
import { appTimeZone, formatWhen } from "@/lib/dates";
import { isHiddenInquiryField, questionAnswerLabel, questionLabel } from "@/lib/inquiries";

export default async function InquiriesPage() {
  await requireSession();
  const zone = appTimeZone();
  const rows = await db.select({
    id: inquiries.id, name: inquiries.name, firm: inquiries.firm, email: inquiries.email,
    phone: inquiries.phone, source: inquiries.source, status: inquiries.status,
    notes: inquiries.notes, caseDetails: inquiries.caseDetails, createdAt: inquiries.createdAt,
    formAnswers: inquiries.formAnswers,
  }).from(inquiries).orderBy(desc(inquiries.createdAt));
  const calls = await db.select().from(inboundCalls).orderBy(desc(inboundCalls.loggedAt));
  const history = new Map<string, { result: typeof calls[number]["result"]; when: string }[]>();
  for (const c of calls) {
    const entries = history.get(c.inquiryId) ?? [];
    entries.push({ result: c.result, when: formatWhen(c.loggedAt, zone) });
    history.set(c.inquiryId, entries);
  }
  return <Inbound items={rows.map(({ createdAt, formAnswers, ...lead }) => ({
    ...lead,
    calls: history.get(lead.id) ?? [],
    when: formatWhen(createdAt, zone),
    booking: bookingFacts({ ...lead, formAnswers }).bookedStart,
    answers: Object.entries(formAnswers)
      .filter(([key]) => !isHiddenInquiryField(key) && !key.startsWith("booked"))
      .map(([key, value]) => ({ label: questionLabel(key), value: questionAnswerLabel(key, value) })),
  }))} />;
}

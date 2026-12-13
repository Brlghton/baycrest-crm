import { desc } from "drizzle-orm";
import { Inbound } from "@/components/inbound";
import { db } from "@/db";
import { inquiries } from "@/db/schema";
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
  return <Inbound items={rows.map(({ createdAt, formAnswers, ...lead }) => ({
    ...lead,
    when: formatWhen(createdAt, zone),
    booking: bookingFacts({ ...lead, formAnswers }).bookedStart,
    answers: Object.entries(formAnswers)
      .filter(([key]) => !isHiddenInquiryField(key) && !key.startsWith("booked"))
      .map(([key, value]) => ({ label: questionLabel(key), value: questionAnswerLabel(key, value) })),
  }))} />;
}

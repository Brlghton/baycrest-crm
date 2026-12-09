import { EmailDesk } from "@/components/outreach/email-desk";
import { loadFlowTemplates, loadOutreach } from "@/db/queries";
import { appTimeZone, todayISO } from "@/lib/dates";

export default async function EmailOutreachPage() {
  const [{ people }, templates] = await Promise.all([loadOutreach(), loadFlowTemplates()]);
  const zone = appTimeZone();
  return <EmailDesk people={people} templates={templates} today={todayISO(new Date(), zone)} zone={zone} />;
}

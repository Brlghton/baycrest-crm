import { ChannelDesk } from "@/components/outreach/channel-desk";
import { loadFlowTemplates, loadOutreach } from "@/db/queries";
import { appTimeZone, todayISO } from "@/lib/dates";
import { gmailStatus } from "@/lib/gmail";
import { summarize } from "@/lib/send-queue";
import { readSendQueue } from "@/lib/send-runner";

export default async function EmailOutreachPage() {
  const [{ people }, templates, queue, gmail] = await Promise.all([loadOutreach(), loadFlowTemplates(), readSendQueue(), gmailStatus()]);
  const zone = appTimeZone();
  return <ChannelDesk channel="email" people={people} templates={templates} today={todayISO(new Date(), zone)} zone={zone} send={{ ...summarize(queue, new Date()), gmailConnected: gmail === "connected" }} />;
}

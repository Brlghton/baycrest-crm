import { redirect } from "next/navigation";
import { ChannelDesk } from "@/components/outreach/channel-desk";
import { loadFlowTemplates, loadOutreach } from "@/db/queries";
import { appTimeZone, todayISO } from "@/lib/dates";
import { readUndo } from "@/lib/undo-store";
import { firstParam } from "@/lib/text";

export default async function OutreachPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const tab = firstParam(params.tab);
  if (tab === "email") redirect("/outreach/email");
  if (tab === "metrics") redirect("/metrics");
  const [{ people }, templates] = await Promise.all([loadOutreach(), loadFlowTemplates()]);
  // Read after loadOutreach, which checks the sign in.
  const undo = (await readUndo("linkedin")).at(-1)?.label;
  const zone = appTimeZone();
  return <ChannelDesk channel="linkedin" people={people} templates={templates} today={todayISO(new Date(), zone)} zone={zone} undo={undo} />;
}

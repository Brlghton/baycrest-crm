import { redirect } from "next/navigation";
import { PageHeader } from "@/components/panel";
import { OutreachDesk, type Tab } from "@/components/outreach/outreach-desk";
import { loadOutreach } from "@/db/queries";
import { appTimeZone, todayISO } from "@/lib/dates";
import { gmailStatus } from "@/lib/gmail";
import { firstParam } from "@/lib/text";

function isTab(value: string): value is Tab {
  return value === "today" || value === "people" || value === "email" || value === "linkedin";
}

export default async function OutreachPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const tabParam = firstParam(params.tab);
  if (tabParam === "metrics") redirect("/metrics");
  const tab: Tab = isTab(tabParam) ? tabParam : "today";
  const { people, events } = await loadOutreach();
  const zone = appTimeZone();
  const gmail = await gmailStatus().catch(() => "not_connected" as const);
  const notices: Record<string, string> = {
    connected: "Gmail connected.",
    denied: "Gmail was not connected: access was declined.",
    failed: "Gmail connect failed. Try again.",
    no_refresh: "Google did not return a refresh token. Remove the app at myaccount.google.com/permissions and connect again.",
    wrong_account: "Sign in with brighton@baycrestgrowth.com to connect Gmail.",
  };
  const gmailNotice = notices[firstParam(params.gmail)] ?? "";

  return (
    <div>
      <PageHeader title="Outreach" />
      <OutreachDesk
        initialTab={tab}
        people={people}
        events={events}
        today={todayISO(new Date(), zone)}
        zone={zone}
        gmail={gmail}
        gmailNotice={gmailNotice}
      />
    </div>
  );
}

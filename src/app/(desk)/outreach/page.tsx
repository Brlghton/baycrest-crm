import { redirect } from "next/navigation";
import { PageHeader } from "@/components/panel";
import { OutreachDesk, type Tab } from "@/components/outreach/outreach-desk";
import { loadOutreach } from "@/db/queries";
import { appTimeZone, todayISO } from "@/lib/dates";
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

  return (
    <div>
      <PageHeader title="Outreach" />
      <OutreachDesk
        initialTab={tab}
        people={people}
        events={events}
        today={todayISO(new Date(), zone)}
        zone={zone}
      />
    </div>
  );
}

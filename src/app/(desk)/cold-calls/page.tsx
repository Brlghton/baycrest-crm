import { ColdCallsDesk, type ColdCallsTab } from "@/components/cold-calls/cold-calls-desk";
import { PageHeader } from "@/components/panel";
import { listColdCallDials, listColdCallLeads } from "@/db/queries";
import { appTimeZone } from "@/lib/dates";
import { firstParam } from "@/lib/text";

function isTab(value: string): value is ColdCallsTab {
  return value === "people" || value === "metrics";
}

export default async function ColdCallsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const tabParam = firstParam(params.tab);
  const tab: ColdCallsTab = isTab(tabParam) ? tabParam : "people";
  const [leads, dials] = await Promise.all([listColdCallLeads(), listColdCallDials()]);

  return (
    <div>
      <PageHeader title="Cold Calls" />
      <ColdCallsDesk initialTab={tab} leads={leads} dials={dials} zone={appTimeZone()} />
    </div>
  );
}

import { PageHeader } from "@/components/panel";
import { MetricsView } from "@/components/outreach/metrics-view";
import { loadOutreach } from "@/db/queries";
import { appTimeZone } from "@/lib/dates";

export default async function MetricsPage() {
  const { people, events } = await loadOutreach();
  return (
    <div>
      <PageHeader title="Metrics" />
      <MetricsView people={people} events={events} zone={appTimeZone()} />
    </div>
  );
}

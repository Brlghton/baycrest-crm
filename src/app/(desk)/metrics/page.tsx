import { MetricsView } from "@/components/outreach/metrics-view";
import { loadDealCounts, loadOutreach } from "@/db/queries";
import { appTimeZone, todayISO } from "@/lib/dates";

export default async function MetricsPage() {
  const [{ people }, deals] = await Promise.all([loadOutreach(), loadDealCounts()]);
  const zone = appTimeZone();
  return <MetricsView people={people} zone={zone} today={todayISO(new Date(), zone)} deals={deals} />;
}

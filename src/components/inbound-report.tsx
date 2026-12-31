import { useId } from "react";
import type { report } from "@/lib/inbound-metrics";

type Report = ReturnType<typeof report>;
const titles = ["New leads", "Avg. response time", "Contact rate", "Closing calls booked"];
const stages = [
  "Inbound leads",
  "Successfully contacted",
  "Triage completed",
  "Closing calls booked",
  "Closing calls attended",
  "Clients signed",
];
const explanations = [
  "Each inbound record counts once. Skyline records are positive replies.",
  "Spoke to the prospect, including immediate rejections.",
  "Finished qualification, including prospects who did not qualify.",
  "Share of triaged leads that booked a closing call.",
  "Attended appointments divided by attended appointments plus no-shows.",
  "Share of attendees with a signed contract.",
];
function pct(v: number | null) {
  return v == null ? "—" : (v * 100).toFixed(1).replace(/\.0$/, "") + "%";
}
function duration(ms: number) {
  const m = Math.round(ms / 60000);
  if (m < 1) return "<1 min";
  if (m < 60) return m + " min";
  if (m >= 1440) return Math.floor(m / 1440) + "d " + Math.floor((m % 1440) / 60) + "h";
  return Math.floor(m / 60) + "h " + (m % 60) + "m";
}
function Trend({ values }: { values: (number | null)[] }) {
  const id = useId();
  const max = Math.max(1, ...values.map((v) => v ?? 0));
  const pts = values.flatMap((v, i) =>
    v === null ? [] : [[(i * 196) / (values.length - 1) + 2, 38 - (v * 34) / max]],
  );
  if (!pts.length) return <div className="ib-trend" />;
  const path = pts.map(([x, y], i) => (i ? "L" : "M") + x + "," + y).join(" ");
  return (
    <svg className="ib-trend" viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor="#345873" stopOpacity=".26" />
          <stop offset="1" stopColor="#345873" stopOpacity=".03" />
        </linearGradient>
      </defs>
      <path d={path + " V40 H" + pts[0][0] + " Z"} fill={"url(#" + id + ")"} />
      <path d={path} stroke="#345873" strokeWidth="1.8" vectorEffect="non-scaling-stroke" fill="none" />
      {pts.length === 1 && <circle cx={pts[0][0]} cy={pts[0][1]} r="2" fill="#345873" />}
    </svg>
  );
}
function delta(value: number | null, old: number | null, index: number) {
  if (value === null || old === null) return "No comparison";
  if (old === 0 && value !== 0) return "New this period";
  if (value === old) return "No change";
  const direction = value > old;
  const diff =
    index === 2 ? (Math.abs(value - old) * 100).toFixed(1) + " pp" : pct(Math.abs(value - old) / old);
  return (
    <span className={direction !== (index === 1) ? "ib-good" : "ib-bad"}>
      {direction ? "↑" : "↓"} {diff}
    </span>
  );
}
export function InboundReport({ data, days, skyline }: { data: Report; days: number; skyline: boolean }) {
  const { current: c, previous, trend } = data;
  return (
    <>
      <div className="desk-cards ib-metrics">
        {titles.map((title, i) => {
          const v = c.values[i];
          return (
            <div className="desk-filter" key={title}>
              <span className="metric-label">{title}</span>
              <strong>{v == null ? "—" : i === 1 ? duration(v) : i === 2 ? pct(v) : v}</strong>
              <small>
                {previous ? (
                  <>
                    {delta(v, previous.values[i], i)} · prior {days}d
                  </>
                ) : (
                  "All time"
                )}
              </small>
              <Trend values={trend.map((t) => t[i])} />
            </div>
          );
        })}
      </div>
      <section className="ib-panel" aria-label="Sales conversion funnel">
        <div className="ib-line">
          <h2>Sales funnel</h2>
          <span>
            Overall conversion <b>{pct(c.overall)}</b>
          </span>
        </div>
        {stages.map((name, i) => (
          <div key={name} className="ib-step" title={explanations[i]}>
            <span>{i === 0 && skyline ? "Positive replies" : name}</span>
            <div className="ib-track">
              <div style={{ width: (c.counts[0] ? (100 * c.counts[i]) / c.counts[0] : 0) + "%" }} />
            </div>
            <b>{c.counts[i]}</b>
            <span>
              {i === 0 ? (
                ""
              ) : (
                <>
                  {i === 4 ? "Show rate " : i === 5 ? "Close rate " : ""}
                  {pct(c.rates[i])}
                </>
              )}
            </span>
          </div>
        ))}
        <details className="ib-info">
          <summary>How these numbers work</summary>
          <p>
            Filters use lead arrival dates. Each lead counts once per stage, even with repeat calls. Trends
            group leads by arrival time. Comparisons use the preceding equal period. Contact rate changes are
            in percentage points.
          </p>
          <p>
            Response time starts at CRM intake and ends at the first logged attempt or manually recorded
            response ({c.responses} timed leads). A rejection counts as contact. Only explicitly completed
            triage counts. {c.unknown} contacted leads have unknown triage.
          </p>
          <p>
            Stage rates use leads who reached both steps divided by those at the prior step. Historical
            records may skip steps. Show rate uses appointments ({c.arrivals} attended, {c.missed} no-shows),
            excluding pending, cancelled and rescheduled calls. {c.pending} leads have pending bookings.
          </p>
          <p>
            Close rate uses signed attendees divided by attendees. Overall conversion uses all signed
            contracts divided by inbound leads. Signatures come from Contracts. A dash means there is no
            denominator or timing data.
          </p>
        </details>
      </section>
    </>
  );
}

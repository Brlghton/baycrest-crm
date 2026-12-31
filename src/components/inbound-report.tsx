import { useRef, useState } from "react";
import { ArrowUp, ArrowDown, ChevronRight, X } from "lucide-react";
import { firstResponse, reached, type Activity, type report } from "@/lib/inbound-metrics";

type Row = Activity & {
  id: string;
  name: string | null;
  firm: string | null;
  email: string | null;
  phone: string | null;
};
type Report = ReturnType<typeof report<Row>>;
const titles = ["New leads", "Avg. response time", "Contact rate", "Closing calls booked"];
const names = ["Received", "Connected", "Triaged", "Booked", "Attended", "Signed"];
const stages = [
  "Inbound leads",
  "Successfully contacted",
  "Triage completed",
  "Closing calls booked",
  "Closing calls attended",
  "Clients signed",
];
const pct = (n: number | null) => (n === null ? "-" : Math.round(n * 100) + "%");
function duration(ms: number) {
  const m = Math.round(ms / 60000);
  if (m < 1) return "<1 min";
  if (m < 60) return m + " min";
  if (m >= 1440) return Math.floor(m / 1440) + "d " + Math.floor((m % 1440) / 60) + "h";
  return Math.floor(m / 60) + "h " + (m % 60) + "m";
}
function format(value: number | null, i: number) {
  if (value == null) return "-";
  if (i === 1) return duration(value);
  if (i === 2) return Math.round(value * 1000) / 10 + "%";
  return value.toLocaleString("en-US");
}

function MetricCards({ data, inspect }: { data: Report; inspect: (i: number) => void }) {
  return (
    <div className="metricCards">
      {titles.map((label, i) => {
        const value = data.current.values[i],
          prior = data.previous?.values[i];
        const delta =
          value == null || prior == null
            ? null
            : i === 2
              ? Math.round((value - prior) * 1000) / 10
              : i === 1
                ? Math.round(value / 60000) - Math.round(prior / 60000)
                : value - prior;
        const Arrow = delta != null && delta > 0 ? ArrowUp : ArrowDown;
        const difference =
          delta == null
            ? null
            : i === 2
              ? Math.abs(delta) + " pp"
              : i === 1
                ? duration(Math.abs(delta) * 60000)
                : Math.abs(delta).toLocaleString("en-US");
        const period = !data.previous.counts[0]
          ? "No prior leads"
          : delta == null
            ? "No comparison"
            : data.period === "Weekly"
              ? "vs last week"
              : "vs last month";
        return (
          <button key={label} className="metricCard" onClick={() => inspect(i)} aria-haspopup="dialog">
            <span className="metricLabel">{label}</span>
            <strong>{format(value, i)}</strong>
            <span className="comparison">
              {!!data.previous?.counts[0] &&
                (delta === 0
                  ? "No change "
                  : delta != null && (
                      <b className={delta > 0 !== (i === 1) ? "gain" : "loss"}>
                        <Arrow
                          size={17}
                          strokeWidth={3.25}
                          aria-label={delta > 0 ? "Up" : "Down"}
                          aria-hidden={false}
                          role="img"
                        />
                        {difference}
                      </b>
                    ))}{" "}
              {period}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function InboundReport({
  data,
  skyline,
  onLead,
}: {
  data: Report;

  skyline: boolean;
  onLead: (id: string) => void;
}) {
  const { current: c, rows } = data;
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, select] = useState(0);
  const inspect = (i: number) => {
    select(i);
    dialog.current?.showModal();
    if (dialog.current) dialog.current.scrollTop = 0;
  };
  const labels = [skyline ? "Positive replies" : stages[0], ...stages.slice(1), titles[1]];
  const entries = rows.filter((l) => {
    switch (selected) {
      case 1:
        return l.calls.some((c) => reached(c.result));
      case 2:
        return l.calls.some((c) => c.triage);
      case 3:
        return l.calls.some((c) => c.result === "booked");
      case 4:
        return l.calls.some((c) => c.attendance === "attended");
      case 5:
        return l.signed;
      case 6:
        return firstResponse(l) != null && firstResponse(l)! >= l.created;
      default:
        return true;
    }
  });
  const rateLabels = ["", "Contact rate", "Triage rate", "Booking rate", "Show rate", "Close rate"];
  return (
    <div className="firmStats">
      <MetricCards data={data} inspect={(i) => inspect([0, 6, 1, 3][i])} />
      <section className="statsPanel funnelView">
        <div className="statsTitle">
          <div>
            <h2>Sales funnel</h2>
            <p className="funnelCaption">Conversion at each stage</p>
          </div>
          <button className="firstCallBar" onClick={() => inspect(5)} aria-haspopup="dialog">
            <span>Overall conversion</span> <b>{pct(c.overall)}</b>
          </button>
        </div>
        <div className="funnelList">
          {c.counts.map((count, i) => {
            const height = rows.length ? count / rows.length : 0;
            const next = rows.length ? (c.counts[i + 1] ?? 0) / rows.length : 0;
            const rate = i ? rateLabels[i] + " " + pct(c.rates[i]) : "";
            return (
              <button
                key={names[i]}
                className="stage"
                onClick={() => inspect(i)}
                aria-haspopup="dialog"
                aria-label={[labels[i], count, rate].filter(Boolean).join(", ")}
                title={rate || labels[i]}
              >
                <span className="mobileStage" aria-hidden="true">
                  <span>{names[i]}</span>
                  {i > 0 && <span className="mobileRate">{pct(c.rates[i])}</span>}
                  <b>{count}</b>
                  <span className="mobileTrack">
                    <span data-filled={height > 0} style={{ width: height * 100 + "%" }} />
                  </span>
                </span>
                <span className="barBox">
                  <strong style={{ bottom: height * 100 + "%" }}>{count}</strong>
                  <span
                    className="stageBar"
                    data-filled={height > 0}
                    style={{ height: height * 100 + "%" }}
                  />
                  {i < names.length - 1 && (
                    <span
                      className="stageRate"
                      aria-hidden="true"
                      style={{ bottom: Math.max(10, (height + next) * 25) + "%" }}
                    >
                      {pct(c.rates[i + 1])}
                    </span>
                  )}
                </span>
                <span className="stageText">{names[i]}</span>
              </button>
            );
          })}
        </div>
      </section>
      <dialog className="drill" ref={dialog} aria-labelledby="stageTitle">
        <div className="sectionTitle">
          <h2 id="stageTitle">{labels[selected]}</h2>
          <button aria-label="Close" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <p className="drillSummary">
          {entries.length} {entries.length === 1 ? "lead" : "leads"}
        </p>
        {selected > 0 && selected < 6 && (
          <p>
            {rateLabels[selected]} {pct(c.rates[selected])}
          </p>
        )}
        <div className="drillList">
          {entries.map((l) => (
            <button
              key={l.id}
              className="drillLead"
              onClick={() => {
                dialog.current?.close();
                onLead(l.id);
              }}
            >
              {l.name || l.firm || l.email || l.phone || "Unnamed lead"}
              <i />
              <small>
                {selected === 6 ? duration(firstResponse(l)! - l.created) : l.name ? l.firm : l.email}
              </small>
              <ChevronRight />
            </button>
          ))}
          {!entries.length && <p>No matching leads.</p>}
        </div>
      </dialog>
    </div>
  );
}

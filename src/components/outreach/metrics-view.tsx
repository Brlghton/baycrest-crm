"use client";

import { useMemo } from "react";
import { Panel } from "@/components/panel";
import {
  ENDING_OUTCOMES,
  PATHWAYS,
  PATHWAY_LABEL,
  PLANS,
  pathwayOf,
  sequenceIndex,
  type Pathway,
} from "@/lib/cadence";
import { formatWatchTime, outreachTotals } from "@/lib/outreach-metrics";
import { OUTCOME_LABEL, isOutcome } from "@/lib/outcomes";
import type { Person, TouchEventRow } from "./types";

/** Replies that count as a positive result. Dead lead is a no-reply ending, not a win. */
const POSITIVE = ["positive_reply", "booked"];

const th = "sticky top-0 border-r border-b border-[#c7c9cc] bg-[#f1f3f4] px-2 py-2 text-left text-[13px] font-bold whitespace-nowrap text-black";
const td = "border-r border-b border-[#e2e3e5] bg-white px-2 py-1.5 text-black";

type StageRow = { key: string; label: string; reached: number; waiting: number; replied: number; positive: number };

export function MetricsView({
  people,
  events,
}: {
  people: Person[];
  events: TouchEventRow[];
  zone?: string;
}) {
  const data = useMemo(() => {
    const outcomes = { positive_reply: 0, neutral_reply: 0, negative_reply: 0, booked: 0, closed: 0, no_reply: 0, blank: 0 };
    const stages = new Map<Pathway, StageRow[]>();
    for (const pathway of PATHWAYS) {
      stages.set(
        pathway,
        PLANS[pathway]
          .filter((step) => step.key !== "dead_lead")
          .map((step) => ({ key: step.key, label: step.label, reached: 0, waiting: 0, replied: 0, positive: 0 })),
      );
    }
    for (const p of people) {
      const o = isOutcome(p.outcome) ? p.outcome : "blank";
      outcomes[o] += 1;
      const index = sequenceIndex(p.step);
      if (index < 0) continue;
      const rows = stages.get(pathwayOf(p)) ?? [];
      const ended = p.outcome != null && (ENDING_OUTCOMES as readonly string[]).includes(p.outcome);
      rows.forEach((row) => {
        const rowIndex = sequenceIndex(row.key);
        if (rowIndex <= index) row.reached += 1;
        if (rowIndex !== index) return;
        if (p.outcome === "neutral_reply") {
          row.replied += 1;
          row.waiting += 1;
        } else if (ended && p.outcome !== "closed") {
          row.replied += 1;
          if (POSITIVE.includes(p.outcome as string)) row.positive += 1;
        } else if (!ended) {
          row.waiting += 1;
        }
      });
    }
    const replies = outcomes.positive_reply + outcomes.negative_reply + outcomes.neutral_reply + outcomes.booked;
    const positive = outcomes.positive_reply + outcomes.booked;
    const totals = outreachTotals(people, events);
    return { outcomes, stages, replies, positive, totals };
  }, [people, events]);

  const rate = data.replies === 0 ? null : data.positive / data.replies;
  const loomsSent = data.totals.loom_sent;
  const funnel: Array<{ label: string; value: number; note?: string }> = [
    { label: "Loom sent", value: loomsSent },
    { label: "Replied (any reply)", value: data.replies },
    { label: OUTCOME_LABEL.positive_reply, value: data.outcomes.positive_reply },
    { label: OUTCOME_LABEL.neutral_reply, value: data.outcomes.neutral_reply },
    { label: OUTCOME_LABEL.negative_reply, value: data.outcomes.negative_reply },
    { label: OUTCOME_LABEL.booked, value: data.outcomes.booked },
  ];
  const widest = Math.max(1, ...funnel.map((f) => f.value));

  return (
    <div className="grid gap-6">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        <Tile label="Looms sent" value={data.totals.loom_sent} />
        <Tile label="Looms viewed" value={data.totals.loom_viewed} />
        <Tile
          label="Average watch time"
          value={formatAverageWatchPercent(data.totals.average_watch_percent)}
          hint={
            data.totals.average_watch_seconds != null
              ? `About ${formatWatchTime(data.totals.average_watch_seconds)}`
              : undefined
          }
        />
        <Tile label="Replies" value={data.replies} />
        <Tile label="Positive reply rate" value={rate == null ? "NA" : `${Math.round(rate * 100)}%`} />
        <Tile label="Booked" value={data.outcomes.booked} />
        <Tile label="Dead lead" value={data.outcomes.closed} />
      </div>

      <section className="grid content-start gap-2">
        <h2 className="text-lg font-semibold tracking-tight text-black">Outcome funnel</h2>
        <p className="text-sm text-black">From Loom sent down to booked. Each bar is the number of people.</p>
        <div className="grid gap-1.5">
          {funnel.map((row) => (
            <div key={row.label} className="grid grid-cols-[11rem_1fr_3rem] items-center gap-3 text-sm text-black">
              <span>{row.label}</span>
              <div className="h-5 rounded bg-deep">
                <div className="h-5 rounded bg-ink/70" style={{ width: `${Math.round((row.value / widest) * 100)}%` }} />
              </div>
              <span className="text-right font-semibold">{row.value}</span>
            </div>
          ))}
        </div>
        <div className="mt-2 grid max-w-sm gap-1 border-t border-[#c7c9cc] pt-2 text-sm text-black">
          <div className="flex justify-between">
            <span>{OUTCOME_LABEL.no_reply}</span>
            <span className="font-semibold">{data.outcomes.no_reply}</span>
          </div>
          <div className="flex justify-between">
            <span>{OUTCOME_LABEL.closed} (off to the side)</span>
            <span className="font-semibold">{data.outcomes.closed}</span>
          </div>
          <div className="flex justify-between">
            <span>No outcome set yet</span>
            <span className="font-semibold">{data.outcomes.blank}</span>
          </div>
        </div>
      </section>

      <section className="grid gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-black">Follow-up funnel</h2>
          <p className="text-sm text-black">
            Stage by stage, in order. Reached is everyone who got to that stage or past it. Waiting is who is on it now.
            Replied and Positive count people who answered while on that stage.
          </p>
        </div>
        {PATHWAYS.map((pathway) => {
          const rows = data.stages.get(pathway) ?? [];
          return (
            <div key={pathway} className="grid gap-1.5">
              <h3 className="text-sm font-semibold text-black">{PATHWAY_NAME[pathway]}</h3>
              <div className="-mx-4 overflow-x-auto sm:mx-0">
                <table className="w-max min-w-full border-separate border-spacing-0 border-t border-l border-[#c7c9cc] text-sm">
                  <thead>
                    <tr>
                      {["Stage", "Reached", "Waiting", "Replied", "Positive"].map((h) => (
                        <th key={h} className={th}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.key}>
                        <td className={td}>{row.label}</td>
                        <td className={`${td} font-semibold`}>{row.reached}</td>
                        <td className={`${td} font-semibold`}>{row.waiting}</td>
                        <td className={`${td} font-semibold`}>{row.replied}</td>
                        <td className={`${td} font-semibold`}>{row.positive}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}

const PATHWAY_NAME: Record<Pathway, string> = {
  email: `${PATHWAY_LABEL.email}: email is the primary channel`,
  linkedin_email: `${PATHWAY_LABEL.linkedin_email}: LinkedIn first, then email`,
  linkedin_only: `${PATHWAY_LABEL.linkedin_only}: no email on file`,
};

function formatAverageWatchPercent(percent: number | null) {
  if (percent == null || !Number.isFinite(percent)) return "n/a";
  return `${Math.round(percent)}%`;
}

function Tile({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <Panel className="p-4">
      <p className="text-xs font-semibold text-ink/60">{label}</p>
      <p className="mt-2 text-3xl font-semibold tracking-[-0.04em]">{value}</p>
      {hint ? <p className="mt-2 text-xs text-ink/60">{hint}</p> : null}
    </Panel>
  );
}


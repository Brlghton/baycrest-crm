"use client";

import { useMemo } from "react";
import { Panel } from "@/components/panel";
import {
  PATHWAYS,
  PLANS,
  pathwayOf,
  sequenceIndex,
  type Pathway,
} from "@/lib/cadence";
import { formatWhen } from "@/lib/dates";
import { formatWatchTime, latestLoomSync, outreachTotals, personHasLoom } from "@/lib/outreach-metrics";
import { OUTCOME_LABEL, displayOutcome, hasReplied } from "@/lib/outcomes";
import type { Person, TouchEventRow } from "./types";

const th = "sticky top-0 border-r border-b border-[#c7c9cc] bg-[#f1f3f4] px-2 py-2 text-left text-[13px] font-bold whitespace-nowrap text-black";
const td = "border-r border-b border-[#e2e3e5] bg-white px-2 py-1.5 text-black";

type StageRow = { key: string; label: string; here: number };

export function MetricsView({
  people,
  events,
  zone,
}: {
  people: Person[];
  events: TouchEventRow[];
  zone: string;
}) {
  const data = useMemo(() => {
    const outcomes = { replied: 0, positive_reply: 0, neutral_reply: 0, negative_reply: 0, booked: 0, no_reply: 0, blank: 0 };
    const stages = new Map<Pathway, { rows: StageRow[]; replied: number }>();
    for (const pathway of PATHWAYS) {
      stages.set(pathway, {
        replied: 0,
        rows: PLANS[pathway]
          .filter((step) => step.key !== "dead_lead")
          .map((step) => ({ key: step.key, label: step.label, here: 0 })),
      });
    }
    for (const p of people) {
      const o = displayOutcome(p.outcome) ?? "blank";
      outcomes[o] += 1;
      const index = sequenceIndex(p.step);
      if (index < 0) continue;
      const group = stages.get(pathwayOf(p));
      if (!group) continue;
      // Anyone who answered has left the sequence; they are counted as Replied, not on a stage.
      if (hasReplied(p.outcome)) {
        group.replied += 1;
        continue;
      }
      const row = group.rows.find((r) => sequenceIndex(r.key) === index);
      if (row) row.here += 1;
    }
    const replies = outcomes.replied + outcomes.positive_reply + outcomes.negative_reply + outcomes.neutral_reply + outcomes.booked;
    const positive = outcomes.positive_reply + outcomes.booked;
    // Loom numbers count pitch people only; interview asks carry no Loom.
    const pitchPeople = people.filter((p) => p.outreachType !== "interview");
    const pitchIds = new Set(pitchPeople.map((p) => p.id));
    const totals = outreachTotals(pitchPeople, events.filter((e) => !e.prospectId || pitchIds.has(e.prospectId)));
    // Reply rate by tag among people who were sent the first email or message.
    const byTag = { interview: { sent: 0, replied: 0 }, pitch: { sent: 0, replied: 0 } };
    for (const p of people) {
      if (!personHasLoom(p)) continue;
      const g = p.outreachType === "interview" ? byTag.interview : byTag.pitch;
      g.sent += 1;
      if (hasReplied(p.outcome)) g.replied += 1;
    }
    // LinkedIn invite A/B: reply rate among people who got a Loom, split by the checkbox.
    const ab = { on: { sent: 0, replied: 0 }, off: { sent: 0, replied: 0 } };
    for (const p of people) {
      if (!personHasLoom(p)) continue;
      const g = p.linkedinInvite ? ab.on : ab.off;
      g.sent += 1;
      if (hasReplied(p.outcome)) g.replied += 1;
    }
    return { outcomes, stages, replies, positive, totals, ab, byTag };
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
  const BAR_COLORS = ["bg-sky-600", "bg-violet-500", "bg-emerald-500", "bg-amber-500", "bg-rose-500", "bg-teal-600"];
  const pct = (g: { sent: number; replied: number }) => `${Math.round((g.replied / g.sent) * 100)}% (${g.replied} of ${g.sent})`;
  const showAb = data.ab.on.sent > 0 && data.ab.off.sent > 0;
  const lastSyncedAt = latestLoomSync(people);
  const widest = Math.max(1, ...funnel.map((f) => f.value));

  return (
    <div className="grid gap-6">
      <p className="text-xs text-ink/60">{lastSyncedAt ? `Last synced ${formatWhen(lastSyncedAt, zone)}` : "Not synced yet"}</p>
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
        <Tile label="Interview reply rate" value={data.byTag.interview.sent ? pct(data.byTag.interview) : "NA"} />
        <Tile label="Pitch reply rate" value={data.byTag.pitch.sent ? pct(data.byTag.pitch) : "NA"} />
        {showAb ? (
          <Tile
            label="Reply rate: LinkedIn invite vs none"
            value={`${pct(data.ab.on)} vs ${pct(data.ab.off)}`}
          />
        ) : null}
      </div>

      <section className="grid content-start gap-2">
        <h2 className="text-lg font-semibold tracking-tight text-black">Outcome funnel</h2>
        <div className="grid gap-1.5">
          {funnel.map((row, i) => (
            <div key={row.label} className="grid grid-cols-[11rem_1fr_3rem] items-center gap-3 text-sm text-black">
              <span>{row.label}</span>
              <div className="h-5 rounded bg-deep">
                <div className={`h-5 rounded ${BAR_COLORS[i % BAR_COLORS.length]}`} style={{ width: `${Math.round((row.value / widest) * 100)}%` }} />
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
          {data.outcomes.replied > 0 ? (
            <div className="flex justify-between">
              <span>Replied, outcome not picked yet</span>
              <span className="font-semibold">{data.outcomes.replied}</span>
            </div>
          ) : null}
          <div className="flex justify-between">
            <span>No outcome set yet</span>
            <span className="font-semibold">{data.outcomes.blank}</span>
          </div>
        </div>
      </section>

      <section className="grid gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-black">Where everyone is in the pipeline</h2>
          <p className="text-sm text-black">
            One number per stage: how many people are on that stage now, waiting for the next follow-up. People who replied
            leave the sequence and are counted under Replied.
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          {PATHWAYS.map((pathway) => {
            const group = data.stages.get(pathway);
            if (!group) return null;
            return (
              <div key={pathway} className="grid content-start gap-1.5">
                <h3 className="text-sm font-semibold text-black">{PATHWAY_NAME[pathway]}</h3>
                <table className="w-full border-separate border-spacing-0 border-t border-l border-[#c7c9cc] text-sm">
                  <thead>
                    <tr>
                      <th className={th}>Stage</th>
                      <th className={th}>People</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.rows.map((row) => (
                      <tr key={row.key}>
                        <td className={td}>{row.label}</td>
                        <td className={`${td} font-semibold`}>{row.here}</td>
                      </tr>
                    ))}
                    <tr>
                      <td className={td}>Replied (follow-ups stopped)</td>
                      <td className={`${td} font-semibold`}>{group.replied}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

const PATHWAY_NAME: Record<Pathway, string> = {
  email: "Email primary",
  linkedin_email: "LinkedIn primary, then email",
  linkedin_only: "LinkedIn only, no email",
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


"use client";

import { useMemo } from "react";
import { ChipPill } from "@/components/grid/chip";
import { Panel } from "@/components/panel";
import { ENDING_OUTCOMES, LINKEDIN_STATUSES, LINKEDIN_STATUS_LABEL, STEP_KEYS, stepLabelsAcross } from "@/lib/cadence";
import { LINKEDIN_CHIP, OUTCOME_CHIP, STEP_CHIP } from "@/lib/colors";
import { formatWatchTime, lastWeeks, outreachTotals, outreachWeekCounts } from "@/lib/outreach-metrics";
import { OUTCOMES, OUTCOME_LABEL, isOutcome } from "@/lib/outcomes";
import type { Person, TouchEventRow } from "./types";

const POSITIVE = ["positive_reply", "booked", "closed"];

const th = "sticky top-0 border-r border-b border-[#c7c9cc] bg-[#f1f3f4] px-2 py-2 text-left text-[13px] font-bold whitespace-nowrap text-black";
const td = "border-r border-b border-[#e2e3e5] bg-white px-2 py-1.5";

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
    const outcomes: Record<string, number> = { blank: 0 };
    for (const o of OUTCOMES) outcomes[o] = 0;
    const byLinkedin = new Map<string, number>();
    // Follow-up funnel: where each person is now, and the step they were on when they answered.
    const funnel = new Map<string, { active: number; replied: number; positive: number }>();
    for (const key of STEP_KEYS) funnel.set(key, { active: 0, replied: 0, positive: 0 });
    for (const p of people) {
      outcomes[isOutcome(p.outcome) ? p.outcome : "blank"] += 1;
      byLinkedin.set(p.linkedinStatus, (byLinkedin.get(p.linkedinStatus) ?? 0) + 1);
      const row = p.step ? funnel.get(p.step) : undefined;
      if (row) {
        if (p.outcome === "neutral_reply") {
          // Answered, but the sequence keeps going.
          row.replied += 1;
          row.active += 1;
        } else if (p.outcome && (ENDING_OUTCOMES as readonly string[]).includes(p.outcome)) {
          row.replied += 1;
          if (POSITIVE.includes(p.outcome)) row.positive += 1;
        } else {
          row.active += 1;
        }
      }
    }
    const replies = outcomes.positive_reply + outcomes.negative_reply + outcomes.neutral_reply + outcomes.booked + outcomes.closed;
    const positive = outcomes.positive_reply + outcomes.booked + outcomes.closed;
    const totals = outreachTotals(people, events);
    const weeks = lastWeeks(8, zone).map((week) => ({
      week,
      counts: outreachWeekCounts(people, events, week, zone),
    }));
    return { outcomes, byLinkedin, funnel, replies, positive, totals, weeks };
  }, [people, events, zone]);

  const rate = data.replies === 0 ? null : data.positive / data.replies;
  const maxLinkedin = Math.max(1, ...LINKEDIN_STATUSES.map((s) => data.byLinkedin.get(s) ?? 0));

  return (
    <div className="grid gap-5">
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
        <Tile label="Booked" value={data.outcomes.booked + data.outcomes.closed} />
        <Tile label="Closed" value={data.outcomes.closed} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="grid content-start gap-2">
          <h2 className="text-lg font-semibold tracking-tight">Outcome</h2>
          <table className="w-full border-separate border-spacing-0 overflow-hidden border-t border-l border-[#c7c9cc] text-sm">
            <thead>
              <tr>
                <th className={th}>Outcome</th>
                <th className={th}>People</th>
              </tr>
            </thead>
            <tbody>
              {OUTCOMES.map((o) => (
                <tr key={o}>
                  <td className={td}>
                    <ChipPill label={OUTCOME_LABEL[o]} chip={OUTCOME_CHIP[o]} />
                  </td>
                  <td className={`${td} font-semibold`}>{data.outcomes[o]}</td>
                </tr>
              ))}
              <tr>
                <td className={`${td} text-ink/50`}>Blank</td>
                <td className={`${td} font-semibold`}>{data.outcomes.blank}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className="grid content-start gap-2">
          <h2 className="text-lg font-semibold tracking-tight">LinkedIn status</h2>
          <table className="w-full border-separate border-spacing-0 border-t border-l border-[#c7c9cc] text-sm">
            <thead>
              <tr>
                <th className={th}>LinkedIn status</th>
                <th className={th}>People</th>
                <th className={`${th} w-1/2`}>Share</th>
              </tr>
            </thead>
            <tbody>
              {LINKEDIN_STATUSES.map((s) => {
                const total = data.byLinkedin.get(s) ?? 0;
                const chip = LINKEDIN_CHIP[s];
                return (
                  <tr key={s}>
                    <td className={td}>
                      <ChipPill label={LINKEDIN_STATUS_LABEL[s]} chip={chip} />
                    </td>
                    <td className={`${td} font-semibold`}>{total}</td>
                    <td className={td}>
                      <div className="h-2 w-full rounded-full bg-deep">
                        <div className={`h-2 rounded-full ${chip.dot}`} style={{ width: `${Math.round((total / maxLinkedin) * 100)}%` }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </div>

      <section className="grid gap-2">
        <h2 className="text-lg font-semibold tracking-tight">Follow-up</h2>
        <p className="text-sm text-ink/60">Where people are now, and the step they were on when they replied.</p>
        <div className="-mx-4 overflow-x-auto sm:mx-0">
          <table className="w-max min-w-full border-separate border-spacing-0 border-t border-l border-[#c7c9cc] text-sm">
            <thead>
              <tr>
                {["Step (by pathway)", "In it now", "Replied here", "Positive here"].map((h) => (
                  <th key={h} className={th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {STEP_KEYS.map((key) => {
                const row = data.funnel.get(key) ?? { active: 0, replied: 0, positive: 0 };
                const labels = stepLabelsAcross(key).join(" / ");
                return (
                  <tr key={key}>
                    <td className={td}>
                      <ChipPill label={labels} chip={STEP_CHIP[key]} />
                    </td>
                    <td className={`${td} font-semibold`}>{row.active}</td>
                    <td className={`${td} font-semibold`}>{row.replied}</td>
                    <td className={`${td} font-semibold`}>{row.positive}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-2">
        <h2 className="text-lg font-semibold tracking-tight">Weekly</h2>
        <div className="-mx-4 overflow-x-auto sm:mx-0">
          <table className="w-max min-w-full border-separate border-spacing-0 border-t border-l border-[#c7c9cc] text-sm">
            <thead>
              <tr>
                {["Week", "Looms sent", "Looms viewed", "Follow ups", "Positive reply", "Negative reply", "Neutral reply", "Booked", "Closed"].map((h) => (
                  <th key={h} className={th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.weeks.map(({ week, counts }) => (
                <tr key={week}>
                  <td className={`${td} font-bold text-black`}>{formatWeek(week)}</td>
                  <td className={td}>{counts.loom_sent}</td>
                  <td className={td}>{counts.loom_viewed}</td>
                  <td className={td}>{counts.follow_up}</td>
                  <td className={td}>{counts.positive_reply}</td>
                  <td className={td}>{counts.negative_reply}</td>
                  <td className={td}>{counts.reply}</td>
                  <td className={td}>{counts.call_booked}</td>
                  <td className={td}>{counts.closed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}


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

function formatWeek(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}

"use client";

import { useMemo } from "react";
import { ChipPill } from "@/components/grid/chip";
import { Panel } from "@/components/panel";
import { OUTCOME_CHIP, statusChip } from "@/lib/colors";
import { OUTCOMES, OUTCOME_LABEL, isOutcome } from "@/lib/outcomes";
import type { Person, Status, TouchEventRow } from "./types";

const th = "sticky top-0 border-r border-b border-[#c7c9cc] bg-[#f1f3f4] px-2 py-2 text-left text-[13px] font-bold whitespace-nowrap text-black";
const td = "border-r border-b border-[#e2e3e5] bg-white px-2 py-1.5";

export function MetricsView({
  people,
  statuses,
  events,
  zone,
}: {
  people: Person[];
  statuses: Status[];
  events: TouchEventRow[];
  zone: string;
}) {
  const data = useMemo(() => {
    const outcomes: Record<string, number> = { blank: 0 };
    for (const o of OUTCOMES) outcomes[o] = 0;
    const byStatus = new Map<string, number>();
    for (const p of people) {
      outcomes[isOutcome(p.outcome) ? p.outcome : "blank"] += 1;
      byStatus.set(p.statusId, (byStatus.get(p.statusId) ?? 0) + 1);
    }
    const replies = outcomes.positive_reply + outcomes.negative_reply + outcomes.booked + outcomes.closed;
    const positive = outcomes.positive_reply + outcomes.booked + outcomes.closed;
    const totals = countKinds(events);
    const weeks = lastWeeks(8, zone).map((week) => ({
      week,
      counts: countKinds(events.filter((event) => weekStart(event.occurredAt, zone) === week)),
    }));
    return { outcomes, byStatus, replies, positive, totals, weeks };
  }, [people, events, zone]);

  const rate = data.replies === 0 ? null : data.positive / data.replies;
  const maxStatus = Math.max(1, ...statuses.map((s) => data.byStatus.get(s.id) ?? 0));

  return (
    <div className="grid gap-5">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Tile label="Contacted" value={data.totals.contacted} />
        <Tile label="Looms sent" value={data.totals.loom_sent} />
        <Tile label="Replies" value={data.replies} />
        <Tile label="Positive reply rate" value={rate == null ? "0%" : `${Math.round(rate * 100)}%`} />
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
          <h2 className="text-lg font-semibold tracking-tight">Status</h2>
          <table className="w-full border-separate border-spacing-0 border-t border-l border-[#c7c9cc] text-sm">
            <thead>
              <tr>
                <th className={th}>Status</th>
                <th className={th}>People</th>
                <th className={`${th} w-1/2`}>Share</th>
              </tr>
            </thead>
            <tbody>
              {statuses.map((s) => {
                const total = data.byStatus.get(s.id) ?? 0;
                const chip = statusChip(s);
                return (
                  <tr key={s.id}>
                    <td className={td}>
                      <ChipPill label={s.label} chip={chip} />
                    </td>
                    <td className={`${td} font-semibold`}>{total}</td>
                    <td className={td}>
                      <div className="h-2 w-full rounded-full bg-deep">
                        <div className={`h-2 rounded-full ${chip.dot}`} style={{ width: `${Math.round((total / maxStatus) * 100)}%` }} />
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
        <h2 className="text-lg font-semibold tracking-tight">Weekly</h2>
        <div className="-mx-4 overflow-x-auto sm:mx-0">
          <table className="w-max min-w-full border-separate border-spacing-0 border-t border-l border-[#c7c9cc] text-sm">
            <thead>
              <tr>
                {["Week", "Contacted", "Looms", "Follow ups", "Calls", "Positive reply", "Negative reply", "Booked", "Closed"].map((h) => (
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
                  <td className={td}>{counts.contacted}</td>
                  <td className={td}>{counts.loom_sent}</td>
                  <td className={td}>{counts.follow_up}</td>
                  <td className={td}>{counts.call}</td>
                  <td className={td}>{counts.positive_reply}</td>
                  <td className={td}>{counts.negative_reply}</td>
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

function Tile({ label, value }: { label: string; value: number | string }) {
  return (
    <Panel className="p-4">
      <p className="text-xs font-semibold text-ink/60">{label}</p>
      <p className="mt-2 text-3xl font-semibold tracking-[-0.04em]">{value}</p>
    </Panel>
  );
}

function countKinds(events: TouchEventRow[]) {
  const totals = {
    contacted: 0,
    loom_sent: 0,
    follow_up: 0,
    call: 0,
    positive_reply: 0,
    negative_reply: 0,
    call_booked: 0,
    closed: 0,
  };
  for (const event of events) {
    if (event.kind in totals) totals[event.kind as keyof typeof totals] += 1;
  }
  return totals;
}

const dayFormatters = new Map<string, Intl.DateTimeFormat>();

function weekStart(value: Date | string, timeZone: string) {
  const date = value instanceof Date ? value : new Date(value);
  let fmt = dayFormatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    dayFormatters.set(timeZone, fmt);
  }
  const [year, month, day] = fmt.format(date).split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const weekday = utc.getUTCDay();
  utc.setUTCDate(utc.getUTCDate() - (weekday === 0 ? 6 : weekday - 1));
  return utc.toISOString().slice(0, 10);
}

function lastWeeks(count: number, timeZone: string) {
  const current = weekStart(new Date(), timeZone);
  const [year, month, day] = current.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, day));
  const weeks: string[] = [];
  for (let index = count - 1; index >= 0; index -= 1) {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() - index * 7);
    weeks.push(date.toISOString().slice(0, 10));
  }
  return weeks;
}

function formatWeek(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}

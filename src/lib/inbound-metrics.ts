import type { Result } from "./triage";

export const outcomes = ["scheduled", "attended", "no_show", "cancelled", "rescheduled"] as const;
export type Attendance = (typeof outcomes)[number];
export const closingResults = ["Contract sent", "Follow-up needed", "Closed lost", "Not qualified"] as const;
export type ClosingResult = (typeof closingResults)[number];
export type Call = {
  id: string;
  result: Result;
  when: string;
  at: number;
  triage: boolean | null;
  closing: number | null;
  closingResult?: ClosingResult | null;
  attendance: Attendance | null;
  receptionist?: string | null;
  callNotes?: string | null;
  recap?: string | null;
  calledAt?: number | null;
  notice?: { status: "sending" | "sent" | "failed"; sentAt: number | null; error: string | null } | null;
};
export type Activity = {
  created: number;
  response: number | null;
  discovery: number | null;
  calls: Call[];
  signed: boolean;
  status: string;
};
export function reached(result: Result) {
  return result !== "missed" && result !== "wrong" && result !== "reception";
}
export function firstResponse(l: Activity) {
  return l.response ?? l.calls.reduce<number | null>((v, c) => (v == null ? c.at : Math.min(v, c.at)), null);
}
export function nextCall(l: Activity, now: number) {
  const times = l.calls
    .filter(
      (c) =>
        c.result === "booked" &&
        c.closing &&
        c.closing > now &&
        (!c.attendance || c.attendance === "scheduled"),
    )
    .map((c) => c.closing!);
  if (l.discovery && l.discovery > now) times.push(l.discovery);
  return times.length ? Math.min(...times) : null;
}
export function inactive(l: Activity) {
  const last = l.calls[0];
  return (
    l.signed ||
    l.status === "not_a_fit" ||
    (last?.attendance === "attended" &&
      (last.closingResult === "Closed lost" || last.closingResult === "Not qualified"))
  );
}
export function queue(l: Activity, now: number) {
  if (inactive(l)) return null;
  if (nextCall(l, now)) return "Upcoming calls";
  if (!l.calls.length && !l.response && l.status === "new" && !l.discovery) return "New";
  return "In progress";
}
export const ratio = (a: number, b: number) => (b ? a / b : null);
export function stats(rows: Activity[]) {
  const contacted = rows.filter((l) => l.calls.some((c) => reached(c.result)));
  const triaged = contacted.filter((l) => l.calls.some((c) => c.triage));
  const booked = rows.filter((l) => l.calls.some((c) => c.result === "booked"));
  const attended = booked.filter((l) => l.calls.some((c) => c.attendance === "attended"));
  const signed = rows.filter((l) => l.signed);
  const times = rows.flatMap((l) => {
    const t = firstResponse(l);
    return t != null && t >= l.created ? [t - l.created] : [];
  });
  const arrivals = booked.flatMap((l) => l.calls.filter((c) => c.attendance === "attended")).length;
  const missed = booked.flatMap((l) => l.calls.filter((c) => c.attendance === "no_show")).length;
  const contact = ratio(contacted.length, rows.length);
  const show = ratio(arrivals, arrivals + missed);
  const close = ratio(attended.filter((l) => l.signed).length, attended.length);
  const bookedSet = new Set(booked);
  return {
    values: [
      rows.length,
      ratio(
        times.reduce((a, b) => a + b, 0),
        times.length,
      ),
      contact,
      booked.length,
    ],
    counts: [rows.length, contacted.length, triaged.length, booked.length, attended.length, signed.length],
    rates: [
      null,
      contact,
      ratio(triaged.length, contacted.length),
      ratio(triaged.filter((l) => bookedSet.has(l)).length, triaged.length),
      show,
      close,
    ],
    overall: ratio(signed.length, rows.length),
    arrivals,
    missed,
    responses: times.length,
    unknown: contacted.filter(
      (l) => !l.calls.some((c) => c.triage) && l.calls.some((c) => reached(c.result) && c.triage == null),
    ).length,
    pending: booked.filter((l) =>
      l.calls.some((c) => c.result === "booked" && (!c.attendance || c.attendance === "scheduled")),
    ).length,
  };
}
export const day = 86400000;

export type Period = "Weekly" | "Monthly";

export function report<T extends Activity>(leads: T[], period: Period, now: number, timeZone: string) {
  // Compare local calendar fields, so a DST transition never shifts the cutoff by an hour.
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  });
  function wallTime(ms: number) {
    const parts = Object.fromEntries(formatter.formatToParts(ms).map((p) => [p.type, Number(p.value)]));
    return Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
      new Date(ms).getUTCMilliseconds(),
    );
  }
  const local = wallTime(now);
  const date = new Date(local);
  const y = date.getUTCFullYear(),
    m = date.getUTCMonth();
  const weekly = period === "Weekly";
  const start = weekly ? Date.UTC(y, m, date.getUTCDate() - ((date.getUTCDay() + 6) % 7)) : Date.UTC(y, m, 1);
  const prior = weekly ? start - 7 * day : Date.UTC(y, m - 1, 1);
  const cutoff = Math.min(start - 1, prior + (local - start));
  const rows: T[] = [],
    previous: T[] = [];
  for (const lead of leads) {
    if (lead.created > now || lead.created < prior - day) continue;
    const at = wallTime(lead.created);
    if (at >= start) rows.push(lead);
    else if (at >= prior && at <= cutoff) previous.push(lead);
  }
  return { rows, previous: stats(previous), current: stats(rows), period };
}

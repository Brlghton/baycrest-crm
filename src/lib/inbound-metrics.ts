import type { Result } from "./triage";

export const outcomes = ["scheduled", "attended", "no_show", "cancelled", "rescheduled"] as const;
export type Attendance = (typeof outcomes)[number];
export type Call = {
  id: string;
  result: Result;
  when: string;
  at: number;
  triage: boolean | null;
  closing: number | null;
  attendance: Attendance | null;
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
  return result !== "missed" && result !== "wrong";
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
export function queue(l: Activity, now: number) {
  if (nextCall(l, now)) return "Upcoming calls";
  if (l.signed || l.status === "not_a_fit") return null;
  if (!l.calls.length && !l.response && l.status === "new" && !l.discovery) return "Needs attention";
  return "Follow-up required";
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
export function report<T extends Activity>(leads: T[], days: number, now: number) {
  const start = days ? now - days * day : leads.reduce((t, l) => Math.min(t, l.created), now - day);
  const rows = leads.filter((l) => l.created >= start && l.created <= now);
  const previous = days
    ? stats(leads.filter((l) => l.created >= start - days * day && l.created < start))
    : null;
  const n = days === 7 ? 7 : days === 30 ? 10 : 15;
  const bins: T[][] = Array.from({ length: n }, () => []);
  rows.forEach((l) => bins[Math.min(n - 1, Math.floor(((l.created - start) * n) / (now - start)))].push(l));
  return { rows, previous, current: stats(rows), trend: bins.map((bin) => stats(bin).values) };
}

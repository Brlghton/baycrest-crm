import { sequenceIndex } from "./cadence";

export type MetricPerson = {
  id?: string;
  contactedAt?: Date | string | null;
  loomSentAt?: Date | string | null;
  stepChangedAt?: Date | string | null;
  step?: string | null;
  linkedinStatus?: string | null;
  loomMade?: boolean | null;
  calledAt?: Date | string | null;
  loomViews?: number | null;
  loomWatchSeconds?: number | null;
  loomWatchPercent?: number | null;
  loomLastViewedAt?: Date | string | null;
  loomStatsSyncedAt?: Date | string | null;
};

export type MetricEvent = {
  prospectId?: string | null;
  kind: string;
  occurredAt: Date | string;
};

const EVENT_TOTALS = {
  contacted: 0,
  loom_sent: 0,
  follow_up: 0,
  call: 0,
  positive_reply: 0,
  negative_reply: 0,
  reply: 0,
  call_booked: 0,
  closed: 0,
};

export type OutreachTotals = typeof EVENT_TOTALS & {
  loom_made: number;
  loom_viewed: number;
  average_watch_percent: number | null;
  average_watch_seconds: number | null;
  loom_stats_synced_at: Date | null;
};

/** The Loom went out if it was dated, or if Follow-up is at or past Loom sent. */
export function personHasLoom(person: MetricPerson) {
  return hasDate(person.loomSentAt) || sequenceIndex(person.step) >= 0;
}

/** Touch-log kinds that mean the person was actually reached: a Loom, a follow-up message, or a call. */
const REACH_KINDS = new Set(["loom_sent", "follow_up", "call"]);

type ReachIndex = Map<string, Date>;

/** Earliest reach event per person. */
export function reachIndex(events: MetricEvent[]): ReachIndex {
  const index: ReachIndex = new Map();
  for (const event of events) {
    if (!event.prospectId || !REACH_KINDS.has(event.kind)) continue;
    const date = toDate(event.occurredAt);
    if (!date) continue;
    const seen = index.get(event.prospectId);
    if (!seen || date < seen) index.set(event.prospectId, date);
  }
  return index;
}

/**
 * Reached: sent a Loom (a Loom date or a Follow-up step at or past Loom sent),
 * or a logged follow-up message or call. A LinkedIn invite or a bare Contacted date does not count.
 */
export function personWasContacted(person: MetricPerson, reached: ReachIndex = new Map()) {
  if (personHasLoom(person) || hasDate(person.calledAt)) return true;
  return person.id != null && reached.has(person.id);
}

export function loomDate(person: MetricPerson) {
  return toDate(person.loomSentAt) ?? (sequenceIndex(person.step) >= 0 ? toDate(person.stepChangedAt) : null);
}

/** Date the person was first reached, by the same rule as personWasContacted. */
export function contactedDate(person: MetricPerson, reached: ReachIndex = new Map()) {
  const dates = [loomDate(person), toDate(person.calledAt), person.id != null ? reached.get(person.id) ?? null : null].filter(
    (date): date is Date => date != null,
  );
  if (dates.length === 0) return null;
  return dates.reduce((a, b) => (b < a ? b : a));
}

export function countEventKinds(events: MetricEvent[]): OutreachTotals {
  const totals: OutreachTotals = {
    ...EVENT_TOTALS,
    loom_made: 0,
    loom_viewed: 0,
    average_watch_percent: null,
    average_watch_seconds: null,
    loom_stats_synced_at: null,
  };
  for (const event of events) {
    if (event.kind in EVENT_TOTALS) totals[event.kind as keyof typeof EVENT_TOTALS] += 1;
  }
  return totals;
}

/** A sent Loom counts as viewed when a sync recorded at least one view, a completion rate, or a last viewed time. */
export function personLoomViewed(person: MetricPerson) {
  if (!personHasLoom(person)) return false;
  return (person.loomViews ?? 0) > 0 || person.loomWatchPercent != null || hasDate(person.loomLastViewedAt);
}

export function viewDate(person: MetricPerson) {
  return personLoomViewed(person) ? toDate(person.loomLastViewedAt) : null;
}

function mean(values: number[]) {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Average completion rate across viewed Looms only. Null when none have a percent. */
export function averageWatchPercent(people: MetricPerson[]) {
  return mean(
    people
      .filter(personLoomViewed)
      .map((person) => person.loomWatchPercent)
      .filter((value): value is number => value != null && Number.isFinite(value)),
  );
}

/** Average watch time in seconds across viewed Looms that have a time. Null when none do. */
export function averageWatchSeconds(people: MetricPerson[]) {
  return mean(
    people
      .filter(personLoomViewed)
      .map((person) => person.loomWatchSeconds)
      .filter((value): value is number => value != null && Number.isFinite(value)),
  );
}

export function latestLoomSync(people: MetricPerson[]) {
  const dates = people.map((person) => toDate(person.loomStatsSyncedAt)).filter((date): date is Date => date != null);
  if (dates.length === 0) return null;
  return dates.reduce((latest, date) => (date > latest ? date : latest));
}

/** Headline Average watch time value, for example "35% of video". Null when there is no completion data. */
export function formatCompletion(percent: number | null) {
  if (percent == null || !Number.isFinite(percent)) return null;
  return `${Math.round(percent)}% of video`;
}

/** Approximate watch time as m:ss. */
export function formatWatchTime(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${rest.toString().padStart(2, "0")}`;
}

/**
 * Headline Outreach metrics. Contacted and Looms sent are unique people
 * (a missing touch-log row should not drop someone who is clearly past that stage).
 * Looms made is a separate tracking checkbox and never changes Looms sent.
 * Follow-ups, calls, and weekly outcome ticks still come from the touch log.
 */
export function outreachTotals(people: MetricPerson[], events: MetricEvent[]): OutreachTotals {
  const totals = countEventKinds(events);
  const reached = reachIndex(events);
  totals.contacted = people.filter((person) => personWasContacted(person, reached)).length;
  totals.loom_sent = people.filter(personHasLoom).length;
  totals.loom_made = people.filter((person) => person.loomMade === true).length;
  totals.loom_viewed = people.filter(personLoomViewed).length;
  totals.average_watch_percent = averageWatchPercent(people);
  totals.average_watch_seconds = averageWatchSeconds(people);
  totals.loom_stats_synced_at = latestLoomSync(people);
  return totals;
}

export function outreachWeekCounts(
  people: MetricPerson[],
  events: MetricEvent[],
  week: string,
  timeZone: string,
): OutreachTotals {
  const totals = countEventKinds(events.filter((event) => weekStart(event.occurredAt, timeZone) === week));
  const reached = reachIndex(events);
  totals.contacted = people.filter((person) => {
    const date = contactedDate(person, reached);
    return date != null && weekStart(date, timeZone) === week;
  }).length;
  totals.loom_sent = people.filter((person) => {
    const date = loomDate(person);
    return date != null && weekStart(date, timeZone) === week;
  }).length;
  totals.loom_viewed = people.filter((person) => {
    const date = viewDate(person);
    return date != null && weekStart(date, timeZone) === week;
  }).length;
  return totals;
}

function hasDate(value: Date | string | null | undefined) {
  return toDate(value) != null;
}

function toDate(value: Date | string | null | undefined) {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

const dayFormatters = new Map<string, Intl.DateTimeFormat>();

export function weekStart(value: Date | string, timeZone: string) {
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

export function lastWeeks(count: number, timeZone: string) {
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

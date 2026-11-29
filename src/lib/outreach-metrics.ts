import { sequenceIndex } from "./cadence";

export type MetricPerson = {
  contactedAt?: Date | string | null;
  loomSentAt?: Date | string | null;
  stepChangedAt?: Date | string | null;
  step?: string | null;
  linkedinStatus?: string | null;
  loomMade?: boolean | null;
};

export type MetricEvent = {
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
  call_booked: 0,
  closed: 0,
};

export type OutreachTotals = typeof EVENT_TOTALS & { loom_made: number };

/** The Loom went out if it was dated, or if Follow-up is at or past Loom sent. */
export function personHasLoom(person: MetricPerson) {
  return hasDate(person.loomSentAt) || sequenceIndex(person.step) >= 0;
}

/** First contact: a contact date, a Loom, or a LinkedIn invite / connection. */
export function personWasContacted(person: MetricPerson) {
  if (hasDate(person.contactedAt) || personHasLoom(person)) return true;
  return person.linkedinStatus === "invite_sent" || person.linkedinStatus === "connected";
}

export function loomDate(person: MetricPerson) {
  return toDate(person.loomSentAt) ?? (sequenceIndex(person.step) >= 0 ? toDate(person.stepChangedAt) : null);
}

export function contactedDate(person: MetricPerson) {
  return toDate(person.contactedAt) ?? loomDate(person);
}

export function countEventKinds(events: MetricEvent[]): OutreachTotals {
  const totals: OutreachTotals = { ...EVENT_TOTALS, loom_made: 0 };
  for (const event of events) {
    if (event.kind in totals) totals[event.kind as keyof OutreachTotals] += 1;
  }
  return totals;
}

/**
 * Headline Outreach metrics. Contacted and Looms sent are unique people
 * (a missing touch-log row should not drop someone who is clearly past that stage).
 * Looms made is a separate tracking checkbox and never changes Looms sent.
 * Follow-ups, calls, and weekly outcome ticks still come from the touch log.
 */
export function outreachTotals(people: MetricPerson[], events: MetricEvent[]): OutreachTotals {
  const totals = countEventKinds(events);
  totals.contacted = people.filter(personWasContacted).length;
  totals.loom_sent = people.filter(personHasLoom).length;
  totals.loom_made = people.filter((person) => person.loomMade === true).length;
  return totals;
}

export function outreachWeekCounts(
  people: MetricPerson[],
  events: MetricEvent[],
  week: string,
  timeZone: string,
): OutreachTotals {
  const totals = countEventKinds(events.filter((event) => weekStart(event.occurredAt, timeZone) === week));
  totals.contacted = people.filter((person) => {
    const date = contactedDate(person);
    return date != null && weekStart(date, timeZone) === week;
  }).length;
  totals.loom_sent = people.filter((person) => {
    const date = loomDate(person);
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

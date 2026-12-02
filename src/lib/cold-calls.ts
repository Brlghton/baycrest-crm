/**
 * Cold Calls. The only thing picked between calls is Outcome: each pick is one dial,
 * except Closed, which marks a booked lead as a client and adds no dial.
 * Metrics are counted from those picks.
 */

/** Legacy: the cold_call_leads.status column is kept in the database but no longer shown or set by the app. */
export type ColdStatus = string;

export const COLD_OUTCOMES = [
  "no_answer",
  "gatekeeper",
  "bad_number",
  "not_interested",
  "call_back",
  "email_requested",
  "booked",
  "closed",
] as const;
export type ColdOutcome = (typeof COLD_OUTCOMES)[number];

export const COLD_OUTCOME_LABEL: Record<ColdOutcome, string> = {
  no_answer: "No answer",
  gatekeeper: "Gatekeeper",
  bad_number: "Bad number",
  not_interested: "Not interested",
  call_back: "Call back",
  email_requested: "Email requested",
  booked: "Booked",
  closed: "Closed",
};

/** A second pick on the same lead within this window corrects the last dial instead of adding one. */
export const DIAL_CORRECTION_MS = 2 * 60 * 1000;

export function isColdOutcome(value: unknown): value is ColdOutcome {
  return typeof value === "string" && (COLD_OUTCOMES as readonly string[]).includes(value);
}

/** Stored outcome as shown in the app. "wrong_number" was renamed Bad number. */
export function normalizeOutcome(value: string | null | undefined): ColdOutcome | null {
  if (value === "wrong_number") return "bad_number";
  return isColdOutcome(value) ? value : null;
}

/** Closed is the one pick that isn't a dial. */
export function countsAsDial(outcome: ColdOutcome) {
  return outcome !== "closed";
}

// ---- Metrics ----

export type MetricLead = {
  id: string;
  outcome: string | null;
  bookedAt: Date | string | null;
  closedAt: Date | string | null;
};

export type MetricDial = { leadId: string; occurredAt: Date | string };

function dayIn(value: Date | string, timeZone: string) {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/** Monday of the week the day falls in, as YYYY-MM-DD. */
export function weekOf(isoDay: string) {
  const [year, month, day] = isoDay.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = date.getUTCDay();
  date.setUTCDate(date.getUTCDate() - (weekday === 0 ? 6 : weekday - 1));
  return date.toISOString().slice(0, 10);
}

function weeksBack(fromWeek: string, count: number) {
  const [year, month, day] = fromWeek.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, day));
  const weeks: string[] = [];
  for (let index = count - 1; index >= 0; index -= 1) {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() - index * 7);
    weeks.push(date.toISOString().slice(0, 10));
  }
  return weeks;
}

export function coldCallMetrics(leads: MetricLead[], dials: MetricDial[], now: Date, timeZone: string, weekCount = 8) {
  const today = dayIn(now, timeZone);
  const thisWeek = weekOf(today);
  const weeks = weeksBack(thisWeek, weekCount);
  const dialsByWeek = new Map(weeks.map((week) => [week, 0]));
  const bookedByWeek = new Map(weeks.map((week) => [week, 0]));

  let dialsToday = 0;
  const dialedIds = new Set<string>();
  for (const dial of dials) {
    dialedIds.add(dial.leadId);
    const day = dayIn(dial.occurredAt, timeZone);
    if (day === today) dialsToday += 1;
    const week = weekOf(day);
    if (dialsByWeek.has(week)) dialsByWeek.set(week, (dialsByWeek.get(week) ?? 0) + 1);
  }

  let booked = 0;
  let closed = 0;
  let left = 0;
  const outcomeCounts = Object.fromEntries(COLD_OUTCOMES.map((o) => [o, 0])) as Record<ColdOutcome, number>;
  for (const lead of leads) {
    const picked = normalizeOutcome(lead.outcome);
    if (picked) outcomeCounts[picked] += 1;
    // Not called yet: no dial logged and nothing picked.
    if (!dialedIds.has(lead.id) && !lead.outcome) left += 1;
    if (lead.bookedAt) {
      booked += 1;
      const week = weekOf(dayIn(lead.bookedAt, timeZone));
      if (bookedByWeek.has(week)) bookedByWeek.set(week, (bookedByWeek.get(week) ?? 0) + 1);
    }
    if (lead.closedAt) closed += 1;
  }

  const dialed = leads.length - left;
  return {
    dialsToday,
    dialsThisWeek: dialsByWeek.get(thisWeek) ?? 0,
    dialsTotal: dials.length,
    booked,
    closed,
    leadsTotal: leads.length,
    leadsDialed: dialed,
    leadsLeft: left,
    /** Leads by their current outcome. Email requested = gave an email and asked to be emailed. */
    outcomeCounts,
    emailRequested: outcomeCounts.email_requested,
    /** Calls booked ÷ leads dialed. Null until someone has been dialed. */
    bookingRate: dialed === 0 ? null : booked / dialed,
    /** Dials it takes to book one call. Null until the first booking. */
    dialsPerBooking: booked === 0 ? null : dials.length / booked,
    /** Closed ÷ booked. */
    closeRate: booked === 0 ? null : closed / booked,
    weeks: weeks.map((week) => ({ week, dials: dialsByWeek.get(week) ?? 0, booked: bookedByWeek.get(week) ?? 0 })),
  };
}

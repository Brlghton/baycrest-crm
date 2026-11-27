import { addDays } from "./dates";

export type CadenceChannel = "linkedin" | "email" | "phone";

/**
 * The outreach sequence. Each entry is the Status a person is in once that
 * step is done, and the business day it falls on (Loom = day 0).
 * The next step is due the gap in business days after the date the
 * person's Status was last changed, so a late step pushes the rest back.
 */
export const SEQUENCE = [
  { key: "loom_sent", label: "Loom sent", step: "Loom", day: 0 },
  { key: "follow_up_sent", label: "Follow-up sent", step: "Follow-up", day: 1 },
  { key: "call_1", label: "Call 1", step: "Call 1", day: 2 },
  { key: "email_sent", label: "Email sent", step: "Email", day: 3 },
  { key: "call_2", label: "Call 2", step: "Call 2", day: 5 },
  { key: "email_follow_up", label: "Email follow-up", step: "Email follow-up", day: 6 },
  { key: "call_3", label: "Call 3", step: "Call 3", day: 8 },
] as const;

export type SequenceKey = (typeof SEQUENCE)[number]["key"];
export type StepKind = "loom" | "followUp" | "email" | "call";

export const STEP_KIND: Record<SequenceKey, StepKind> = {
  loom_sent: "loom",
  follow_up_sent: "followUp",
  call_1: "call",
  email_sent: "email",
  call_2: "call",
  email_follow_up: "email",
  call_3: "call",
};

const CALL_NUMBER: Partial<Record<SequenceKey, number>> = { call_1: 1, call_2: 2, call_3: 3 };
export const TOTAL_CALLS = 3;

/** Outcomes that mean they answered, so the sequence stops. "No reply" keeps it going. */
export const ENDING_OUTCOMES = ["positive_reply", "negative_reply", "booked", "closed"] as const;

export function isSequenceKey(value: unknown): value is SequenceKey {
  return typeof value === "string" && SEQUENCE.some((step) => step.key === value);
}

export function sequenceIndex(key: string | null | undefined) {
  return key ? SEQUENCE.findIndex((step) => step.key === key) : -1;
}

export type CadencePerson = {
  statusKey: string | null;
  statusChangedAt: Date | string | null;
  outcome?: string | null;
  linkedinUrl: string | null;
  email: string | null;
  phone: string | null;
};

export type DueAction = {
  /** Status the person moves to when this step is done. */
  step: SequenceKey;
  kind: StepKind;
  /** Short name of the step, e.g. "Call 2". */
  label: string;
  callNumber: number | null;
  channel: CadenceChannel | null;
  state: "due" | "overdue" | "upcoming";
  dueDate: string;
};

function calendarDay(value: Date | string, timeZone: string) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

// ---- Business days (weekends and U.S. firm holidays are skipped) ----

function iso(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function weekday(isoDate: string) {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

/** nth weekday (0 = Sunday) of a month; n = -1 means the last one. */
function nthWeekday(year: number, month: number, dow: number, n: number) {
  if (n > 0) {
    const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const day = 1 + ((dow - first + 7) % 7) + (n - 1) * 7;
    return iso(year, month, day);
  }
  const lastDate = new Date(Date.UTC(year, month, 0));
  const back = (lastDate.getUTCDay() - dow + 7) % 7;
  return iso(year, month, lastDate.getUTCDate() - back);
}

/** Fixed-date holiday moved to Friday or Monday when it lands on a weekend. */
function observed(year: number, month: number, day: number) {
  const date = iso(year, month, day);
  const dow = weekday(date);
  if (dow === 6) return addDays(date, -1);
  if (dow === 0) return addDays(date, 1);
  return date;
}

const holidayCache = new Map<number, Set<string>>();

/** U.S. federal holidays most firms close for, plus the Friday after Thanksgiving. */
export function usHolidays(year: number) {
  const cached = holidayCache.get(year);
  if (cached) return cached;
  const thanksgiving = nthWeekday(year, 11, 4, 4);
  const set = new Set<string>([
    observed(year, 1, 1),
    nthWeekday(year, 1, 1, 3),
    nthWeekday(year, 2, 1, 3),
    nthWeekday(year, 5, 1, -1),
    observed(year, 6, 19),
    observed(year, 7, 4),
    nthWeekday(year, 9, 1, 1),
    thanksgiving,
    addDays(thanksgiving, 1),
    observed(year, 12, 25),
  ]);
  holidayCache.set(year, set);
  return set;
}

export function isBusinessDay(isoDate: string) {
  const dow = weekday(isoDate);
  if (dow === 0 || dow === 6) return false;
  const year = Number(isoDate.slice(0, 4));
  // New Year's Day of next year can be observed on Dec 31.
  return !usHolidays(year).has(isoDate) && !usHolidays(year + 1).has(isoDate);
}

export function addBusinessDays(isoDate: string, days: number) {
  let date = isoDate;
  let left = days;
  while (left > 0) {
    date = addDays(date, 1);
    if (isBusinessDay(date)) left -= 1;
  }
  return date;
}

// ---- Next step ----

export function followUpChannel(person: Pick<CadencePerson, "linkedinUrl" | "email">): CadenceChannel | null {
  if (person.linkedinUrl) return "linkedin";
  if (person.email) return "email";
  return null;
}

function channelFor(kind: StepKind, person: CadencePerson): CadenceChannel | null {
  if (kind === "call") return "phone";
  if (kind === "email") return "email";
  return followUpChannel(person);
}

/** The person's next sequence step, whether or not it is due yet. Null when they are not in the sequence. */
export function nextAction(person: CadencePerson, today: string, timeZone = "UTC"): DueAction | null {
  if (person.outcome && (ENDING_OUTCOMES as readonly string[]).includes(person.outcome)) return null;
  const index = sequenceIndex(person.statusKey);
  if (index < 0 || index >= SEQUENCE.length - 1 || !person.statusChangedAt) return null;
  const from = calendarDay(person.statusChangedAt, timeZone);
  if (!from) return null;
  const current = SEQUENCE[index];
  const next = SEQUENCE[index + 1];
  const dueDate = addBusinessDays(from, next.day - current.day);
  const kind = STEP_KIND[next.key];
  return {
    step: next.key,
    kind,
    label: next.step,
    callNumber: CALL_NUMBER[next.key] ?? null,
    channel: channelFor(kind, person),
    state: dueDate < today ? "overdue" : dueDate === today ? "due" : "upcoming",
    dueDate,
  };
}

/** Step due today or overdue. */
export function dueAction(person: CadencePerson, today: string, timeZone = "UTC"): DueAction | null {
  const next = nextAction(person, today, timeZone);
  if (!next || next.state === "upcoming") return null;
  return next;
}

/** Step due after today and within the next `aheadDays` business days. */
export function upcomingAction(
  person: CadencePerson,
  today: string,
  timeZone = "UTC",
  aheadDays = 2,
): DueAction | null {
  const next = nextAction(person, today, timeZone);
  if (!next || next.state !== "upcoming") return null;
  if (next.dueDate > addBusinessDays(today, aheadDays)) return null;
  return next;
}

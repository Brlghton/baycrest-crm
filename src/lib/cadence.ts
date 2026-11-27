import { addDays } from "./dates";

export type Channel = "linkedin" | "email";
export type CadenceChannel = Channel | "phone";

// ---- The four Outreach columns (2026-11-27) ----
// 1. LinkedIn status: the connection only. Never starts follow-ups.
// 2. Primary: LinkedIn or Email, the channel the Loom and follow-ups go on.
// 3. Follow-up: the step in the sequence. Labels depend on Primary.
// 4. Outcome: lives in outcomes.ts.

export const LINKEDIN_STATUSES = ["not_connected", "invite_sent", "connected"] as const;
export type LinkedinStatus = (typeof LINKEDIN_STATUSES)[number];
export const LINKEDIN_STATUS_LABEL: Record<LinkedinStatus, string> = {
  not_connected: "Not connected",
  invite_sent: "Invite sent",
  connected: "Connected",
};

export const CHANNELS = ["linkedin", "email"] as const;
export const CHANNEL_LABEL: Record<Channel, string> = { linkedin: "LinkedIn", email: "Email" };

export function isLinkedinStatus(value: unknown): value is LinkedinStatus {
  return typeof value === "string" && (LINKEDIN_STATUSES as readonly string[]).includes(value);
}

export function isChannel(value: unknown): value is Channel {
  return value === "linkedin" || value === "email";
}

export type StepKind = "loom" | "message" | "call";

/**
 * The outreach sequence. Each entry is the Follow-up step a person is in once
 * that step is done, and the business day it falls on (Loom = day 0).
 * The two Primary methods run the same steps on the same days; only the
 * labels and the channel of the messages differ.
 * The next step is due the gap in business days after the date the
 * person's Follow-up step was last changed, so a late step pushes the rest back.
 */
export const SEQUENCE = [
  { key: "loom_sent", day: 0, kind: "loom", label: { linkedin: "Loom sent", email: "Loom sent" }, short: { linkedin: "Loom", email: "Loom" } },
  { key: "follow_up_1", day: 1, kind: "message", label: { linkedin: "Follow-up sent", email: "Follow-up sent" }, short: { linkedin: "Follow-up", email: "Follow-up" } },
  { key: "call_1", day: 2, kind: "call", label: { linkedin: "Call 1", email: "Call 1" }, short: { linkedin: "Call 1", email: "Call 1" } },
  { key: "follow_up_2", day: 3, kind: "message", label: { linkedin: "Email sent", email: "Follow-up 2 sent" }, short: { linkedin: "Email", email: "Follow-up 2" } },
  { key: "call_2", day: 5, kind: "call", label: { linkedin: "Call 2", email: "Call 2" }, short: { linkedin: "Call 2", email: "Call 2" } },
  { key: "follow_up_3", day: 6, kind: "message", label: { linkedin: "Email follow-up", email: "Follow-up 3 sent" }, short: { linkedin: "Email follow-up", email: "Follow-up 3" } },
  { key: "call_3", day: 8, kind: "call", label: { linkedin: "Call 3", email: "Call 3" }, short: { linkedin: "Call 3", email: "Call 3" } },
] as const satisfies readonly { key: string; day: number; kind: StepKind; label: Record<Channel, string>; short: Record<Channel, string> }[];

export type SequenceKey = (typeof SEQUENCE)[number]["key"];

/** Set by hand to end the sequence with no reply. Nothing is due after it. */
export const DEAD_LEAD = "dead_lead";
export type StepKey = SequenceKey | typeof DEAD_LEAD;
export const STEP_KEYS: StepKey[] = [...SEQUENCE.map((step) => step.key), DEAD_LEAD];

const CALL_NUMBER: Partial<Record<SequenceKey, number>> = { call_1: 1, call_2: 2, call_3: 3 };
export const TOTAL_CALLS = 3;

/** Outcomes that mean they answered, so the sequence stops. "No reply" keeps it going. */
export const ENDING_OUTCOMES = ["positive_reply", "negative_reply", "booked", "closed"] as const;

export function isSequenceKey(value: unknown): value is SequenceKey {
  return typeof value === "string" && SEQUENCE.some((step) => step.key === value);
}

export function isStepKey(value: unknown): value is StepKey {
  return value === DEAD_LEAD || isSequenceKey(value);
}

export function sequenceIndex(key: string | null | undefined) {
  return key ? SEQUENCE.findIndex((step) => step.key === key) : -1;
}

export function stepKind(key: SequenceKey): StepKind {
  return SEQUENCE[sequenceIndex(key)].kind;
}

export type CadencePerson = {
  step: string | null;
  stepChangedAt: Date | string | null;
  outcome?: string | null;
  primaryChannel: string | null;
  linkedinStatus: string | null;
};

/** Primary method, or the best guess when it hasn't been picked: LinkedIn if connected, else email. */
export function primaryOf(person: Pick<CadencePerson, "primaryChannel" | "linkedinStatus">): Channel {
  if (isChannel(person.primaryChannel)) return person.primaryChannel;
  return person.linkedinStatus === "connected" ? "linkedin" : "email";
}

/** What the Follow-up step is called for this person's Primary method. */
export function stepLabel(key: string | null | undefined, channel: Channel) {
  if (!key) return "";
  if (key === DEAD_LEAD) return "Dead lead";
  const step = SEQUENCE[sequenceIndex(key)];
  return step ? step.label[channel] : "";
}

/** Where a step's message goes: the first follow-up uses Primary; on LinkedIn the later two are emails. */
export function stepChannel(key: SequenceKey, primary: Channel): CadenceChannel {
  const index = sequenceIndex(key);
  const kind = SEQUENCE[index].kind;
  if (kind === "call") return "phone";
  if (primary === "email") return "email";
  return index <= 1 ? "linkedin" : "email";
}

export type DueAction = {
  /** Follow-up step the person moves to when this step is done. */
  step: SequenceKey;
  kind: StepKind;
  /** Short name of the step, e.g. "Call 2" or "Follow-up 2". */
  label: string;
  callNumber: number | null;
  channel: CadenceChannel;
  primary: Channel;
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

/** The person's next sequence step, whether or not it is due yet. Null when they are not in the sequence. */
export function nextAction(person: CadencePerson, today: string, timeZone = "UTC"): DueAction | null {
  if (person.outcome && (ENDING_OUTCOMES as readonly string[]).includes(person.outcome)) return null;
  const index = sequenceIndex(person.step);
  if (index < 0 || index >= SEQUENCE.length - 1 || !person.stepChangedAt) return null;
  const from = calendarDay(person.stepChangedAt, timeZone);
  if (!from) return null;
  const current = SEQUENCE[index];
  const next = SEQUENCE[index + 1];
  const dueDate = addBusinessDays(from, next.day - current.day);
  const primary = primaryOf(person);
  return {
    step: next.key,
    kind: next.kind,
    label: next.short[primary],
    callNumber: CALL_NUMBER[next.key] ?? null,
    channel: stepChannel(next.key, primary),
    primary,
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

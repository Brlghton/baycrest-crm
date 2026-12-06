import { addDays } from "./dates";

export type Channel = "linkedin" | "email";

// ---- The four Outreach columns (2026-11-27) ----
// 1. LinkedIn status: the connection only. Never starts follow-ups.
// 2. Primary: LinkedIn or Email, the channel the Loom and follow-ups go on.
// 3. Follow-up: the step in the sequence. Labels depend on the pathway.
// 4. Outcome: lives in outcomes.ts.

export const LINKEDIN_STATUSES = ["not_connected", "invite_sent", "connected"] as const;
export type LinkedinStatus = (typeof LINKEDIN_STATUSES)[number];
export const LINKEDIN_STATUS_LABEL: Record<LinkedinStatus, string> = {
  not_connected: "Not connected",
  invite_sent: "Connection request sent",
  connected: "Connected",
};

/** The two Outreach lists. Email list people get the Loom by email; LinkedIn list people get a connection request first. */
export const LIST_TAGS = ["Email list", "LinkedIn list"] as const;
export type ListTag = (typeof LIST_TAGS)[number];
export function isListTag(value: unknown): value is ListTag {
  return typeof value === "string" && (LIST_TAGS as readonly string[]).includes(value);
}
/** Accepts "email", "Email list", "linkedin list" and similar from an imported sheet. */
export function listTagFromImport(value: string | null | undefined): ListTag | null {
  const text = value?.trim().toLowerCase() ?? "";
  if (!text) return null;
  if (text.startsWith("email")) return "Email list";
  if (text.startsWith("linkedin")) return "LinkedIn list";
  return null;
}

export const CHANNELS = ["linkedin", "email"] as const;
export const CHANNEL_LABEL: Record<Channel, string> = { linkedin: "LinkedIn", email: "Email" };

export function isLinkedinStatus(value: unknown): value is LinkedinStatus {
  return typeof value === "string" && (LINKEDIN_STATUSES as readonly string[]).includes(value);
}

export function isChannel(value: unknown): value is Channel {
  return value === "linkedin" || value === "email";
}

export type StepKind = "loom" | "message" | "close";

/**
 * Follow-up step keys, in order. A person's Follow-up is the last step they have
 * done. There are no call steps. Which of these a person runs, and on which channel
 * and day, depends on their pathway (see PLANS).
 */
export const SEQUENCE_KEYS = ["loom_sent", "follow_up_1", "follow_up_2", "follow_up_3", "follow_up_4", "follow_up_5"] as const;
export type SequenceKey = (typeof SEQUENCE_KEYS)[number];

/** Set by hand, or with Done on day 15, to end the sequence with no reply. Nothing is due after it. */
export const DEAD_LEAD = "dead_lead";
export type StepKey = SequenceKey | typeof DEAD_LEAD;
export const STEP_KEYS: StepKey[] = [...SEQUENCE_KEYS, DEAD_LEAD];

/** Kept so older rows that still hold a call step read as the follow-up they were on. */
const LEGACY_STEP: Record<string, SequenceKey> = {
  call_1: "follow_up_1",
  call_2: "follow_up_2",
  call_3: "follow_up_3",
};

/** Outcomes that mean they answered (any reply, Neutral too), so the sequence stops. "No reply" keeps it going. */
export const ENDING_OUTCOMES = ["replied", "positive_reply", "neutral_reply", "negative_reply", "booked", "closed"] as const;

export function isSequenceKey(value: unknown): value is SequenceKey {
  return typeof value === "string" && (SEQUENCE_KEYS as readonly string[]).includes(value);
}

export function isStepKey(value: unknown): value is StepKey {
  return value === DEAD_LEAD || isSequenceKey(value);
}

/** Position in the sequence; -1 when the key is not a sequence step (blank, Dead lead, unknown). */
export function sequenceIndex(key: string | null | undefined) {
  const normal = key ? (LEGACY_STEP[key] ?? key) : null;
  return normal ? (SEQUENCE_KEYS as readonly string[]).indexOf(normal) : -1;
}

function normalizeStep(key: string | null | undefined): StepKey | null {
  if (!key) return null;
  const normal = LEGACY_STEP[key] ?? key;
  return isStepKey(normal) ? normal : null;
}

// ---- Pathways ----

/**
 * email: only an email address. One email thread.
 * linkedin_email: LinkedIn is primary and they have an email.
 * linkedin_only: LinkedIn is primary (or the only contact) and there is no email. Every step is on LinkedIn.
 */
export type Pathway = "email" | "linkedin_email" | "linkedin_only";
export const PATHWAYS: Pathway[] = ["email", "linkedin_email", "linkedin_only"];

export type PlanStep = {
  key: StepKey;
  /** Business day after the Loom was sent. */
  day: number;
  kind: StepKind;
  /** Where the message goes. */
  channel: Channel;
  /** Follow-up column label once the step is done. */
  label: string;
  /** Short name of the step, shown as "Next". */
  short: string;
  /** What to do, on Today. */
  action: string;
};

function dead(): PlanStep {
  return {
    key: DEAD_LEAD,
    day: 15,
    kind: "close",
    channel: "email",
    label: "Dead lead",
    short: "Double check",
    action: "Double check, then mark dead lead (no reply)",
  };
}

const EMAIL_PLAN: PlanStep[] = [
  { key: "loom_sent", day: 0, kind: "loom", channel: "email", label: "Loom sent (Email)", short: "Loom", action: "Email Loom" },
  { key: "follow_up_1", day: 2, kind: "message", channel: "email", label: "Email follow-up 1", short: "Email follow-up 1", action: "Email, touchpoint 1" },
  { key: "follow_up_2", day: 5, kind: "message", channel: "email", label: "Email follow-up 2", short: "Email follow-up 2", action: "Email, touchpoint 2" },
  { key: "follow_up_3", day: 9, kind: "message", channel: "email", label: "Email follow-up 3", short: "Email follow-up 3", action: "Email, touchpoint 3" },
  { key: "follow_up_4", day: 12, kind: "message", channel: "email", label: "Email follow-up 4", short: "Email follow-up 4", action: "Email, touchpoint 4" },
  dead(),
];

const LINKEDIN_PLAN: PlanStep[] = [
  { key: "loom_sent", day: 0, kind: "loom", channel: "linkedin", label: "Loom sent (LinkedIn)", short: "Loom", action: "Send the Loom on LinkedIn" },
  { key: "follow_up_1", day: 2, kind: "message", channel: "linkedin", label: "LinkedIn follow-up 1", short: "LinkedIn follow-up 1", action: "LinkedIn message, touchpoint 1" },
  { key: "follow_up_2", day: 4, kind: "message", channel: "email", label: "Email Loom sent", short: "Email Loom", action: "Email Loom, touchpoint 1" },
  { key: "follow_up_3", day: 7, kind: "message", channel: "linkedin", label: "LinkedIn follow-up 2", short: "LinkedIn follow-up 2", action: "LinkedIn message, touchpoint 2" },
  { key: "follow_up_4", day: 10, kind: "message", channel: "email", label: "Email follow-up 1", short: "Email follow-up 1", action: "Email, touchpoint 2" },
  { key: "follow_up_5", day: 13, kind: "message", channel: "email", label: "Email follow-up 2", short: "Email follow-up 2", action: "Email, touchpoint 3" },
  dead(),
];

const LINKEDIN_ONLY_PLAN: PlanStep[] = [
  { key: "loom_sent", day: 0, kind: "loom", channel: "linkedin", label: "Loom sent (LinkedIn)", short: "Loom", action: "Send the Loom on LinkedIn" },
  ...[
    ["follow_up_1", 2],
    ["follow_up_2", 4],
    ["follow_up_3", 7],
    ["follow_up_4", 10],
    ["follow_up_5", 13],
  ].map(([key, day], i): PlanStep => ({
    key: key as SequenceKey,
    day: day as number,
    kind: "message",
    channel: "linkedin",
    label: `LinkedIn follow-up ${i + 1}`,
    short: `LinkedIn follow-up ${i + 1}`,
    action: `LinkedIn message, touchpoint ${i + 1}`,
  })),
  dead(),
];

export const PLANS: Record<Pathway, PlanStep[]> = {
  email: EMAIL_PLAN,
  linkedin_email: LINKEDIN_PLAN,
  linkedin_only: LINKEDIN_ONLY_PLAN,
};

export const PATHWAY_LABEL: Record<Pathway, string> = {
  email: "Email only",
  linkedin_email: "LinkedIn primary",
  linkedin_only: "LinkedIn only",
};

export type CadencePerson = {
  step: string | null;
  stepChangedAt: Date | string | null;
  outcome?: string | null;
  primaryChannel: string | null;
  linkedinStatus: string | null;
  /** Business days are counted from this date. Falls back to stepChangedAt when blank. */
  loomSentAt?: Date | string | null;
  /** When these two are left out, the person is assumed to have both. */
  email?: string | null;
  linkedinUrl?: string | null;
};

/** Primary method, or the best guess when it hasn't been picked: LinkedIn if connected, else email. */
export function primaryOf(person: Pick<CadencePerson, "primaryChannel" | "linkedinStatus">): Channel {
  if (isChannel(person.primaryChannel)) return person.primaryChannel;
  return person.linkedinStatus === "connected" ? "linkedin" : "email";
}

function present(value: string | null | undefined) {
  return typeof value === "string" && value.trim() !== "";
}

/** Which pathway someone runs, from Primary and whether they have an email and a LinkedIn. */
export function pathwayOf(
  person: Pick<CadencePerson, "primaryChannel" | "linkedinStatus" | "email" | "linkedinUrl">,
): Pathway {
  const hasEmail = person.email === undefined ? true : present(person.email);
  const hasLinkedin = person.linkedinUrl === undefined ? true : present(person.linkedinUrl);
  if (primaryOf(person) === "linkedin") return hasEmail ? "linkedin_email" : "linkedin_only";
  return !hasEmail && hasLinkedin ? "linkedin_only" : "email";
}

/** Steps a pathway runs, Dead lead included. */
export function stepKeysFor(pathway: Pathway): StepKey[] {
  return PLANS[pathway].map((step) => step.key);
}

/** What the Follow-up step is called on this pathway. */
export function stepLabel(key: string | null | undefined, pathway: Pathway) {
  const normal = normalizeStep(key);
  if (!normal) return "";
  if (normal === DEAD_LEAD) return "Dead lead";
  const step = PLANS[pathway].find((s) => s.key === normal);
  return step ? step.label : `Follow-up ${sequenceIndex(normal)}`;
}

/** Every distinct label a step has across the pathways that run it. */
export function stepLabelsAcross(key: StepKey) {
  return [...new Set(PATHWAYS.filter((p) => stepKeysFor(p).includes(key)).map((p) => stepLabel(key, p)))];
}

/** Where a step's message goes on this person's pathway. */
export function stepChannel(key: string | null | undefined, person: Parameters<typeof pathwayOf>[0]): Channel {
  const normal = normalizeStep(key);
  const step = PLANS[pathwayOf(person)].find((s) => s.key === normal);
  return step ? step.channel : "email";
}

export type DueAction = {
  /** Follow-up step the person moves to when this step is done. */
  step: StepKey;
  kind: StepKind;
  /** Short name of the step, e.g. "Email" or "Follow-up 2". */
  label: string;
  /** Plain-English instruction for Today. */
  action: string;
  channel: Channel;
  pathway: Pathway;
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

/**
 * The person's next sequence step, whether or not it is due yet. Null when they are not in the sequence.
 * Days are counted from the day the Loom was sent. A step is never due the same
 * business day as the one before it, so someone who is behind sees one step at a time.
 */
export function nextAction(person: CadencePerson, today: string, timeZone = "UTC"): DueAction | null {
  if (person.outcome && (ENDING_OUTCOMES as readonly string[]).includes(person.outcome)) return null;
  const key = normalizeStep(person.step);
  if (!key || key === DEAD_LEAD || !person.stepChangedAt) return null;
  const done = sequenceIndex(key);
  const pathway = pathwayOf(person);
  const next = PLANS[pathway].find((step) => (step.key === DEAD_LEAD ? true : sequenceIndex(step.key) > done));
  if (!next) return null;
  const changed = calendarDay(person.stepChangedAt, timeZone);
  const loom = person.loomSentAt ? calendarDay(person.loomSentAt, timeZone) : null;
  const anchor = loom ?? changed;
  if (!anchor || !changed) return null;
  const planned = addBusinessDays(anchor, next.day);
  const earliest = addBusinessDays(changed, 1);
  const dueDate = planned > earliest ? planned : earliest;
  return {
    step: next.key,
    kind: next.kind,
    label: next.short,
    action: next.action,
    channel: next.channel,
    pathway,
    primary: primaryOf(person),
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

/** Interview people get no Loom: their step and action names say "ask" instead. */
export function labelForType(text: string, type?: string | null) {
  if (type !== "interview") return text;
  return text
    .replace(/^Loom sent/, "Ask sent")
    .replace(/\bthe Loom\b/, "the interview ask")
    .replace(/\bEmail Loom sent\b/, "Email ask sent")
    .replace(/\bEmail Loom\b/, "Email interview ask");
}

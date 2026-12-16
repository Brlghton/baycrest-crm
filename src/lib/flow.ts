import { addDays, formatWhen, todayISO } from "./dates";
import { safeWebUrl } from "./links";
import { hasReplied } from "./outcomes";
import { isEmailQueue } from "./queues";
import { isRejected } from "./verify-flags";
import {
  FLOW_EMAIL_BODY,
  FLOW_EMAIL_SUBJECT,
  FLOW_LI_DM,
  FLOW_LI_FOLLOW_UP,
  FLOW_LI_NOTE,
  fill,
  firstNameOf,
} from "./outreach-templates";

/** LinkedIn connection requests Brighton aims to send each weekday. */
export const LI_DAILY_GOAL = 20;
/** Five weekdays at the daily goal. */
export const LI_WEEK_GOAL = LI_DAILY_GOAL * 5;
export const EMAIL_DAILY_GOAL = 20;
export const NOTE_LIMIT = 200;
/** Days after the first LinkedIn message before the one follow up is due. */
export const LI_FOLLOW_UP_DAYS = 2;
export const GMAIL_FROM = "brighton@baycrestgrowth.com";
export const FLOW_TEMPLATE_KEY = "flow_templates_v4";

export const LI_FLOWS = ["connect_sent", "accepted", "interview_asked", "replied", "booked", "not_interested", "skipped"] as const;
export type LiFlow = (typeof LI_FLOWS)[number];

export const EMAIL_FLOWS = ["pending", "sent", "replied", "booked", "not_interested", "skipped"] as const;
export type EmailFlow = (typeof EMAIL_FLOWS)[number];

export const LI_ACTIONS = ["connect_note", "connect_plain", "accepted", "interview_asked", "replied", "booked", "not_interested", "skipped"] as const;
export type LiAction = (typeof LI_ACTIONS)[number];

export const EMAIL_ACTIONS = ["sent", "replied", "booked", "not_interested", "skipped"] as const;
export type EmailAction = (typeof EMAIL_ACTIONS)[number];

export const LI_FILTERS = ["today", "queue", "follow", "done", "all"] as const;
export type LiFilter = (typeof LI_FILTERS)[number];

export const EMAIL_FILTERS = ["today", "queue", "needs_email", "sent", "replied", "booked", "passed", "all"] as const;
export type EmailFilter = (typeof EMAIL_FILTERS)[number];

export type FlowTemplates = {
  liNote: string;
  liDm: string;
  liFollowUp: string;
  emailSubject: string;
  emailBody: string;
};

export const DEFAULT_FLOW_TEMPLATES: FlowTemplates = {
  liNote: FLOW_LI_NOTE,
  liDm: FLOW_LI_DM,
  liFollowUp: FLOW_LI_FOLLOW_UP,
  emailSubject: FLOW_EMAIL_SUBJECT,
  emailBody: FLOW_EMAIL_BODY,
};

/** Earlier default wording. A saved copy of one of these (an old open tab can save it back) shows the current default. */
const RETIRED_TEMPLATES = new Set<string>([
  "how {firm} handles intake",
  "Hi {firstName}, thanks for connecting. I am interviewing PI firm owners about how they get cases, handle intake and use AI.\n\nIt is a 15 minute call, and I will send you a short summary of what other owners told me. Would you be open to it?",
  "15 minutes on how {firm} gets cases",
  "Hi {firstName},\n\nI run Baycrest Systems. I am interviewing personal injury firm owners about how they get cases, how they handle intake and follow up, and where AI is useful or not.\n\nIt is a 15 minute call about how {firm} does it. In return I will send you a short summary of what other owners told me. If you are happy to be featured, I can post a short clip with your name and firm on LinkedIn, Instagram and Facebook. You approve it first, and keeping it private is completely fine too.\n\nWould you be open to it? Just reply with a time that works.\n\nBrighton\nBaycrest Systems",
]);

const TEMPLATE_LIMIT: Record<keyof FlowTemplates, number> = {
  liNote: NOTE_LIMIT,
  liDm: 1000,
  liFollowUp: 1000,
  emailSubject: 200,
  emailBody: 4000,
};

export function isLiAction(value: unknown): value is LiAction {
  return typeof value === "string" && (LI_ACTIONS as readonly string[]).includes(value);
}

export function isEmailAction(value: unknown): value is EmailAction {
  return typeof value === "string" && (EMAIL_ACTIONS as readonly string[]).includes(value);
}

export function sanitizeTemplates(value: unknown): FlowTemplates {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const next = { ...DEFAULT_FLOW_TEMPLATES };
  for (const key of Object.keys(DEFAULT_FLOW_TEMPLATES) as (keyof FlowTemplates)[]) {
    const item = raw[key];
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || RETIRED_TEMPLATES.has(trimmed.replace(/\r\n/g, "\n"))) continue;
    next[key] = trimmed.slice(0, TEMPLATE_LIMIT[key]);
  }
  return next;
}

export function mergeFields(person: { name: string; firm: string | null | undefined }) {
  return {
    firstName: firstNameOf(person.name) || "there",
    firm: person.firm?.trim() || "your firm",
  };
}

export function mergeTemplate(template: string, person: { name: string; firm: string | null | undefined }) {
  return fill(template, mergeFields(person));
}

export function gmailComposeHref(to: string, subject: string, body: string) {
  const params = new URLSearchParams({
    view: "cm",
    fs: "1",
    authuser: GMAIL_FROM,
    to: to.trim(),
    su: subject,
    body,
  });
  return `https://mail.google.com/mail/?${params.toString()}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function weekdayIndex(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay();
}

export function weekdayLabel(iso: string) {
  return WEEKDAYS[weekdayIndex(iso)] ?? "";
}

/** Monday of the calendar week that contains `iso` (Sunday belongs to the week that just ended Friday). */
export function weekMonday(iso: string) {
  const day = weekdayIndex(iso);
  const delta = day === 0 ? -6 : 1 - day;
  return addDays(iso, delta);
}

export function isoInZone(value: Date | string | null | undefined, timeZone: string) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return todayISO(date, timeZone);
}

type FollowUpPerson = {
  liFlow: string | null;
  liInterviewAskedAt: Date | string | null;
  liFollowedUpAt: Date | string | null;
};

/** Messaged two or more days ago, no reply yet, not followed up yet. Longest wait first. */
export function liFollowUpsDue<T extends FollowUpPerson>(people: T[], today: string, zone: string) {
  const cutoff = addDays(today, -LI_FOLLOW_UP_DAYS);
  const asked = (p: T) => new Date(p.liInterviewAskedAt ?? 0).getTime();
  return people
    .filter((p) => {
      const on = isoInZone(p.liInterviewAskedAt, zone);
      return p.liFlow === "interview_asked" && !p.liFollowedUpAt && on !== null && on <= cutoff;
    })
    .sort((a, b) => asked(a) - asked(b));
}

export type DayCount = { iso: string; label: string; count: number };

export function countByDay(values: (Date | string | null | undefined)[], today: string, zone: string) {
  const monday = weekMonday(today);
  const sunday = addDays(monday, 6);
  const isos = values.map((value) => isoInZone(value, zone)).filter((iso): iso is string => Boolean(iso));
  const days: DayCount[] = [];
  for (let i = 0; i < 5; i++) {
    const iso = addDays(monday, i);
    days.push({ iso, label: weekdayLabel(iso), count: isos.filter((item) => item === iso).length });
  }
  return {
    days,
    todayCount: isos.filter((iso) => iso === today).length,
    weekCount: isos.filter((iso) => iso >= monday && iso <= sunday).length,
  };
}

export type FlowStamp = {
  liConnectSentAt?: Date | string | null;
  liAcceptedAt?: Date | string | null;
  liInterviewAskedAt?: Date | string | null;
  liRepliedAt?: Date | string | null;
  liBookedAt?: Date | string | null;
  emailSentAt?: Date | string | null;
  emailRepliedAt?: Date | string | null;
  emailBookedAt?: Date | string | null;
};

export type DealCounts = { signed: number; inProgress: number; drafts: number };

export function flowSnapshot(people: FlowStamp[], today: string, zone: string, deals: DealCounts) {
  let accepted = 0;
  let asks = 0;
  let emailSent = 0;
  let replies = 0;
  let booked = 0;
  for (const person of people) {
    if (person.liAcceptedAt) accepted += 1;
    if (person.liInterviewAskedAt) asks += 1;
    if (person.emailSentAt) emailSent += 1;
    if (person.liRepliedAt || person.emailRepliedAt) replies += 1;
    if (person.liBookedAt || person.emailBookedAt) booked += 1;
  }
  return {
    connects: countByDay(
      people.map((person) => person.liConnectSentAt),
      today,
      zone,
    ),
    emails: countByDay(
      people.map((person) => person.emailSentAt),
      today,
      zone,
    ),
    accepted,
    asks,
    emailSent,
    replies,
    booked,
    deals,
  };
}

export function looksLikeOwner(role: string | null | undefined) {
  return /owner|founder|partner|principal|president|\bceo\b|managing/i.test(role ?? "");
}

type Sortable = {
  name: string;
  role: string | null;
  linkedinUrl: string | null;
  email: string | null;
};

export function compareOutreachRows(a: Sortable, b: Sortable, channel: "linkedin" | "email") {
  const blank = (name: string) => (name.trim() ? 1 : 0);
  const ready = (person: Sortable) => {
    const value = channel === "linkedin" ? person.linkedinUrl : person.email;
    return value?.trim() ? 0 : 1;
  };
  const owner = (role: string | null) => (looksLikeOwner(role) ? 0 : 1);
  return (
    blank(a.name) - blank(b.name) ||
    ready(a) - ready(b) ||
    owner(a.role) - owner(b.role) ||
    a.name.localeCompare(b.name, "en", { sensitivity: "base" })
  );
}

export function matchesQuery(
  person: { name: string; firm: string | null; email: string | null; linkedinUrl: string | null },
  query: string,
) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [person.name, person.firm, person.email, person.linkedinUrl].some((value) => (value ?? "").toLowerCase().includes(needle));
}

export function matchesLiFilter(flow: string | null | undefined, filter: LiFilter) {
  if (filter === "all") return true;
  if (filter === "today") return false;
  if (filter === "queue") return !flow;
  if (filter === "follow") return flow === "connect_sent" || flow === "accepted" || flow === "interview_asked" || flow === "replied";
  return flow === "booked" || flow === "skipped";
}

export function matchesEmailFilter(
  person: { email: string | null; emailFlow: string | null | undefined },
  filter: EmailFilter,
) {
  const hasEmail = Boolean(person.email?.trim());
  const flow = person.emailFlow || null;
  if (filter === "all") return true;
  if (filter === "needs_email") return !hasEmail;
  if (filter === "queue") return hasEmail && (flow === null || flow === "pending");
  if (filter === "sent") return flow === "sent";
  if (filter === "replied") return flow === "replied";
  if (filter === "booked") return flow === "booked";
  if (filter === "today") return false;
  return flow === "not_interested" || flow === "skipped";
}

type LiStampPerson = {
  liFlow: string | null;
  liConnectNote: boolean | null;
  liConnectSentAt: Date | string | null;
  liAcceptedAt: Date | string | null;
  liInterviewAskedAt: Date | string | null;
  liRepliedAt: Date | string | null;
  liBookedAt: Date | string | null;
  liSkippedAt: Date | string | null;
};

export function linkedinStamp(person: LiStampPerson, zone: string) {
  if (person.liFlow === "skipped" && person.liSkippedAt) return `Skipped ${formatWhen(person.liSkippedAt, zone)}`;
  if (person.liFlow === "booked" && person.liBookedAt) return `Booked ${formatWhen(person.liBookedAt, zone)}`;
  if (person.liFlow === "replied" && person.liRepliedAt) return `Replied ${formatWhen(person.liRepliedAt, zone)}`;
  if (person.liFlow === "interview_asked" && person.liInterviewAskedAt) return `Asked ${formatWhen(person.liInterviewAskedAt, zone)}`;
  if (person.liFlow === "accepted" && person.liAcceptedAt) return `Accepted ${formatWhen(person.liAcceptedAt, zone)}`;
  if (person.liFlow === "connect_sent" && person.liConnectSentAt) {
    const how = person.liConnectNote === false ? "no note" : "with note";
    return `Sent ${formatWhen(person.liConnectSentAt, zone)} ${how}`;
  }
  return "";
}

type EmailStampPerson = {
  emailFlow: string | null;
  emailSentAt: Date | string | null;
  emailRepliedAt: Date | string | null;
  emailBookedAt: Date | string | null;
  emailPassedAt: Date | string | null;
};

export function emailStamp(person: EmailStampPerson, zone: string) {
  if (person.emailFlow === "skipped" && person.emailPassedAt) return `Skipped ${formatWhen(person.emailPassedAt, zone)}`;
  if (person.emailFlow === "not_interested" && person.emailPassedAt) return `Not interested ${formatWhen(person.emailPassedAt, zone)}`;
  if (person.emailFlow === "booked" && person.emailBookedAt) return `Booked ${formatWhen(person.emailBookedAt, zone)}`;
  if (person.emailFlow === "replied" && person.emailRepliedAt) return `Replied ${formatWhen(person.emailRepliedAt, zone)}`;
  if (person.emailFlow === "sent" && person.emailSentAt) return `Sent ${formatWhen(person.emailSentAt, zone)}`;
  return "";
}

export function liPressed(flow: string | null, note: boolean | null, action: LiAction) {
  if (action === "connect_note") return flow === "connect_sent" && note === true;
  if (action === "connect_plain") return flow === "connect_sent" && note === false;
  if (action === "accepted") return flow === "accepted";
  if (action === "interview_asked") return flow === "interview_asked";
  if (action === "replied") return flow === "replied";
  if (action === "booked") return flow === "booked";
  return flow === "skipped";
}

export function emailPressed(flow: string | null, action: EmailAction) {
  if (action === "not_interested") return flow === "not_interested";
  return flow === action;
}

export function isWeekend(iso: string) {
  const day = weekdayIndex(iso);
  return day === 0 || day === 6;
}

type BatchPerson = Sortable & {
  listTag: string | null;
  notes: string | null;
  linkedinStatus: string | null;
  step: string | null;
  outcome: string | null;
  loomSentAt: Date | string | null;
  loomDraftAt: Date | string | null;
  liFlow: string | null;
  liConnectSentAt: Date | string | null;
  emailFlow: string | null;
  emailSentAt: Date | string | null;
};

/** Never contacted on either channel, so nobody gets both a connect request and an email. */
function untouched(p: BatchPerson) {
  return !p.liFlow && (!p.emailFlow || p.emailFlow === "pending") && !p.step && !p.loomSentAt && !p.loomDraftAt && !hasReplied(p.outcome) && !isRejected(p);
}

/**
 * Today's list for one channel: everyone already sent today, then the next people in line up to the daily goal.
 * Weekends add nobody new.
 */
export function todayBatch<T extends BatchPerson>(people: T[], channel: "linkedin" | "email", today: string, zone: string) {
  const goal = channel === "linkedin" ? LI_DAILY_GOAL : EMAIL_DAILY_GOAL;
  const sentAt = (p: T) => (channel === "linkedin" ? p.liConnectSentAt : p.emailSentAt);
  const sent = people.filter((p) => isoInZone(sentAt(p), zone) === today);
  const listName = channel === "linkedin" ? "LinkedIn list" : "Email list";
  const waiting = isWeekend(today)
    ? []
    : people
        .filter((p) => {
          if (!untouched(p)) return false;
          if (channel === "email") return isEmailQueue(p);
          return !!safeWebUrl(p.linkedinUrl) && (!p.linkedinStatus || p.linkedinStatus === "not_connected");
        })
        .sort((a, b) => Number(b.listTag === listName) - Number(a.listTag === listName) || compareOutreachRows(a, b, channel))
        .slice(0, Math.max(0, goal - sent.length));
  return [...waiting, ...sent];
}

type MetricPerson = {
  liFlow: string | null;
  liConnectSentAt: Date | string | null;
  liInterviewAskedAt: Date | string | null;
  liRepliedAt: Date | string | null;
  liBookedAt: Date | string | null;
  emailFlow: string | null;
  emailSentAt: Date | string | null;
  emailRepliedAt: Date | string | null;
  emailBookedAt: Date | string | null;
};

export type MetricKey = "sent" | "messaged" | "replies" | "positive" | "booked";

export const METRICS = {
  linkedin: [
    { key: "sent", label: "Invites sent" },
    { key: "messaged", label: "Messages sent" },
    { key: "replies", label: "Total replies" },
    { key: "positive", label: "Positive replies" },
    { key: "booked", label: "Calls booked" },
  ],
  email: [
    { key: "sent", label: "Sent" },
    { key: "replies", label: "Total replies" },
    { key: "positive", label: "Positive replies" },
    { key: "booked", label: "Calls booked" },
  ],
} as const satisfies Record<"linkedin" | "email", readonly { key: MetricKey; label: string }[]>;

/**
 * Whether a person counts toward a metric, and when it happened. Total replies is every answer.
 * Positive means replied or booked, so changing a reply to Not interested takes it out of Positive only.
 */
export function metricEvent(p: MetricPerson, channel: "linkedin" | "email", key: MetricKey) {
  const li = channel === "linkedin";
  const flow = li ? p.liFlow : p.emailFlow;
  const repliedAt = li ? p.liRepliedAt : p.emailRepliedAt;
  const bookedAt = li ? p.liBookedAt : p.emailBookedAt;
  if (key === "sent") {
    const at = li ? p.liConnectSentAt : p.emailSentAt;
    return { counts: Boolean(at), at };
  }
  if (key === "messaged") {
    const counts = Boolean(p.liInterviewAskedAt || p.liRepliedAt) || ["interview_asked", "replied", "booked"].includes(p.liFlow ?? "");
    return { counts, at: p.liInterviewAskedAt ?? p.liRepliedAt ?? p.liBookedAt };
  }
  if (key === "replies") return { counts: flow === "replied" || flow === "booked" || flow === "not_interested", at: repliedAt ?? bookedAt };
  if (key === "positive") return { counts: flow === "replied" || flow === "booked", at: repliedAt ?? bookedAt };
  return { counts: flow === "booked", at: bookedAt };
}

export function inMetric(p: MetricPerson, channel: "linkedin" | "email", key: MetricKey, scope: "week" | "total", today: string, zone: string) {
  const { counts, at } = metricEvent(p, channel, key);
  if (!counts || scope === "total") return counts;
  const day = isoInZone(at, zone);
  const monday = weekMonday(today);
  return !!day && day >= monday && day <= addDays(monday, 6);
}

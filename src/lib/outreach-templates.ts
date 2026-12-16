/**
 * Every outreach template in one place. PLACEHOLDER COPY: Brighton rewrites it here.
 * Placeholders: {firstName} {firm} {loomUrl} {callTime} {opener}
 * Copy rules: plain and concrete, no filler, no dashes. Offer (2026-12-09): $7,000 USD upfront for 10 qualified leads.
 */

export type OutreachType = "interview" | "pitch";

export const OUTREACH_TYPES = ["interview", "pitch"] as const;

export function isOutreachType(value: unknown): value is OutreachType {
  return value === "interview" || value === "pitch";
}

export const OUTREACH_TYPE_LABEL: Record<OutreachType, string> = { interview: "Interview", pitch: "Pitch" };

/* ---------- Pitch email (Loom) ---------- */

/** Opening line for people who run Meta ads. */
export const OPENER_META_ADS = "I saw that {firm} is running Meta ads, so I recorded a short video on how those ads can bring in more qualified leads.";

/** Opening line for everyone else. */
export const OPENER_OTHER = "I came across {firm} online and recorded a short video on how a few changes could bring in more qualified leads.";

export const SUBJECT = "Quick video for {firm}";

export const BODY = `Hi {firstName},

{opener}

Here is the video: {loomUrl}

Let me know if {callTime} works for a quick call.

Brighton
Baycrest Growth`;

/* ---------- Interview email (PLACEHOLDER) ---------- */

export const INTERVIEW_SUBJECT = "Quick question for {firm}";

export const INTERVIEW_BODY = `Hi {firstName},

I am talking with personal injury firm owners about how they bring in new cases. Would you be open to a 15 minute call this week to share how {firm} does it?

Brighton
Baycrest Growth`;

/* ---------- Email follow ups, days 2, 5, 9 and 12 (PLACEHOLDER) ---------- */

export const PITCH_FOLLOW_UPS = [
  `Hi {firstName},

Did you get a chance to watch the video I made for {firm}?

Brighton`,
  `Hi {firstName},

Happy to walk you through the idea on a short call. Does this week work?

Brighton`,
  `Hi {firstName},

Is getting more qualified leads a priority for {firm} this quarter?

Brighton`,
  `Hi {firstName},

I will leave it here. If more qualified leads become a priority for {firm}, just reply to this email.

Brighton`,
] as const;

export const INTERVIEW_FOLLOW_UPS = [
  `Hi {firstName},

Would 15 minutes this week work to hear how {firm} brings in new cases?

Brighton`,
  `Hi {firstName},

I am collecting notes from a handful of PI firm owners. Your view from {firm} would help a lot.

Brighton`,
  `Hi {firstName},

Is there a better person at {firm} to ask about how new cases come in?

Brighton`,
  `Hi {firstName},

I will leave it here. If you are ever open to a short chat, just reply to this email.

Brighton`,
] as const;

/* ---------- LinkedIn (PLACEHOLDER). Connection notes stay under 200 characters. ---------- */

export const LINKEDIN_PITCH_NOTE = "Hi {firstName}, I help PI firms get more qualified leads and have an idea for {firm}. Happy to connect.";

export const LINKEDIN_PITCH_MESSAGE = "Thanks for connecting, {firstName}. I recorded a short video with an idea for {firm}.";

export const LINKEDIN_INTERVIEW_NOTE = "Hi {firstName}, I am talking with PI firm owners about how they bring in new cases. Would love to hear how {firm} does it.";

export const LINKEDIN_INTERVIEW_MESSAGE = "Thanks for connecting, {firstName}. Would you be open to a 15 minute call this week about how {firm} brings in new cases?";

/* ---------- Current workflow: connection note, then an interview ask. No pitch. ---------- */

/** Optional LinkedIn connection note. Stay under 200 characters. No pitch. */
export const FLOW_LI_NOTE = "Hi {firstName}, I am interviewing PI firm owners about how they get cases and handle intake. Open to connecting?";

/** LinkedIn message after they accept. Interview ask only. */
export const FLOW_LI_DM = `Hi {firstName}, thanks for connecting. I am interviewing PI firm owners about how they get cases, handle intake and use AI.

It is a 15 minute call, and I will send you a short summary of what other owners told me. Would you be open to it?`;

export const FLOW_EMAIL_SUBJECT = "15 minutes on how {firm} gets cases";

export const FLOW_EMAIL_BODY = `Hi {firstName},

I run Baycrest Systems. I am interviewing personal injury firm owners about how they get cases, how they handle intake and follow up, and where AI is useful or not.

It is a 15 minute call about how {firm} does it. In return I will send you a short summary of what other owners told me. If you are happy to be featured, I can post a short clip with your name and firm on LinkedIn, Instagram and Facebook. You approve it first, and keeping it private is completely fine too.

Would you be open to it? Just reply with a time that works.

Brighton
Baycrest Systems`;

/** Every template string, for the copy rules test. */
export const ALL_TEMPLATES: readonly string[] = [
  OPENER_META_ADS,
  OPENER_OTHER,
  SUBJECT,
  BODY,
  INTERVIEW_SUBJECT,
  INTERVIEW_BODY,
  ...PITCH_FOLLOW_UPS,
  ...INTERVIEW_FOLLOW_UPS,
  LINKEDIN_PITCH_NOTE,
  LINKEDIN_PITCH_MESSAGE,
  LINKEDIN_INTERVIEW_NOTE,
  LINKEDIN_INTERVIEW_MESSAGE,
  FLOW_LI_NOTE,
  FLOW_LI_DM,
  FLOW_EMAIL_SUBJECT,
  FLOW_EMAIL_BODY,
];

/* ---------- Builders ---------- */

export function fill(text: string, values: Record<string, string>) {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? values[key] : whole));
}

export function firstNameOf(name: string | null | undefined) {
  return (name ?? "").trim().split(/\s+/)[0] ?? "";
}

function baseValues(firstName: string, firm: string) {
  return { firstName: firstName.trim() || "there", firm: firm.trim() || "your firm" };
}

export type LoomEmailInput = {
  firstName: string;
  firm: string;
  loomUrl: string;
  callTime: string;
  runsMetaAds: boolean;
};

export function buildLoomEmail(input: LoomEmailInput) {
  const values = { ...baseValues(input.firstName, input.firm), loomUrl: input.loomUrl.trim(), callTime: input.callTime.trim() };
  const opener = fill(input.runsMetaAds ? OPENER_META_ADS : OPENER_OTHER, values);
  return { subject: fill(SUBJECT, values), body: fill(BODY, { ...values, opener }) };
}

export function buildInterviewEmail(input: { firstName: string; firm: string }) {
  const values = baseValues(input.firstName, input.firm);
  return { subject: fill(INTERVIEW_SUBJECT, values), body: fill(INTERVIEW_BODY, values) };
}

/** Subject of the first email for the tag (used when a follow up has no thread to reply in). */
export function firstEmailSubject(type: OutreachType, input: { firstName: string; firm: string }) {
  return fill(type === "interview" ? INTERVIEW_SUBJECT : SUBJECT, baseValues(input.firstName, input.firm));
}

/** Follow up body for touchpoint 1 to 4 (days 2, 5, 9, 12). */
export function buildFollowUpBody(type: OutreachType, touchpoint: number, input: { firstName: string; firm: string }) {
  const list = type === "interview" ? INTERVIEW_FOLLOW_UPS : PITCH_FOLLOW_UPS;
  const text = list[Math.min(Math.max(touchpoint, 1), list.length) - 1];
  return fill(text, baseValues(input.firstName, input.firm));
}

/** Subject for a follow up: "Re: " plus the first email's subject. */
export function replySubject(subject: string) {
  const clean = subject.trim();
  return /^re:/i.test(clean) ? clean : `Re: ${clean}`;
}

/** LinkedIn copy for the tag: the connection note before they accept, the message after. */
export function buildLinkedinText(type: OutreachType, kind: "note" | "message", input: { firstName: string; firm: string; loomUrl?: string | null }) {
  const template =
    type === "interview"
      ? kind === "note"
        ? LINKEDIN_INTERVIEW_NOTE
        : LINKEDIN_INTERVIEW_MESSAGE
      : kind === "note"
        ? LINKEDIN_PITCH_NOTE
        : LINKEDIN_PITCH_MESSAGE;
  const text = fill(template, baseValues(input.firstName, input.firm));
  const loom = (input.loomUrl ?? "").trim();
  return type === "pitch" && kind === "message" && loom ? `${text}\n\n${loom}` : text;
}

import { clip } from "./text";

export type BookingPayload = {
  name: string | null;
  email: string | null;
  phone: string | null;
  firm: string | null;
  startRaw: string | null;
  eventName: string | null;
  inviteeUri: string | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function firstString(source: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = clip(source[key], 2000);
    if (value) return value;
  }
  return null;
}

/** Lowercased trimmed email, or null if empty. */
export function normalizeEmail(value: string | null | undefined): string | null {
  if (!value) return null;
  const email = value.trim().toLowerCase();
  return email || null;
}

/** Digit-only phone, with a leading 1 stripped from 11-digit NANP numbers. */
export function normalizePhoneDigits(value: string | null | undefined): string | null {
  if (!value) return null;
  let digits = value.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  return digits || null;
}

export function parseBookingPayload(body: unknown): BookingPayload | null {
  const root = Array.isArray(body) ? body[0] : body;
  const record = asRecord(root);
  if (!record) return null;

  const eventType = asRecord(record.event_type) ?? asRecord(record.eventType);
  const nestedEvent =
    asRecord(record.scheduled_event) ??
    asRecord(record.scheduledEvent) ??
    asRecord(record.event);
  const first = firstString(record, ["first_name", "firstName"]);
  const last = firstString(record, ["last_name", "lastName"]);
  const combined = [first, last].filter(Boolean).join(" ");

  return {
    name:
      firstString(record, ["name", "full_name", "fullName", "invitee_name", "inviteeName"]) ??
      (combined || null),
    email: firstString(record, ["email", "email_address", "emailAddress", "invitee_email"]),
    phone: firstString(record, [
      "phone",
      "phone_number",
      "phoneNumber",
      "mobile",
      "text_reminder_number",
    ]),
    firm: firstString(record, ["firm", "company", "company_name", "companyName", "organization"]),
    startRaw:
      firstString(record, [
        "start_time",
        "startTime",
        "start",
        "scheduled_at",
        "event_start_time",
        "eventStartTime",
      ]) ??
      (nestedEvent
        ? firstString(nestedEvent, ["start_time", "startTime", "start"])
        : null),
    eventName:
      firstString(record, ["event_name", "eventName", "event", "event_type", "eventType"]) ??
      (nestedEvent ? firstString(nestedEvent, ["name", "event_name", "eventName"]) : null) ??
      (eventType ? firstString(eventType, ["name"]) : null),
    inviteeUri: firstString(record, [
      "calendly_invitee_uri",
      "invitee_uri",
      "inviteeUri",
      "uri",
      "invitee_url",
    ]),
  };
}

export function formatStartEastern(value: string | null, timeZone = "America/Toronto"): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return clip(value, 200);
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
  return `${formatted} Eastern`;
}

export function bookingNote(payload: BookingPayload, startEastern: string | null) {
  const lines = ["Booked intro call"];
  if (startEastern) lines.push(`Start: ${startEastern}`);
  if (payload.eventName) lines.push(`Event: ${payload.eventName}`);
  if (payload.inviteeUri) lines.push(`Calendly: ${payload.inviteeUri}`);
  return lines.join("\n");
}

export function appendNotes(existing: string | null | undefined, addition: string, max = 20000) {
  const current = (existing ?? "").trim();
  const next = current ? `${current}\n\n${addition}` : addition;
  return next.slice(0, max);
}

export function mergeBookingAnswers(
  existing: Record<string, unknown> | null | undefined,
  payload: BookingPayload,
  startEastern: string | null,
) {
  const answers: Record<string, unknown> = { ...(existing ?? {}) };
  answers.booked = true;
  if (startEastern) answers.booked_start = startEastern;
  if (payload.startRaw) answers.booked_start_iso = payload.startRaw;
  if (payload.eventName) answers.booked_event = payload.eventName;
  if (payload.inviteeUri) answers.calendly_invitee_uri = payload.inviteeUri;
  return answers;
}

function answerText(answers: Record<string, unknown> | null | undefined, key: string) {
  const value = answers?.[key];
  return typeof value === "string" ? value.trim() : "";
}

/** Phone, start, and event the Contracts list shows for a booked call. */
export function bookingFacts(row: {
  phone?: string | null;
  status?: string | null;
  formAnswers?: Record<string, unknown> | null;
}) {
  const answers = row.formAnswers ?? null;
  const bookedStart = answerText(answers, "booked_start");
  const bookedEvent = answerText(answers, "booked_event");
  const phone = (row.phone ?? "").trim();
  const booked =
    row.status === "booked" || answers?.booked === true || Boolean(bookedStart || bookedEvent);
  return {
    phone: booked ? phone : "",
    bookedStart,
    bookedEvent,
    booked,
  };
}

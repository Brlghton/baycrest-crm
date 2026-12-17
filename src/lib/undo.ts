import type { LiAction } from "./flow";

/** Every field a status button can change, so one click can be put back exactly. */
export const UNDO_FIELDS = {
  linkedin: ["liFlow", "liConnectNote", "liConnectSentAt", "liAcceptedAt", "liInterviewAskedAt", "liFollowedUpAt", "liRepliedAt", "liBookedAt", "liSkippedAt"],
  email: ["emailFlow", "emailSentAt", "emailRepliedAt", "emailBookedAt", "emailPassedAt", "emailTheirLastAt", "emailMyLastAt", "emailReplyThreadId"],
} as const;

export const UNDO_LIMIT = 30;

export type UndoEntry = { id: string; label: string; before: Record<string, string | boolean | null> };

export function snapshot(row: Record<string, unknown>, channel: "linkedin" | "email"): UndoEntry["before"] {
  return Object.fromEntries(
    UNDO_FIELDS[channel].map((field) => {
      const value = row[field];
      return [field, value instanceof Date ? value.toISOString() : ((value ?? null) as string | boolean | null)];
    }),
  );
}

/** Turns a stored snapshot back into column values. Fields ending in "At" are timestamps. */
export function restore(before: UndoEntry["before"], channel: "linkedin" | "email") {
  return Object.fromEntries(
    UNDO_FIELDS[channel]
      .filter((field) => field in before)
      .map((field) => {
        const value = before[field];
        return [field, field.endsWith("At") && typeof value === "string" ? new Date(value) : value];
      }),
  );
}

/** Moving someone back to an earlier LinkedIn step erases the later steps, so the counts drop too. */
export function liRewind(action: LiAction) {
  const booked = { liBookedAt: null };
  const replied = { ...booked, liRepliedAt: null };
  const messaged = { ...replied, liInterviewAskedAt: null, liFollowedUpAt: null };
  if (action === "connect_note" || action === "connect_plain") return { ...messaged, liAcceptedAt: null };
  if (action === "accepted") return messaged;
  if (action === "interview_asked") return replied;
  if (action === "replied" || action === "not_interested") return booked;
  return {};
}

/** The same rule for email. */
export function emailRewind(action: string) {
  if (action === "sent") return { emailRepliedAt: null, emailBookedAt: null, emailPassedAt: null };
  if (action === "replied") return { emailBookedAt: null, emailPassedAt: null };
  if (action === "not_interested") return { emailBookedAt: null };
  return {};
}

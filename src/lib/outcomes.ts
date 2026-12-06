/** Outcomes you can pick. */
/** "replied" is set by the Gmail reply check; pick a more specific outcome once you have read it. */
export const OUTCOMES = ["no_reply", "replied", "positive_reply", "negative_reply", "neutral_reply", "booked"] as const;
/** "closed" is a retired value (it meant the same as No reply). Old rows keep it in the database and read as No reply. */
export type Outcome = (typeof OUTCOMES)[number] | "closed";

export const OUTCOME_LABEL: Record<Outcome, string> = {
  no_reply: "No reply",
  replied: "Replied",
  positive_reply: "Positive reply",
  negative_reply: "Negative reply",
  neutral_reply: "Neutral reply",
  booked: "Booked",
  closed: "No reply",
};

export function isOutcome(value: unknown): value is Outcome {
  return typeof value === "string" && (value === "closed" || (OUTCOMES as readonly string[]).includes(value));
}

/** The outcome as shown: a retired "closed" row reads as No reply. */
export function displayOutcome(value: unknown): (typeof OUTCOMES)[number] | null {
  if (!isOutcome(value)) return null;
  return value === "closed" ? "no_reply" : value;
}

/** Any real reply (Neutral included) means they answered, so follow-ups stop and they show as Replied. */
export function hasReplied(value: unknown) {
  return value === "replied" || value === "positive_reply" || value === "neutral_reply" || value === "negative_reply" || value === "booked";
}

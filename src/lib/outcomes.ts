/** "closed" is the stored value; it displays as Dead lead (nothing is migrated). */
export const OUTCOMES = ["no_reply", "positive_reply", "negative_reply", "neutral_reply", "booked", "closed"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const OUTCOME_LABEL: Record<Outcome, string> = {
  no_reply: "No reply",
  positive_reply: "Positive reply",
  negative_reply: "Negative reply",
  neutral_reply: "Neutral reply",
  booked: "Booked",
  closed: "Dead lead",
};

export function isOutcome(value: unknown): value is Outcome {
  return typeof value === "string" && (OUTCOMES as readonly string[]).includes(value);
}

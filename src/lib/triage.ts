export const results = {
  reception: ["Reached reception only", "Please find a direct line for the owner."],
  missed: ["No answer", "Please follow up by email."],
  interested: ["Interested", "We spoke. Coordinate the next step with me."],
  undecided: ["No decision", "We spoke. Follow up by email."],
  booked: ["Closing call booked", "Closing call scheduled. Pause outreach."],
  declined: ["Said no", "Stop outreach."],
  unqualified: ["Not qualified", "Stop outreach."],
  wrong: ["Wrong number", "Please verify the phone number."],
} as const;

// Older outcomes remain readable in existing call records.
export const callOptions = ["booked", "declined", "missed", "reception", "undecided"] as const;

export type Result = keyof typeof results;
export function stage(result: Result) {
  if (result === "booked") return "booked";
  if (result === "declined" || result === "unqualified") return "not_a_fit";
  return result === "missed" || result === "wrong" || result === "reception" ? "new" : "contacted";
}

export const results = {
  missed: ["No answer", "Please follow up by email."],
  interested: ["Interested", "We spoke. Coordinate the next step with me."],
  undecided: ["Undecided", "We spoke. Follow up by email."],
  booked: ["Closing call booked", "Closing call scheduled. Pause outreach."],
  declined: ["Not interested", "Stop outreach."],
  unqualified: ["Not qualified", "Stop outreach."],
  wrong: ["Wrong number", "Please verify the phone number."],
} as const;

export type Result = keyof typeof results;
export function stage(result: Result) {
  if (result === "booked") return "booked";
  if (result === "declined" || result === "unqualified") return "not_a_fit";
  return result === "missed" || result === "wrong" ? "new" : "contacted";
}

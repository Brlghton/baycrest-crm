export type SmsState =
  | "pending" // waiting for the 30 minute mark
  | "sending" // claimed by a run, text in flight
  | "first_sent" // first text sent, waiting on a reply
  | "follow_up_sent" // the one follow up went out, no more auto texts
  | "handoff" // they replied, Brighton takes over
  | "done" // finished, no more auto texts
  | "opted_out" // replied STOP
  | "skipped" // never texted (handled, too old, no U.S. mobile)
  | "error"; // Twilio refused the send

export type SmsDirection = "outbound" | "inbound" | "alert";

export type SmsKind =
  | "first"
  | "follow_up"
  | "reply_general"
  | "reply_pricing"
  | "reply_booked"
  | "inbound"
  | "alert";

export const SMS_STATE_LABEL: Record<SmsState, string> = {
  pending: "Queued",
  sending: "Sending",
  first_sent: "Texted",
  follow_up_sent: "Followed up",
  handoff: "Replied",
  done: "Done",
  opted_out: "Opted out",
  skipped: "Not texted",
  error: "Text failed",
};

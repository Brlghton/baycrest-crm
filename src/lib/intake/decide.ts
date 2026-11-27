import type { InquiryStatus } from "../inquiries";
import { toUsE164 } from "./phone";
import type { SmsState } from "./types";

export const FIRST_TEXT_AFTER_MS = 30 * 60 * 1000;
export const FOLLOW_UP_AFTER_MS = 24 * 60 * 60 * 1000;
/** Do not start texting an inquiry that is older than this when it first becomes eligible. */
export const MAX_FIRST_AGE_MS = 72 * 60 * 60 * 1000;
/** Do not send the follow up if it would land later than this after the first text. */
export const MAX_FOLLOW_UP_AGE_MS = 72 * 60 * 60 * 1000;

export type DecideInput = {
  smsState: SmsState;
  status: InquiryStatus;
  phone: string | null;
  createdAt: Date;
  smsFirstAt: Date | null;
  smsLastInboundAt: Date | null;
  optedOut: boolean;
};

export type Decision =
  | { action: "send_first"; phone: string }
  | { action: "send_follow_up"; phone: string }
  | { action: "wait"; reason: string }
  | { action: "close"; state: SmsState; reason: string }
  | { action: "none" };

export function decide(row: DecideInput, now = new Date()): Decision {
  if (row.smsState === "pending") {
    if (row.status !== "new") return { action: "close", state: "skipped", reason: "Handled in the CRM before the 30 minute mark" };
    const phone = toUsE164(row.phone);
    if (!phone) return { action: "close", state: "skipped", reason: "No U.S. phone number" };
    if (row.optedOut) return { action: "close", state: "opted_out", reason: "Number opted out earlier" };
    if (row.smsLastInboundAt) return { action: "close", state: "handoff", reason: "They texted first" };
    const age = now.getTime() - row.createdAt.getTime();
    if (age < FIRST_TEXT_AFTER_MS) return { action: "wait", reason: "Under 30 minutes old" };
    if (age > MAX_FIRST_AGE_MS) return { action: "close", state: "skipped", reason: "Older than 72 hours when texting was on" };
    return { action: "send_first", phone };
  }

  if (row.smsState === "first_sent") {
    if (row.smsLastInboundAt) return { action: "close", state: "handoff", reason: "They replied" };
    if (row.optedOut) return { action: "close", state: "opted_out", reason: "Number opted out" };
    if (row.status !== "new") return { action: "close", state: "done", reason: "Status changed in the CRM, no follow up" };
    const phone = toUsE164(row.phone);
    if (!phone || !row.smsFirstAt) return { action: "close", state: "done", reason: "No phone for follow up" };
    const since = now.getTime() - row.smsFirstAt.getTime();
    if (since < FOLLOW_UP_AFTER_MS) return { action: "wait", reason: "Under 24 hours since first text" };
    if (since > MAX_FOLLOW_UP_AGE_MS) return { action: "close", state: "done", reason: "Follow up window passed" };
    return { action: "send_follow_up", phone };
  }

  return { action: "none" };
}

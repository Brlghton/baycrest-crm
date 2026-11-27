import "server-only";

import { timingSafeEqual } from "node:crypto";
import { toNanpE164 } from "./phone";
import { twilioSignature } from "./twilio-signature";

/**
 * Env vars (names only, values live in Vercel):
 *   TWILIO_ACCOUNT_SID           required
 *   TWILIO_AUTH_TOKEN            required (also validates inbound webhook signatures)
 *   TWILIO_FROM_NUMBER           the Twilio number texts come from, E.164
 *   TWILIO_MESSAGING_SERVICE_SID optional, used instead of TWILIO_FROM_NUMBER when set (A2P campaign)
 *   BRIGHTON_ALERT_PHONE         Brighton's cell for alerts, E.164
 */
export function twilioConfig() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim() || "";
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim() || "";
  const fromNumber = toNanpE164(process.env.TWILIO_FROM_NUMBER);
  const messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID?.trim() || "";
  const alertPhone = toNanpE164(process.env.BRIGHTON_ALERT_PHONE);
  const missing: string[] = [];
  if (!accountSid) missing.push("TWILIO_ACCOUNT_SID");
  if (!authToken) missing.push("TWILIO_AUTH_TOKEN");
  if (!fromNumber && !messagingServiceSid) missing.push("TWILIO_FROM_NUMBER");
  if (!alertPhone) missing.push("BRIGHTON_ALERT_PHONE");
  return { accountSid, authToken, fromNumber, messagingServiceSid, alertPhone, missing, ready: missing.length === 0 };
}

export type SendResult = { ok: true; sid: string } | { ok: false; error: string };

export async function sendSms(to: string, body: string): Promise<SendResult> {
  const cfg = twilioConfig();
  if (!cfg.accountSid || !cfg.authToken || (!cfg.fromNumber && !cfg.messagingServiceSid)) {
    return { ok: false, error: "Twilio is not configured" };
  }
  const form = new URLSearchParams({ To: to, Body: body });
  if (cfg.messagingServiceSid) form.set("MessagingServiceSid", cfg.messagingServiceSid);
  else form.set("From", cfg.fromNumber!);
  try {
    const res = await fetch(
      `${process.env.TWILIO_API_BASE || "https://api.twilio.com"}/2010-04-01/Accounts/${encodeURIComponent(cfg.accountSid)}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${cfg.accountSid}:${cfg.authToken}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form,
        cache: "no-store",
      },
    );
    const data = (await res.json().catch(() => ({}))) as { sid?: string; message?: string; code?: number };
    if (!res.ok || !data.sid) {
      return { ok: false, error: `Twilio ${res.status}${data.code ? ` code ${data.code}` : ""}: ${data.message ?? "send failed"}`.slice(0, 500) };
    }
    return { ok: true, sid: data.sid };
  } catch (error) {
    return { ok: false, error: `Twilio request failed: ${error instanceof Error ? error.message : "unknown"}`.slice(0, 500) };
  }
}

export function validTwilioSignature(
  authToken: string,
  signature: string,
  urls: string[],
  params: Record<string, string>,
) {
  if (!authToken || !signature) return false;
  const given = Buffer.from(signature);
  return urls.some((url) => {
    const expected = Buffer.from(twilioSignature(authToken, url, params));
    return expected.length === given.length && timingSafeEqual(expected, given);
  });
}

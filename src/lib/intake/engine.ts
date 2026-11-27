import "server-only";

import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { inquiries, smsMessages, smsOptOuts, type Inquiry } from "@/db/schema";
import { classifyReply, type ReplyIntent } from "./classify";
import { decide } from "./decide";
import { toNanpE164, toUsE164 } from "./phone";
import { intakeStatus } from "./settings";
import {
  bookedReply,
  firstText,
  followUpText,
  generalReply,
  inboundAlert,
  pricingReply,
  sentAlert,
} from "./templates";
import { sendSms, twilioConfig } from "./twilio";
import type { SmsKind, SmsState } from "./types";

type Who = { name: string | null; firm: string | null; phone: string | null };

function who(row: Pick<Inquiry, "name" | "firm" | "phone">): Who {
  return { name: row.name, firm: row.firm, phone: row.phone };
}

async function logMessage(values: typeof smsMessages.$inferInsert) {
  try {
    await db.insert(smsMessages).values(values);
  } catch (error) {
    console.error("sms log failed", error);
  }
}

/** Text Brighton. Logged on the inquiry timeline as an alert. */
async function alertBrighton(inquiryId: string | null, body: string) {
  const cfg = twilioConfig();
  if (!cfg.alertPhone) return;
  const result = await sendSms(cfg.alertPhone, body);
  await logMessage({
    inquiryId,
    direction: "alert",
    kind: "alert",
    toPhone: cfg.alertPhone,
    fromPhone: cfg.fromNumber,
    body,
    status: result.ok ? "sent" : "failed",
    twilioSid: result.ok ? result.sid : null,
    error: result.ok ? null : result.error,
  });
}

/** Send to a prospect, log it, and alert Brighton with what went out. */
async function sendToProspect(row: Inquiry, phone: string, kind: SmsKind, body: string, label: string) {
  const cfg = twilioConfig();
  const result = await sendSms(phone, body);
  await logMessage({
    inquiryId: row.id,
    direction: "outbound",
    kind,
    toPhone: phone,
    fromPhone: cfg.fromNumber,
    body,
    status: result.ok ? "sent" : "failed",
    twilioSid: result.ok ? result.sid : null,
    error: result.ok ? null : result.error,
  });
  if (result.ok) await alertBrighton(row.id, sentAlert(label, who(row), body));
  return result;
}

async function optedOutPhones(phones: string[]) {
  if (!phones.length) return new Set<string>();
  const rows = await db.select({ phone: smsOptOuts.phone }).from(smsOptOuts).where(inArray(smsOptOuts.phone, phones));
  return new Set(rows.map((r) => r.phone));
}

export type PlanItem = { id: string; action: string; reason?: string; result?: string };

/**
 * The scheduled check. With the switch off (or Twilio not set up) it only reports what it would do
 * and changes nothing.
 */
export async function runIntake(now = new Date()) {
  const status = await intakeStatus();
  const live = status.active;
  const rows = await db
    .select()
    .from(inquiries)
    .where(inArray(inquiries.smsState, ["pending", "first_sent"]))
    .orderBy(inquiries.createdAt)
    .limit(200);

  const phones = rows.map((r) => toUsE164(r.phone)).filter((p): p is string => Boolean(p));
  const optedOut = await optedOutPhones(phones);
  const plan: PlanItem[] = [];

  for (const row of rows) {
    const phone = toUsE164(row.phone);
    const decision = decide(
      {
        smsState: row.smsState,
        status: row.status,
        phone: row.phone,
        createdAt: row.createdAt,
        smsFirstAt: row.smsFirstAt,
        smsLastInboundAt: row.smsLastInboundAt,
        optedOut: phone ? optedOut.has(phone) : false,
      },
      now,
    );
    if (decision.action === "none") continue;
    if (decision.action === "wait") {
      plan.push({ id: row.id, action: "wait", reason: decision.reason });
      continue;
    }
    if (decision.action === "close") {
      plan.push({ id: row.id, action: `mark_${decision.state}`, reason: decision.reason });
      if (live) {
        await db
          .update(inquiries)
          .set({ smsState: decision.state, smsNote: decision.reason, updatedAt: new Date() })
          .where(and(eq(inquiries.id, row.id), eq(inquiries.smsState, row.smsState)));
      }
      continue;
    }

    const first = decision.action === "send_first";
    plan.push({ id: row.id, action: decision.action });
    if (!live) continue;

    // Claim the row so two overlapping runs cannot double text.
    const claimed = await db
      .update(inquiries)
      .set({ smsState: "sending", smsPhone: decision.phone, updatedAt: new Date() })
      .where(and(eq(inquiries.id, row.id), eq(inquiries.smsState, row.smsState)))
      .returning({ id: inquiries.id });
    if (!claimed.length) {
      plan[plan.length - 1].result = "claimed elsewhere";
      continue;
    }

    const body = first ? firstText(row) : followUpText(row);
    const result = await sendToProspect(row, decision.phone, first ? "first" : "follow_up", body, first ? "first text" : "follow up");
    const nextState: SmsState = result.ok ? (first ? "first_sent" : "follow_up_sent") : "error";
    await db
      .update(inquiries)
      .set({
        smsState: nextState,
        smsNote: result.ok ? null : result.error,
        ...(result.ok && first ? { smsFirstAt: new Date() } : {}),
        ...(result.ok && !first ? { smsFollowUpAt: new Date() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(inquiries.id, row.id));
    plan[plan.length - 1].result = result.ok ? "sent" : "failed";
  }

  return { live, switchOn: status.switchOn, forcedOff: status.forcedOff, missing: status.missing, checked: rows.length, plan };
}

async function findInquiryByPhone(from: string): Promise<Inquiry | null> {
  const [bySms] = await db
    .select()
    .from(inquiries)
    .where(and(isNotNull(inquiries.smsPhone), eq(inquiries.smsPhone, from)))
    .orderBy(desc(inquiries.createdAt))
    .limit(1);
  if (bySms) return bySms;
  const recent = await db.select().from(inquiries).orderBy(desc(inquiries.createdAt)).limit(500);
  return recent.find((r) => toNanpE164(r.phone) === from) ?? null;
}

const ACTION_TEXT: Record<ReplyIntent, string> = {
  stop: "They opted out. Texts stopped.",
  start: "They opted back in. Flagged for you.",
  help: "They asked for help. Flagged for you.",
  negative: "Not interested. No more auto texts.",
  booked: "Says they booked. Sent a short thanks.",
  unclear: "Unclear reply, no auto reply sent. Flagged for you.",
  pricing: "Sent the pricing reply with your link. Flagged for you.",
  general: "Sent a short reply with your link. Flagged for you.",
};

export type InboundParams = { from: string; to: string; body: string; sid: string };

/** Inbound Twilio text. Always logs. Only texts anyone when the system is live. */
export async function handleInbound(params: InboundParams) {
  const status = await intakeStatus();
  const live = status.active;
  const cfg = twilioConfig();
  const from = toNanpE164(params.from) ?? params.from;
  const body = params.body.slice(0, 2000);

  // Brighton texting the Twilio number (for example replying to an alert): log only.
  if (cfg.alertPhone && from === cfg.alertPhone) {
    await logMessage({ inquiryId: null, direction: "inbound", kind: "inbound", fromPhone: from, toPhone: params.to, body, status: "owner", twilioSid: params.sid || null });
    return { matched: false, intent: "owner" as const, live };
  }

  if (params.sid) {
    const [dupe] = await db.select({ id: smsMessages.id }).from(smsMessages).where(eq(smsMessages.twilioSid, params.sid)).limit(1);
    if (dupe) return { matched: true, intent: "duplicate" as const, live };
  }

  const row = await findInquiryByPhone(from);
  const intent = classifyReply(body);
  await logMessage({
    inquiryId: row?.id ?? null,
    direction: "inbound",
    kind: "inbound",
    fromPhone: from,
    toPhone: params.to,
    body,
    status: "received",
    twilioSid: params.sid || null,
  });

  // Opt outs are recorded even when the switch is off.
  if (intent === "stop") {
    await db.insert(smsOptOuts).values({ phone: from, source: "reply" }).onConflictDoNothing();
  } else if (intent === "start") {
    await db.delete(smsOptOuts).where(eq(smsOptOuts.phone, from));
  }

  if (!row) {
    if (live) {
      const note = intent === "stop" ? "They opted out. Texts stopped." : "Not matched to an inquiry, no auto reply sent.";
      await alertBrighton(null, inboundAlert(null, from, body, note));
    }
    return { matched: false, intent, live };
  }

  const priorAuto = await db
    .select({ id: smsMessages.id })
    .from(smsMessages)
    .where(and(eq(smsMessages.inquiryId, row.id), inArray(smsMessages.kind, ["reply_general", "reply_pricing", "reply_booked"])))
    .limit(1);

  let nextState: SmsState = "handoff";
  let needsBrighton = true;
  if (intent === "stop") {
    nextState = "opted_out";
    needsBrighton = false;
  } else if (intent === "negative") {
    nextState = "done";
    needsBrighton = false;
  }

  await db
    .update(inquiries)
    .set({ smsState: nextState, smsLastInboundAt: new Date(), smsNeedsBrighton: needsBrighton, smsNote: null, updatedAt: new Date() })
    .where(eq(inquiries.id, row.id));

  if (!live) return { matched: true, intent, live };

  let action = ACTION_TEXT[intent];
  const canAuto = priorAuto.length === 0 && (intent === "general" || intent === "pricing" || intent === "booked");
  if (canAuto) {
    const kind: SmsKind = intent === "pricing" ? "reply_pricing" : intent === "booked" ? "reply_booked" : "reply_general";
    const reply = intent === "pricing" ? pricingReply(row) : intent === "booked" ? bookedReply(row) : generalReply(row);
    const sent = await sendToProspectQuiet(row, from, kind, reply);
    action = sent ? `${action} Sent: "${reply}"` : "Auto reply failed to send. Flagged for you.";
  } else if (intent === "general" || intent === "pricing" || intent === "booked") {
    action = "Already got one auto reply, nothing else sent. Flagged for you.";
  }
  await alertBrighton(row.id, inboundAlert(who(row), from, body, action));
  return { matched: true, intent, live };
}

/** Auto replies: logged on the timeline; the inbound alert to Brighton already includes the reply. */
async function sendToProspectQuiet(row: Inquiry, phone: string, kind: SmsKind, body: string) {
  const cfg = twilioConfig();
  const result = await sendSms(phone, body);
  await logMessage({
    inquiryId: row.id,
    direction: "outbound",
    kind,
    toPhone: phone,
    fromPhone: cfg.fromNumber,
    body,
    status: result.ok ? "sent" : "failed",
    twilioSid: result.ok ? result.sid : null,
    error: result.ok ? null : result.error,
  });
  return result.ok;
}

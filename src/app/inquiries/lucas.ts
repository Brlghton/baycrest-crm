"use server";

import { revalidatePath } from "next/cache";
import { and, eq, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { inboundCalls, inquiries, lucasNotices } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { isUuid } from "@/lib/text";
import { lucasMessage, prospectTimeZone, slackThreadTs } from "@/lib/lucas-message";
import { postToLucas, slackConfig } from "@/lib/lucas-slack";

export type LucasSendResult =
  | { ok: true; sentAt: number; alreadySent: boolean }
  | { ok: false; error: string };

const SENDING_STALE_MS = 60_000;

function stateOf(answers: unknown, key: string) {
  if (!answers || typeof answers !== "object") return null;
  for (const [k, v] of Object.entries(answers as Record<string, unknown>)) {
    const n = k.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^skyline/, "");
    if (n === key && typeof v === "string" && v.trim()) return v;
  }
  return null;
}

/** Post the Notify Lucas message for one logged call. Sends at most once per call. */
export async function sendLucasNotice(inquiryId: string, callId: string): Promise<LucasSendResult> {
  await requireSession();
  if (!isUuid(inquiryId) || !isUuid(callId)) return { ok: false, error: "Couldn't send. Try again." };
  const config = slackConfig();
  if (config.mode === "off") return { ok: false, error: "Slack isn't connected." };

  const [row] = await db
    .select({ call: inboundCalls, lead: inquiries })
    .from(inboundCalls)
    .innerJoin(inquiries, eq(inquiries.id, inboundCalls.inquiryId))
    .where(and(eq(inboundCalls.id, callId), eq(inboundCalls.inquiryId, inquiryId)));
  if (!row) return { ok: false, error: "That call isn't in the CRM anymore." };
  if (row.lead.source !== "Skyline") return { ok: false, error: "Notify Lucas is only for Skyline leads." };

  const { call, lead } = row;
  const zone = prospectTimeZone(stateOf(lead.formAnswers, "state"));
  const time =
    call.result === "booked" ? call.closingAt?.getTime() ?? null : (call.calledAt ?? call.loggedAt).getTime();
  const message = lucasMessage({
    result: call.result,
    name: lead.name,
    firm: lead.firm,
    email: lead.email,
    time,
    zone,
    receptionist: call.receptionist,
    notes: call.callNotes,
    recap: call.recap,
  });
  if (!message) return { ok: false, error: "There's no Lucas message for this outcome." };

  // Claim this call before posting. A sent row, or a send still in progress, blocks a second post.
  const now = new Date();
  const claimed = await db
    .insert(lucasNotices)
    .values({ callId, inquiryId, message, status: "sending", attempts: 1 })
    .onConflictDoUpdate({
      target: lucasNotices.callId,
      set: {
        status: "sending",
        message,
        attempts: sql`${lucasNotices.attempts} + 1`,
        updatedAt: now,
      },
      setWhere: or(
        eq(lucasNotices.status, "failed"),
        and(eq(lucasNotices.status, "sending"), lt(lucasNotices.updatedAt, new Date(now.getTime() - SENDING_STALE_MS))),
      ),
    })
    .returning({ id: lucasNotices.id });
  if (!claimed.length) {
    const [existing] = await db.select().from(lucasNotices).where(eq(lucasNotices.callId, callId));
    if (existing?.status === "sent")
      return { ok: true, sentAt: (existing.sentAt ?? existing.updatedAt).getTime(), alreadySent: true };
    return { ok: false, error: "This message is already being sent." };
  }

  const threadTs = config.mode === "bot" ? slackThreadTs(stateOf(lead.formAnswers, "slackthread")) : null;
  const posted = await postToLucas(config, message, threadTs);
  const done = new Date();
  if (posted.ok) {
    await db
      .update(lucasNotices)
      .set({ status: "sent", sentAt: done, slackTs: posted.ts, channel: posted.channel, error: null, updatedAt: done })
      .where(eq(lucasNotices.callId, callId));
    revalidatePath("/inquiries");
    return { ok: true, sentAt: done.getTime(), alreadySent: false };
  }
  await db
    .update(lucasNotices)
    .set({ status: "failed", error: posted.error, updatedAt: done })
    .where(eq(lucasNotices.callId, callId));
  revalidatePath("/inquiries");
  return { ok: false, error: "Couldn't send to Slack (" + posted.error + ")." };
}

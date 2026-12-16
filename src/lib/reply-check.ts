import "server-only";

import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, prospects, touchEvents } from "@/db/schema";
import { accessToken, gmailStatus, messageMeta, searchMessageIds, threadMessages, type GmailMessageMeta } from "./gmail";
import { mailtoHref } from "./links";
import { isAutomatic, isReplyFromThem, summarizeThread } from "./reply-thread";

const LAST_RUN_KEY = "reply_check_at";


async function lastRun() {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, LAST_RUN_KEY)).limit(1);
  return typeof row?.value === "number" ? row.value : 0;
}

async function markRun(now: number) {
  await db
    .insert(appSettings)
    .values({ key: LAST_RUN_KEY, value: now, updatedAt: new Date() })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: sql`excluded.value`, updatedAt: new Date() } });
}

export type ReplyCheckResult = { status: "done" | "skipped" | "not_connected"; checked: number; replied: number; errors: number };

/**
 * Checks everyone emailed from the Email tab: the threads that were sent out, plus new threads from
 * the same address. A new reply moves Sent to Replied, and the latest message on each side decides
 * whether it still needs an answer. Least recently checked go first, so a long list is covered over runs.
 */
async function checkEmailTab(token: string, deadline: number, result: ReplyCheckResult) {
  const queue = await db
    .select({
      id: prospects.id,
      email: prospects.email,
      gmailThreadId: prospects.gmailThreadId,
      emailSentAt: prospects.emailSentAt,
      emailTheirLastAt: prospects.emailTheirLastAt,
    })
    .from(prospects)
    .where(and(isNotNull(prospects.emailSentAt), inArray(prospects.emailFlow, ["sent", "replied", "booked"])))
    .orderBy(sql`${prospects.emailCheckedAt} asc nulls first`);

  async function worker() {
    for (let p = queue.shift(); p; p = queue.shift()) {
      if (Date.now() > deadline) return;
      result.checked++;
      try {
        // A day of slack for people marked Sent by hand some time after the email went out.
        const since = p.emailSentAt!.getTime() - 86_400_000;
        const threads = new Set<string>(p.gmailThreadId ? [p.gmailThreadId] : []);
        const email = (p.email ?? "").trim();
        if (mailtoHref(email) && !/[\s"()]/.test(email)) {
          for (const id of await searchMessageIds(`from:${email} after:${Math.floor(since / 1000)}`, token, 3)) {
            threads.add((await messageMeta(id, token)).threadId);
          }
        }
        const messages: GmailMessageMeta[] = [];
        for (const threadId of threads) messages.push(...((await threadMessages(threadId, token)) ?? []));
        const { theirs, mine } = summarizeThread(messages, since);
        const checkedAt = new Date();
        await db
          .update(prospects)
          .set({
            emailCheckedAt: checkedAt,
            emailMyLastAt: mine ? new Date(mine.internalDate) : null,
            ...(theirs ? { emailTheirLastAt: new Date(theirs.internalDate), emailReplyThreadId: theirs.threadId } : {}),
          })
          .where(eq(prospects.id, p.id));
        // Only a reply not seen before flips the status, so changing it back by hand sticks.
        if (theirs && theirs.internalDate > (p.emailTheirLastAt?.getTime() ?? 0)) {
          const at = new Date(theirs.internalDate);
          const flipped = await db
            .update(prospects)
            .set({ emailFlow: "replied", emailRepliedAt: at, lastTouchedAt: at, updatedAt: checkedAt })
            .where(and(eq(prospects.id, p.id), eq(prospects.emailFlow, "sent")))
            .returning({ id: prospects.id });
          if (flipped.length > 0) result.replied++;
        }
      } catch {
        result.errors++;
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
}

/**
 * Looks in Gmail for replies from people in a follow-up sequence: their tracked thread first,
 * then any message from their email address since the first email. Repliers get the Replied
 * outcome, which ends their follow-ups. Read only: nothing is sent or changed in Gmail.
 */
export async function checkReplies(options: { minIntervalMs?: number; budgetMs?: number } = {}): Promise<ReplyCheckResult> {
  const started = Date.now();
  const empty = { checked: 0, replied: 0, errors: 0 };
  if (options.minIntervalMs && started - (await lastRun()) < options.minIntervalMs) return { status: "skipped", ...empty };
  if ((await gmailStatus()) !== "connected") return { status: "not_connected", ...empty };
  await markRun(started);
  const token = await accessToken();
  const people = await db
    .select({
      id: prospects.id,
      email: prospects.email,
      gmailThreadId: prospects.gmailThreadId,
      loomSentAt: prospects.loomSentAt,
      stepChangedAt: prospects.stepChangedAt,
      createdAt: prospects.createdAt,
    })
    .from(prospects)
    .where(and(isNotNull(prospects.step), or(isNull(prospects.outcome), inArray(prospects.outcome, ["no_reply", "closed"]))));

  const budget = options.budgetMs ?? 45_000;
  const result = { status: "done" as const, ...empty };
  await checkEmailTab(token, started + budget, result);
  const queue = [...people];
  async function worker() {
    for (let p = queue.shift(); p; p = queue.shift()) {
      if (Date.now() - started > budget) return;
      result.checked++;
      try {
        const since = new Date(p.loomSentAt ?? p.stepChangedAt ?? p.createdAt).getTime();
        let found: number | null = null;
        if (p.gmailThreadId) {
          const messages = await threadMessages(p.gmailThreadId, token);
          const reply = messages?.find((m) => isReplyFromThem(m, since));
          if (reply) found = reply.internalDate;
        }
        const email = (p.email ?? "").trim();
        if (found == null && mailtoHref(email) && !/[\s"()]/.test(email)) {
          const ids = await searchMessageIds(`from:${email} after:${Math.floor(since / 1000)}`, token, 3);
          for (const id of ids) {
            const m = await messageMeta(id, token);
            if (!isAutomatic(m)) {
              found = m.internalDate || Date.now();
              break;
            }
          }
        }
        if (found != null) {
          const at = new Date(found);
          const updated = await db
            .update(prospects)
            .set({ outcome: "replied", repliedAt: at, lastTouchedAt: at, updatedAt: new Date() })
            .where(and(eq(prospects.id, p.id), or(isNull(prospects.outcome), inArray(prospects.outcome, ["no_reply", "closed"]))))
            .returning({ id: prospects.id });
          if (updated.length > 0) {
            await db.insert(touchEvents).values({ prospectId: p.id, kind: "reply", channel: "email", occurredAt: at });
            result.replied++;
          }
        }
      } catch {
        result.errors++;
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  return result;
}

import "server-only";

import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, prospects, touchEvents } from "@/db/schema";
import { GMAIL_ACCOUNT, accessToken, gmailStatus, messageMeta, searchMessageIds, threadMessages, type GmailMessageMeta } from "./gmail";
import { mailtoHref } from "./links";

const LAST_RUN_KEY = "reply_check_at";

/** Out of office and other automatic answers do not count as a reply. */
export function isAutomatic(m: Pick<GmailMessageMeta, "headers">) {
  const auto = (m.headers["auto-submitted"] ?? "").trim().toLowerCase();
  if (auto && auto !== "no") return true;
  return /out of (the )?office|automatic reply|auto.?reply|away from (the )?office|undeliverable|delivery status/i.test(m.headers.subject ?? "");
}

function senderAddress(from: string) {
  const match = from.match(/<([^>]+)>/);
  return (match ? match[1] : from).trim().toLowerCase();
}

/** A message in a tracked thread that came from someone else (not a draft or a sent message). */
export function isReplyFromThem(m: GmailMessageMeta, after: number) {
  if (m.labelIds.includes("SENT") || m.labelIds.includes("DRAFT")) return false;
  if (senderAddress(m.headers.from ?? "") === GMAIL_ACCOUNT) return false;
  return m.internalDate >= after && !isAutomatic(m);
}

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

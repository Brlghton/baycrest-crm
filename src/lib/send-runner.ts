import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, prospects } from "@/db/schema";
import { accessToken, sendMessage } from "@/lib/gmail";
import { dueItem, readQueueValue, SEND_QUEUE_KEY, type SendItem, type SendMessageBody, type SendQueue } from "@/lib/send-queue";

export async function readSendQueue() {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, SEND_QUEUE_KEY)).limit(1);
  return readQueueValue(row?.value);
}

/** Changes the queue with its row locked, so a cron tick and a click cannot overwrite each other. */
export async function changeSendQueue<T>(change: (queue: SendQueue) => { queue: SendQueue; result: T }) {
  await db.insert(appSettings).values({ key: SEND_QUEUE_KEY, value: { createdAt: "", items: [] } }).onConflictDoNothing();
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(appSettings).where(eq(appSettings.key, SEND_QUEUE_KEY)).for("update");
    const { queue, result } = change(readQueueValue(row?.value));
    await tx.update(appSettings).set({ value: queue, updatedAt: new Date() }).where(eq(appSettings.key, SEND_QUEUE_KEY));
    return result;
  });
}

function mark(id: string, patch: Partial<SendItem>) {
  return changeSendQueue((queue) => ({
    queue: { ...queue, items: queue.items.map((item) => (item.id === id ? { ...item, ...patch } : item)) },
    result: null,
  }));
}

/**
 * Sends the one email a queue message points at. The item is claimed before Gmail is called, so a
 * crash or a repeat delivery leaves it as "sending" for Brighton to check. It is never sent twice.
 * Throws only before the claim, so the queue retries what was certainly not sent.
 */
export async function sendQueued(message: SendMessageBody, now = new Date()) {
  if (!dueItem(await readSendQueue(), message, now)) return { sent: 0 };

  let token: string;
  try {
    token = await accessToken();
  } catch (error) {
    const note = error instanceof Error ? error.message : "Gmail is not connected.";
    await changeSendQueue((queue) => ({ queue: { ...queue, note }, result: null }));
    throw error;
  }

  const item = await changeSendQueue((queue) => {
    const due = dueItem(queue, message, now);
    if (!due) return { queue, result: null };
    const items = queue.items.map((i) => (i === due ? { ...i, status: "sending" as const } : i));
    return { queue: { ...queue, note: "", items }, result: due };
  });
  if (!item) return { sent: 0 };

  const [person] = await db
    .select({ email: prospects.email, emailFlow: prospects.emailFlow })
    .from(prospects)
    .where(eq(prospects.id, item.id))
    .limit(1);
  if (!person || (person.emailFlow && person.emailFlow !== "pending") || person.email?.trim() !== item.to) {
    await mark(item.id, { status: "skipped", note: "Changed after you pressed send" });
    return { sent: 0 };
  }

  let mail: Awaited<ReturnType<typeof sendMessage>>;
  try {
    mail = await sendMessage({ to: item.to, subject: item.subject, body: item.body }, token);
  } catch (error) {
    await mark(item.id, { status: "failed", note: error instanceof Error ? error.message : "Gmail did not send it." });
    return { sent: 0 };
  }

  const sentAt = new Date();
  await db
    .update(prospects)
    .set({
      emailFlow: "sent",
      emailSentAt: sentAt,
      outreachType: "interview",
      gmailThreadId: mail.threadId || null,
      gmailMessageId: mail.messageId || null,
      lastTouchedAt: sentAt,
      updatedAt: sentAt,
    })
    .where(eq(prospects.id, item.id));
  await mark(item.id, { status: "sent" });
  return { sent: 1 };
}

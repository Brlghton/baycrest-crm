import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { readQueueValue, SEND_QUEUE_KEY, type SendMessageBody, type SendQueue } from "@/lib/send-queue";

export async function readSendQueue() {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, SEND_QUEUE_KEY)).limit(1);
  return readQueueValue(row?.value);
}

/** Changes the queue with its row locked, so a leftover delivery cannot overwrite a skip. */
export async function changeSendQueue<T>(change: (queue: SendQueue) => { queue: SendQueue; result: T }) {
  await db.insert(appSettings).values({ key: SEND_QUEUE_KEY, value: { createdAt: "", items: [] } }).onConflictDoNothing();
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(appSettings).where(eq(appSettings.key, SEND_QUEUE_KEY)).for("update");
    const { queue, result } = change(readQueueValue(row?.value));
    await tx.update(appSettings).set({ value: queue, updatedAt: new Date() }).where(eq(appSettings.key, SEND_QUEUE_KEY));
    return result;
  });
}

/**
 * Interview email outreach stopped. Leftover queue deliveries are acknowledged and skipped so
 * nothing is sent. The route stays so Vercel Queues does not retry a missing consumer.
 */
export async function sendQueued(message: SendMessageBody) {
  await changeSendQueue((queue) => ({
    queue: {
      ...queue,
      items: queue.items.map((item) =>
        item.id === message.id && (item.status === "waiting" || item.status === "sending")
          ? { ...item, status: "skipped" as const, note: "Interview email outreach stopped" }
          : item,
      ),
    },
    result: null,
  }));
  return { sent: 0 };
}

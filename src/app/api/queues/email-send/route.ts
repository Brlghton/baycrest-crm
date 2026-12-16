import { handleCallback } from "@vercel/queue";
import type { SendMessageBody } from "@/lib/send-queue";
import { sendQueued } from "@/lib/send-runner";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Vercel Queues calls this when an email's send time arrives (see vercel.json). */
export const POST = handleCallback<SendMessageBody>(
  async (message) => {
    await sendQueued(message);
  },
  { retry: (_error, metadata) => (metadata.deliveryCount >= 5 ? { acknowledge: true } : { afterSeconds: 120 }) },
);

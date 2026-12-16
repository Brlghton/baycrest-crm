/** "Send today's emails": the queue's rules. No database or Gmail here, so they can be tested. */
export const SEND_QUEUE_KEY = "email_send_queue";
/** Vercel Queues topic. One delayed message per email. */
export const SEND_TOPIC = "email-send";
export const MIN_GAP_MS = 2 * 60_000;
export const MAX_GAP_MS = 5 * 60_000;
/** A queue older than this is never sent: the list and wording are stale. */
export const EXPIRY_MS = 12 * 60 * 60_000;

export type SendStatus = "waiting" | "sending" | "sent" | "failed" | "skipped";
export type SendItem = {
  id: string;
  name: string;
  to: string;
  subject: string;
  body: string;
  sendAt: string;
  status: SendStatus;
  note?: string;
};
export type SendQueue = { createdAt: string; items: SendItem[]; note?: string };

export function readQueueValue(value: unknown): SendQueue {
  const raw = value as Partial<SendQueue> | null | undefined;
  return raw && Array.isArray(raw.items) ? { createdAt: String(raw.createdAt ?? ""), items: raw.items, note: raw.note } : { createdAt: "", items: [] };
}

/** Weekdays, 8:00 AM to 4:00 PM Eastern, so the last email still goes out in business hours. */
export function canStartSending(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(now);
  const weekday = parts.find((p) => p.type === "weekday")?.value ?? "";
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? -1);
  return !["Sat", "Sun"].includes(weekday) && hour >= 8 && hour < 16;
}

/** First one right away, then a random 2 to 5 minutes between each. */
export function planTimes(count: number, now: Date, random: () => number = Math.random) {
  let at = now.getTime();
  return Array.from({ length: count }, (_, i) => {
    if (i > 0) at += MIN_GAP_MS + Math.floor(random() * (MAX_GAP_MS - MIN_GAP_MS + 1));
    return new Date(at).toISOString();
  });
}

export function isExpired(queue: SendQueue, now: Date) {
  return now.getTime() - new Date(queue.createdAt).getTime() > EXPIRY_MS;
}

export type SendMessageBody = { batch: string; id: string };

/** The email a queue message points at, if it should still go out. */
export function dueItem(queue: SendQueue, { batch, id }: SendMessageBody, now: Date) {
  if (queue.createdAt !== batch || isExpired(queue, now)) return null;
  return queue.items.find((item) => item.id === id && item.status === "waiting") ?? null;
}

/** Seconds the queue should hold a message before handing it over. */
export function delaySeconds(item: SendItem, now: Date) {
  return Math.max(0, Math.round((new Date(item.sendAt).getTime() - now.getTime()) / 1000));
}

export function summarize(queue: SendQueue, now: Date) {
  const count = (status: SendStatus) => queue.items.filter((item) => item.status === status).length;
  const waiting = isExpired(queue, now) ? 0 : count("waiting");
  const problems = queue.items.filter((item) => item.status === "failed" || item.status === "sending");
  return {
    running: waiting > 0,
    total: queue.items.length,
    sent: count("sent"),
    waiting,
    lastAt: waiting ? queue.items[queue.items.length - 1].sendAt : null,
    note: queue.note ?? "",
    problems: problems.map((item) => `${item.name || item.to}: ${item.note || "check Gmail Sent before resending"}`),
    createdAt: queue.createdAt,
  };
}
export type SendSummary = ReturnType<typeof summarize>;

import assert from "node:assert/strict";
import test from "node:test";
import { canStartSending, delaySeconds, dueItem, planTimes, summarize, type SendQueue } from "./send-queue";

const now = new Date("2026-12-16T15:00:00Z"); // Wednesday 10 AM Eastern

test("gaps are between 2 and 5 minutes and the first goes now", () => {
  for (const random of [() => 0, () => 0.999999]) {
    const times = planTimes(3, now, random).map((t) => new Date(t).getTime());
    assert.equal(times[0], now.getTime());
    for (const gap of [times[1] - times[0], times[2] - times[1]]) assert.ok(gap >= 120_000 && gap <= 300_000);
  }
});

test("sending only starts on weekdays during business hours", () => {
  assert.equal(canStartSending(now, "America/Toronto"), true);
  assert.equal(canStartSending(new Date("2026-12-16T12:00:00Z"), "America/Toronto"), false);
  assert.equal(canStartSending(new Date("2026-12-16T21:30:00Z"), "America/Toronto"), false);
  assert.equal(canStartSending(new Date("2026-12-19T15:00:00Z"), "America/Toronto"), false);
});

test("a message only sends its own waiting email from the current batch", () => {
  const item = (id: string, status: "waiting" | "sending", sendAt: string) => ({ id, name: id, to: `${id}@x.co`, subject: "s", body: "b", status, sendAt });
  const batch = now.toISOString();
  const queue: SendQueue = { createdAt: batch, items: [item("a", "sending", batch), item("b", "waiting", "2026-12-16T15:03:00Z")] };
  assert.equal(dueItem(queue, { batch, id: "b" }, now)?.id, "b");
  assert.equal(dueItem(queue, { batch, id: "a" }, now), null);
  assert.equal(dueItem(queue, { batch: "older", id: "b" }, now), null);
  assert.equal(dueItem(queue, { batch, id: "b" }, new Date("2026-12-17T15:00:00Z")), null);
  assert.equal(delaySeconds(queue.items[1], now), 180);
  assert.equal(summarize(queue, now).waiting, 1);
  assert.equal(summarize(queue, new Date("2026-12-17T15:00:00Z")).running, false);
});

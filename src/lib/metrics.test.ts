import assert from "node:assert/strict";
import test from "node:test";
import { inMetric, type MetricKey } from "./flow";

const blank = { liFlow: null, liConnectSentAt: null, liInterviewAskedAt: null, liRepliedAt: null, liBookedAt: null, emailFlow: null, emailSentAt: null, emailRepliedAt: null, emailBookedAt: null };
const person = (patch: Partial<Record<keyof typeof blank, string>>) => ({ ...blank, ...patch });
const zone = "America/Toronto";
const today = "2026-12-16";
const now = "2026-12-15T15:00:00Z";
const old = "2026-12-01T15:00:00Z";

test("weekly counts use the day each thing happened, totals keep everything", () => {
  const people = [
    person({ liFlow: "connect_sent", liConnectSentAt: old }),
    person({ liFlow: "interview_asked", liConnectSentAt: old, liInterviewAskedAt: now }),
    person({ liFlow: "replied", liConnectSentAt: now, liInterviewAskedAt: now, liRepliedAt: now }),
    person({ liFlow: "not_interested", liConnectSentAt: old, liRepliedAt: old }),
    person({ liFlow: "booked", liConnectSentAt: old, liRepliedAt: old, liBookedAt: now }),
  ];
  const count = (key: MetricKey, scope: "week" | "total") => people.filter((p) => inMetric(p, "linkedin", key, scope, today, zone)).length;
  assert.deepEqual([count("sent", "week"), count("sent", "total")], [1, 5]);
  assert.deepEqual([count("messaged", "week"), count("messaged", "total")], [2, 4]);
  assert.deepEqual([count("positive", "week"), count("positive", "total")], [1, 2]);
  assert.deepEqual([count("booked", "week"), count("booked", "total")], [1, 1]);
});

test("email counts a no as sent but not positive", () => {
  const no = person({ emailFlow: "not_interested", emailSentAt: now, emailRepliedAt: now });
  assert.equal(inMetric(no, "email", "sent", "week", today, zone), true);
  assert.equal(inMetric(no, "email", "positive", "total", today, zone), false);
});

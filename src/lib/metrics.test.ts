import assert from "node:assert/strict";
import test from "node:test";
import { positiveRate } from "./flow";

const person = (patch: Record<string, unknown>) => ({ liFlow: null, liInterviewAskedAt: null, liRepliedAt: null, emailFlow: null, emailSentAt: null, ...patch });

test("positive reply rate counts replies and bookings over people actually messaged", () => {
  const li = [
    person({ liFlow: "connect_sent" }),
    person({ liFlow: "interview_asked", liInterviewAskedAt: "2026-12-16" }),
    person({ liFlow: "replied", liRepliedAt: "2026-12-16" }),
    person({ liFlow: "not_interested", liRepliedAt: "2026-12-16" }),
    person({ liFlow: "booked" }),
  ];
  assert.deepEqual(positiveRate(li, "linkedin"), { positive: 2, of: 4, percent: 50 });
  const sentAt = "2026-12-16";
  const email = [person({ emailFlow: "sent", emailSentAt: sentAt }), person({ emailFlow: "booked", emailSentAt: sentAt }), person({ emailFlow: "not_interested", emailSentAt: sentAt }), person({})];
  assert.deepEqual(positiveRate(email, "email"), { positive: 1, of: 3, percent: 33 });
  assert.equal(positiveRate([], "email").percent, 0);
});

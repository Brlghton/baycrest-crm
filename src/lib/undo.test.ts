import assert from "node:assert/strict";
import { test } from "node:test";
import { inMetric } from "./flow";
import { liRewind, restore, snapshot } from "./undo";

const person = {
  liFlow: "interview_asked",
  liConnectSentAt: new Date("2026-12-16T15:00:00Z"),
  liInterviewAskedAt: new Date("2026-12-17T15:00:00Z"),
  liRepliedAt: null,
  liBookedAt: null,
  emailFlow: null,
  emailSentAt: null,
  emailRepliedAt: null,
  emailBookedAt: null,
};

test("moving back to Accepted takes the message out of the count", () => {
  const back = { ...person, ...liRewind("accepted"), liFlow: "accepted" };
  assert.equal(inMetric(back, "linkedin", "messaged", "total", "2026-12-17", "America/Toronto"), false);
  assert.equal(back.liConnectSentAt, person.liConnectSentAt);
});

test("a snapshot restores the same values, dates included", () => {
  const before = JSON.parse(JSON.stringify(snapshot(person, "linkedin")));
  const restored = restore(before, "linkedin");
  assert.deepEqual(restored.liInterviewAskedAt, person.liInterviewAskedAt);
  assert.equal(restored.liFlow, "interview_asked");
  assert.equal(restored.liRepliedAt, null);
});

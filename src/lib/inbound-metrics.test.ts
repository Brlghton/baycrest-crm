import test from "node:test";
import assert from "node:assert/strict";
import { day, report, stats, queue, nextCall, type Call, type Activity } from "./inbound-metrics";
const now = 100 * day;
const call = (over: Partial<Call> = {}): Call => ({
  id: "a",
  result: "booked",
  at: now - 1000,
  when: "",
  triage: true,
  closing: now - 500,
  attendance: "attended",
  ...over,
});
const lead = (calls: Call[] = [], over: Partial<Activity> = {}): Activity => ({
  created: now - day,
  status: "new",
  discovery: null,
  response: null,
  signed: false,
  calls,
  ...over,
});
test("rejection is contact, misses and wrong numbers are not, qualification is independent", () => {
  const rows = [
    lead([call({ result: "declined", triage: false, attendance: null })]),
    lead([
      call({ result: "wrong", triage: false, attendance: null }),
      call({ result: "missed", triage: false, attendance: null }),
    ]),
    lead([call({ result: "unqualified", attendance: null })]),
  ];
  assert.deepEqual(stats(rows).counts, [3, 2, 1, 0, 0, 0]);
  assert.equal(stats(rows).values[2], 2 / 3);
});
test("show rate counts resolved appointments, while funnel and signatures count unique leads", () => {
  const rows = [
    lead([call(), call({ attendance: "no_show" })], { signed: true }),
    lead([call({ attendance: "scheduled", closing: now + day })]),
    lead([call({ attendance: "rescheduled" })]),
    lead([call({ attendance: "cancelled" })]),
    lead([call({ attendance: null, triage: null, closing: null })]),
  ];
  const s = stats(rows);
  assert.deepEqual(s.counts, [5, 5, 4, 5, 1, 1]);
  assert.deepEqual(s.rates, [null, 1, 0.8, 1, 0.5, 1]);
  assert.equal(s.overall, 0.2);
  assert.equal(s.unknown, 1);
});
test("first response uses earliest attempt or explicit time and ignores unanswered records", () => {
  const l = lead([call(), call({ at: now - day + 5000 })]);
  assert.equal(stats([l, lead()]).values[1], 5000);
  assert.equal(stats([{ ...l, response: now - day + 1000 }]).values[1], 1000);
  assert.deepEqual(stats([]).values, [0, null, null, 0]);
  assert.equal(stats([]).overall, null);
});

function calendar(period: "Weekly" | "Monthly", current: string, ...dates: string[]) {
  return report(
    dates.map((t) => lead([], { created: Date.parse(t) })),
    period,
    Date.parse(current),
    "America/Toronto",
  );
}
test("weeks begin Monday at Toronto midnight and compare through the same local time across DST", () => {
  const r = calendar(
    "Weekly",
    "2026-03-09T14:00:00Z",
    "2026-03-09T03:59:59Z",
    "2026-03-09T04:00:00Z",
    "2026-03-09T14:00:01Z",
    "2026-03-02T15:00:00Z",
    "2026-03-02T15:00:01Z",
  );
  assert.deepEqual(
    r.rows.map((l) => l.created),
    [Date.parse("2026-03-09T04:00:00Z")],
  );
  assert.equal(r.previous.counts[0], 1);
});
test("Sunday belongs to the preceding Monday, including the fall clock change", () => {
  const r = calendar(
    "Weekly",
    "2026-11-02T04:59:59Z",
    "2026-10-26T04:00:00Z",
    "2026-11-01T05:30:00Z",
    "2026-11-01T06:30:00Z",
    "2026-11-02T05:00:00Z",
  );
  assert.equal(r.rows.length, 3);
});
test("months reset on the first in local time and compare across years", () => {
  const r = calendar(
    "Monthly",
    "2027-01-01T05:00:00Z",
    "2027-01-01T04:59:59Z",
    "2027-01-01T05:00:00Z",
    "2026-12-01T05:00:00Z",
    "2026-12-01T05:00:01Z",
  );
  assert.equal(r.rows.length, 1);
  assert.equal(r.previous.counts[0], 1);
});
test("shorter previous months include the final day without spilling into March", () => {
  const r = calendar(
    "Monthly",
    "2028-03-31T15:00:00Z",
    "2028-03-01T04:59:59Z",
    "2028-03-01T05:00:00Z",
    "2028-02-01T04:59:59Z",
  );
  assert.equal(r.previous.counts[0], 1);
  assert.equal(r.rows.length, 1);
});
test("queues separate untouched leads, follow-ups and actual upcoming meetings", () => {
  assert.equal(queue(lead(), now), "New");
  assert.equal(queue(lead([call({ result: "missed", attendance: null })]), now), "In progress");
  assert.equal(queue(lead([], { discovery: now + day }), now), "Upcoming calls");
  assert.equal(nextCall(lead([call({ closing: now + day, attendance: "scheduled" })]), now), now + day);
  assert.equal(nextCall(lead([call({ closing: now + day, attendance: "cancelled" })]), now), null);
  assert.equal(queue(lead([], { status: "not_a_fit" }), now), null);
  assert.equal(queue(lead([call()], { signed: true }), now), null);
});

test("a signed or disqualified lead stays out of the active queues even with a future discovery", () => {
  for (const fields of [{ signed: true }, { status: "not_a_fit" }]) {
    assert.equal(queue(lead([], { ...fields, discovery: now + day }), now), null);
  }
  assert.equal(queue(lead([], { response: now - 30000 }), now), "In progress");
  assert.equal(queue(lead([call({ attendance: "no_show" })]), now), "In progress");
});

test("closing outcome changes the work queue without erasing attendance", () => {
  for (const closingResult of [
    "Closed lost",
    "Not qualified",
    "Contract sent",
    "Follow-up needed",
  ] as const) {
    const row = lead([call({ closingResult })], { status: "booked" });
    assert.equal(
      queue(row, now),
      ["Closed lost", "Not qualified"].includes(closingResult) ? null : "In progress",
    );
    assert.deepEqual(stats([row]).counts, [1, 1, 1, 1, 1, 0]);
    assert.equal(queue({ ...row, signed: true }, now), null);
  }
});
test("a no-show preserves the booking and an explicit rebooking returns to upcoming", () => {
  const missed = call({ attendance: "no_show" });
  const rebooked = call({ id: "b", attendance: "scheduled", closing: now + day });
  assert.equal(queue(lead([missed]), now), "In progress");
  assert.equal(queue(lead([rebooked, missed]), now), "Upcoming calls");
  assert.deepEqual(stats([lead([rebooked, missed])]).counts, [1, 1, 1, 1, 0, 0]);
});

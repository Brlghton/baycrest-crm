import assert from "node:assert/strict";
import test from "node:test";
import { COLD_OUTCOME_LABEL, coldCallMetrics, countsAsDial, normalizeOutcome, weekOf } from "./cold-calls";

const TZ = "America/Toronto";

test("outcomes: Bad number replaces Wrong number, Closed is not a dial", () => {
  assert.equal(COLD_OUTCOME_LABEL.bad_number, "Bad number");
  assert.equal(normalizeOutcome("wrong_number"), "bad_number");
  assert.equal(normalizeOutcome("booked"), "booked");
  assert.equal(normalizeOutcome("not_called"), null);
  assert.equal(normalizeOutcome(null), null);
  assert.equal(countsAsDial("closed"), false);
  assert.equal(countsAsDial("no_answer"), true);
  assert.equal(countsAsDial("booked"), true);
});

test("Email requested is a normal dial, not a dead end", () => {
  assert.equal(COLD_OUTCOME_LABEL.email_requested, "Email requested");
  assert.equal(normalizeOutcome("email_requested"), "email_requested");
  assert.equal(countsAsDial("email_requested"), true);
  const m = coldCallMetrics(
    [
      { id: "a", outcome: "email_requested", bookedAt: null, closedAt: null },
      { id: "b", outcome: "email_requested", bookedAt: null, closedAt: null },
      { id: "c", outcome: "no_answer", bookedAt: null, closedAt: null },
    ],
    [{ leadId: "a", occurredAt: new Date() }],
    new Date(),
    TZ,
  );
  assert.equal(m.emailRequested, 2);
  assert.equal(m.outcomeCounts.no_answer, 1);
  assert.equal(m.leadsLeft, 0);
});

test("weeks start on Monday", () => {
  assert.equal(weekOf("2026-11-25"), "2026-11-23"); // Wed
  assert.equal(weekOf("2026-11-29"), "2026-11-23"); // Sun
  assert.equal(weekOf("2026-11-30"), "2026-11-30"); // Mon
});

test("metrics count from leads and dials", () => {
  const now = new Date("2026-11-25T22:00:00Z"); // Wed 5 p.m. Toronto
  const leads = [
    { id: "a", outcome: null, bookedAt: null, closedAt: null },
    { id: "b", outcome: null, bookedAt: null, closedAt: null },
    { id: "c", outcome: "no_answer", bookedAt: null, closedAt: null },
    { id: "d", outcome: "not_interested", bookedAt: null, closedAt: null },
    { id: "e", outcome: "booked", bookedAt: new Date("2026-11-24T15:00:00Z"), closedAt: null },
    { id: "f", outcome: "closed", bookedAt: new Date("2026-11-17T15:00:00Z"), closedAt: new Date("2026-11-20T15:00:00Z") },
  ];
  const dials = [
    { leadId: "c", occurredAt: new Date("2026-11-25T14:00:00Z") }, // today
    { leadId: "c", occurredAt: new Date("2026-11-25T21:00:00Z") }, // today
    { leadId: "e", occurredAt: new Date("2026-11-24T14:00:00Z") }, // this week
    { leadId: "d", occurredAt: new Date("2026-11-18T14:00:00Z") }, // last week
    { leadId: "f", occurredAt: new Date("2026-11-17T14:00:00Z") },
    { leadId: "f", occurredAt: new Date("2026-11-17T15:00:00Z") },
    { leadId: "c", occurredAt: new Date("2026-11-26T04:30:00Z") }, // 11:30 p.m. Wed Toronto = today
    { leadId: "d", occurredAt: new Date("2026-11-16T14:00:00Z") },
  ];
  const m = coldCallMetrics(leads, dials, now, TZ);
  assert.equal(m.dialsToday, 3);
  assert.equal(m.dialsThisWeek, 4);
  assert.equal(m.dialsTotal, 8);
  assert.equal(m.booked, 2);
  assert.equal(m.closed, 1);
  assert.equal(m.leadsLeft, 2);
  assert.equal(m.leadsDialed, 4);
  assert.equal(m.bookingRate, 0.5);
  assert.equal(m.dialsPerBooking, 4);
  assert.equal(m.closeRate, 0.5);
  assert.equal(m.weeks.length, 8);
  assert.deepEqual(m.weeks.at(-1), { week: "2026-11-23", dials: 4, booked: 1 });
  assert.deepEqual(m.weeks.at(-2), { week: "2026-11-16", dials: 4, booked: 1 });
});

test("a lead with a cleared outcome still counts as called once dialed", () => {
  const m = coldCallMetrics(
    [{ id: "a", outcome: null, bookedAt: null, closedAt: null }],
    [{ leadId: "a", occurredAt: new Date() }],
    new Date(),
    TZ,
  );
  assert.equal(m.leadsLeft, 0);
  assert.equal(m.leadsDialed, 1);
});

test("rates are empty before there's data", () => {
  const m = coldCallMetrics([{ id: "a", outcome: null, bookedAt: null, closedAt: null }], [], new Date(), TZ);
  assert.equal(m.bookingRate, null);
  assert.equal(m.dialsPerBooking, null);
  assert.equal(m.leadsLeft, 1);
});

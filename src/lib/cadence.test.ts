import assert from "node:assert/strict";
import test from "node:test";
import {
  SEQUENCE,
  addBusinessDays,
  dueAction,
  isBusinessDay,
  nextAction,
  primaryOf,
  stepLabel,
  upcomingAction,
  usHolidays,
} from "./cadence";

const TZ = "America/Toronto";

// Mon Apr 6 2026, 11 a.m. Toronto
const person = {
  step: "loom_sent" as string | null,
  stepChangedAt: new Date("2026-04-06T15:00:00Z") as Date | null,
  outcome: null as string | null,
  primaryChannel: "linkedin" as string | null,
  linkedinStatus: "connected" as string | null,
};

function at(key: string, when: string, primaryChannel: string | null = "linkedin") {
  return { ...person, step: key, stepChangedAt: new Date(when), primaryChannel };
}

test("sequence is Loom day 0, follow-up 1, call 2, message 3, call 5, message 6, call 8", () => {
  assert.deepEqual(
    SEQUENCE.map((s) => [s.key, s.day]),
    [
      ["loom_sent", 0],
      ["follow_up_1", 1],
      ["call_1", 2],
      ["follow_up_2", 3],
      ["call_2", 5],
      ["follow_up_3", 6],
      ["call_3", 8],
    ],
  );
});

test("labels follow the Primary method", () => {
  assert.deepEqual(
    SEQUENCE.map((s) => stepLabel(s.key, "linkedin")),
    ["Loom sent", "Follow-up sent", "Call 1", "Email sent", "Call 2", "Email follow-up", "Call 3"],
  );
  assert.deepEqual(
    SEQUENCE.map((s) => stepLabel(s.key, "email")),
    ["Loom sent", "Follow-up sent", "Call 1", "Follow-up 2 sent", "Call 2", "Follow-up 3 sent", "Call 3"],
  );
  assert.equal(stepLabel("dead_lead", "email"), "Dead lead");
  assert.equal(stepLabel(null, "email"), "");
});

test("no step, or Dead lead, has nothing next", () => {
  for (const key of [null, "dead_lead", "not_contacted", "replied"]) {
    assert.equal(nextAction({ ...person, step: key }, "2026-04-06", TZ), null, String(key));
  }
});

test("Loom sent on LinkedIn: follow-up on LinkedIn the next business day", () => {
  const next = nextAction(person, "2026-04-06", TZ);
  assert.equal(next?.step, "follow_up_1");
  assert.equal(next?.kind, "message");
  assert.equal(next?.channel, "linkedin");
  assert.equal(next?.dueDate, "2026-04-07");
  assert.equal(next?.state, "upcoming");
  assert.equal(dueAction(person, "2026-04-06", TZ), null);
  assert.equal(dueAction(person, "2026-04-07", TZ)?.state, "due");
  assert.equal(dueAction(person, "2026-04-08", TZ)?.state, "overdue");
});

test("Email primary: every message goes by email, same days", () => {
  const email = { ...person, primaryChannel: "email" };
  assert.equal(nextAction(email, "2026-04-06", TZ)?.channel, "email");
  assert.equal(nextAction(at("call_1", "2026-04-08T15:00:00Z", "email"), "2026-04-08", TZ)?.label, "Follow-up 2");
  assert.equal(nextAction(at("call_2", "2026-04-13T15:00:00Z", "email"), "2026-04-13", TZ)?.label, "Follow-up 3");
  assert.equal(nextAction(at("call_2", "2026-04-13T15:00:00Z", "email"), "2026-04-13", TZ)?.channel, "email");
});

test("LinkedIn primary: messages 2 and 3 are emails", () => {
  const second = nextAction(at("call_1", "2026-04-08T15:00:00Z"), "2026-04-08", TZ);
  assert.equal(second?.label, "Email");
  assert.equal(second?.channel, "email");
  assert.equal(nextAction(at("call_2", "2026-04-13T15:00:00Z"), "2026-04-13", TZ)?.channel, "email");
});

test("switching Primary keeps the step and its due date", () => {
  const li = nextAction(at("call_1", "2026-04-08T15:00:00Z", "linkedin"), "2026-04-08", TZ);
  const em = nextAction(at("call_1", "2026-04-08T15:00:00Z", "email"), "2026-04-08", TZ);
  assert.equal(li?.step, em?.step);
  assert.equal(li?.dueDate, em?.dueDate);
});

test("no Primary picked: LinkedIn if connected, else email", () => {
  assert.equal(primaryOf({ primaryChannel: null, linkedinStatus: "connected" }), "linkedin");
  assert.equal(primaryOf({ primaryChannel: null, linkedinStatus: "invite_sent" }), "email");
  assert.equal(primaryOf({ primaryChannel: "email", linkedinStatus: "connected" }), "email");
});

test("each step leads to the next with the right gap", () => {
  const expect: Array<[string, string, string, string, number | null]> = [
    // step, changed (Toronto weekday), next step, due date, call number
    ["follow_up_1", "2026-04-07T15:00:00Z", "call_1", "2026-04-08", 1],
    ["call_1", "2026-04-08T15:00:00Z", "follow_up_2", "2026-04-09", null],
    ["follow_up_2", "2026-04-09T15:00:00Z", "call_2", "2026-04-13", 2], // Thu + 2 business days = Mon
    ["call_2", "2026-04-13T15:00:00Z", "follow_up_3", "2026-04-14", null],
    ["follow_up_3", "2026-04-14T15:00:00Z", "call_3", "2026-04-16", 3],
  ];
  for (const [key, when, step, due, call] of expect) {
    const next = nextAction(at(key, when), "2026-04-01", TZ);
    assert.equal(next?.step, step, key);
    assert.equal(next?.dueDate, due, key);
    assert.equal(next?.callNumber, call, key);
  }
});

test("Call 3 ends the sequence", () => {
  assert.equal(nextAction(at("call_3", "2026-04-16T15:00:00Z"), "2026-04-20", TZ), null);
});

test("a late step pushes the rest back", () => {
  // Call 1 logged a day late on Fri -> email due Mon
  const next = nextAction(at("call_1", "2026-04-10T15:00:00Z"), "2026-04-10", TZ);
  assert.equal(next?.dueDate, "2026-04-13");
});

test("real replies stop the sequence, No reply keeps it going", () => {
  for (const outcome of ["positive_reply", "negative_reply", "booked", "closed"]) {
    assert.equal(nextAction({ ...person, outcome }, "2026-04-07", TZ), null, outcome);
  }
  assert.equal(nextAction({ ...person, outcome: "no_reply" }, "2026-04-07", TZ)?.step, "follow_up_1");
});

test("the day is taken in the app time zone", () => {
  // 11:30 p.m. Toronto on Mon = 04:30 UTC Tue
  const late = at("loom_sent", "2026-04-07T03:30:00Z");
  assert.equal(nextAction(late, "2026-04-06", TZ)?.dueDate, "2026-04-07");
});

test("weekends are skipped", () => {
  assert.equal(addBusinessDays("2026-04-10", 1), "2026-04-13"); // Fri -> Mon
  assert.equal(addBusinessDays("2026-04-11", 1), "2026-04-13"); // Sat -> Mon
  // Loom sent on Saturday -> follow-up Monday
  assert.equal(nextAction(at("loom_sent", "2026-04-11T15:00:00Z"), "2026-04-11", TZ)?.dueDate, "2026-04-13");
});

test("U.S. holidays: Thanksgiving week 2026", () => {
  const days = usHolidays(2026);
  assert.ok(days.has("2026-11-26")); // Thanksgiving
  assert.ok(days.has("2026-11-27")); // Friday after
  assert.ok(days.has("2026-12-25"));
  assert.ok(days.has("2026-09-07")); // Labor Day
  assert.ok(days.has("2026-05-25")); // Memorial Day
  assert.ok(days.has("2026-07-03")); // July 4 is a Saturday, observed Friday
  assert.equal(isBusinessDay("2026-11-26"), false);
  // Call 1 done Wed Nov 25 -> email Mon Nov 30
  assert.equal(nextAction(at("call_1", "2026-11-25T20:00:00Z"), "2026-11-25", TZ)?.dueDate, "2026-11-30");
});

test("New Year's on a Saturday is observed the Friday before", () => {
  // Jan 1 2028 is a Saturday
  assert.equal(isBusinessDay("2027-12-31"), false);
});

test("next 2 days means the next 2 business days", () => {
  // Loom on Thu Apr 9 -> follow-up Fri Apr 10. Seen from Thu: upcoming.
  const loom = at("loom_sent", "2026-04-09T15:00:00Z");
  assert.equal(upcomingAction(loom, "2026-04-09", TZ)?.dueDate, "2026-04-10");
  // Email sent Fri Apr 10 -> Call 2 Tue Apr 14. Seen from Fri: Mon + Tue are the next 2 business days.
  const email = at("follow_up_2", "2026-04-10T15:00:00Z");
  assert.equal(upcomingAction(email, "2026-04-10", TZ)?.dueDate, "2026-04-14");
  // ...but not from Thu Apr 9 (window ends Mon)
  assert.equal(upcomingAction(email, "2026-04-09", TZ), null);
  // Something due today is not upcoming
  assert.equal(upcomingAction(loom, "2026-04-10", TZ), null);
});

test("the next step carries a short name", () => {
  assert.equal(nextAction(person, "2026-04-06", TZ)?.label, "Follow-up");
  assert.equal(nextAction(at("call_1", "2026-04-08T15:00:00Z"), "2026-04-08", TZ)?.label, "Email");
});

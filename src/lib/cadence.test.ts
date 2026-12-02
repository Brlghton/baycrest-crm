import assert from "node:assert/strict";
import test from "node:test";
import {
  DEAD_LEAD,
  PLANS,
  pathwayOf,
  stepChannel,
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

const EMAIL_ONLY = { email: "a@firm.example", linkedinUrl: null as string | null };
const BOTH = { email: "a@firm.example", linkedinUrl: "https://www.linkedin.com/in/a" };
const LI_ONLY = { email: null as string | null, linkedinUrl: "https://www.linkedin.com/in/a" };

/** A person on the email pathway, Loom sent Mon Apr 6, whose current step was done on `when`. */
function em(key: string | null, when: string, extra: object = {}) {
  return { ...person, ...EMAIL_ONLY, primaryChannel: "email", linkedinStatus: "not_connected", loomSentAt: new Date("2026-04-06T15:00:00Z"), step: key, stepChangedAt: new Date(when), ...extra };
}
function li(key: string | null, when: string, extra: object = {}) {
  return { ...person, ...BOTH, primaryChannel: "linkedin", loomSentAt: new Date("2026-04-06T15:00:00Z"), step: key, stepChangedAt: new Date(when), ...extra };
}

test("email pathway: Loom day 0, follow-ups on days 2, 5, 9, 12, dead on day 15", () => {
  assert.deepEqual(
    PLANS.email.map((s) => [s.key, s.day, s.channel]),
    [
      ["loom_sent", 0, "email"],
      ["follow_up_1", 2, "email"],
      ["follow_up_2", 5, "email"],
      ["follow_up_3", 9, "email"],
      ["follow_up_4", 12, "email"],
      [DEAD_LEAD, 15, "email"],
    ],
  );
});

test("LinkedIn pathway: LinkedIn, LinkedIn, email, LinkedIn, email, email, dead on day 15", () => {
  assert.deepEqual(
    PLANS.linkedin_email.map((s) => [s.key, s.day, s.channel]),
    [
      ["loom_sent", 0, "linkedin"],
      ["follow_up_1", 2, "linkedin"],
      ["follow_up_2", 4, "email"],
      ["follow_up_3", 7, "linkedin"],
      ["follow_up_4", 10, "email"],
      ["follow_up_5", 13, "email"],
      [DEAD_LEAD, 15, "email"],
    ],
  );
});

test("LinkedIn only: same days, every step on LinkedIn", () => {
  assert.deepEqual(
    PLANS.linkedin_only.map((s) => [s.key, s.day]),
    PLANS.linkedin_email.map((s) => [s.key, s.day]),
  );
  assert.ok(PLANS.linkedin_only.filter((s) => s.kind !== "close").every((s) => s.channel === "linkedin"));
});

test("no plan has a call step", () => {
  for (const plan of Object.values(PLANS)) {
    for (const step of plan) {
      assert.ok(!/call/i.test(step.key + step.label + step.short + step.action), step.key);
    }
  }
});

test("the pathway comes from Primary and from which contact details exist", () => {
  assert.equal(pathwayOf({ primaryChannel: "email", linkedinStatus: "not_connected", ...BOTH }), "email");
  assert.equal(pathwayOf({ primaryChannel: "email", linkedinStatus: "not_connected", ...EMAIL_ONLY }), "email");
  assert.equal(pathwayOf({ primaryChannel: "linkedin", linkedinStatus: "connected", ...BOTH }), "linkedin_email");
  assert.equal(pathwayOf({ primaryChannel: "linkedin", linkedinStatus: "invite_sent", ...LI_ONLY }), "linkedin_only");
  assert.equal(pathwayOf({ primaryChannel: "email", linkedinStatus: "invite_sent", ...LI_ONLY }), "linkedin_only");
  // Fields not passed: assume both exist.
  assert.equal(pathwayOf({ primaryChannel: "linkedin", linkedinStatus: "connected" }), "linkedin_email");
});

test("labels follow the pathway", () => {
  assert.deepEqual(
    PLANS.email.map((s) => stepLabel(s.key, "email")),
    ["Loom sent (Email)", "Email follow-up 1", "Email follow-up 2", "Email follow-up 3", "Email follow-up 4", "Dead lead"],
  );
  assert.deepEqual(
    PLANS.linkedin_email.map((s) => stepLabel(s.key, "linkedin_email")),
    ["Loom sent (LinkedIn)", "LinkedIn follow-up 1", "Email Loom sent", "LinkedIn follow-up 2", "Email follow-up 1", "Email follow-up 2", "Dead lead"],
  );
  assert.equal(stepLabel("dead_lead", "email"), "Dead lead");
  assert.equal(stepLabel(null, "email"), "");
  // Rows saved before calls were removed read as the follow-up they were on.
  assert.equal(stepLabel("call_1", "email"), "Email follow-up 1");
});

test("no step, or Dead lead, has nothing next", () => {
  for (const key of [null, "dead_lead", "not_contacted", "replied"]) {
    assert.equal(nextAction({ ...person, step: key }, "2026-04-06", TZ), null, String(key));
  }
});

test("email pathway: each step leads to the next on the day counted from the Loom", () => {
  // Loom Mon Apr 6 = day 0. Days 2, 5, 9, 12, 15 = Apr 8, 13, 17, 22, 27.
  const expect: Array<[string, string, string]> = [
    ["loom_sent", "follow_up_1", "2026-04-08"],
    ["follow_up_1", "follow_up_2", "2026-04-13"],
    ["follow_up_2", "follow_up_3", "2026-04-17"],
    ["follow_up_3", "follow_up_4", "2026-04-22"],
    ["follow_up_4", DEAD_LEAD, "2026-04-27"],
  ];
  for (const [key, step, due] of expect) {
    const next = nextAction(em(key, "2026-04-06T15:00:00Z"), "2026-04-01", TZ);
    assert.equal(next?.step, step, key);
    assert.equal(next?.dueDate, due, key);
    assert.equal(next?.pathway, "email");
    assert.equal(next?.channel, "email");
  }
  assert.equal(nextAction(em(DEAD_LEAD, "2026-04-27T15:00:00Z"), "2026-04-28", TZ), null);
});

test("LinkedIn pathway: steps, channels and days counted from the Loom", () => {
  // Days 2, 4, 7, 10, 13, 15 = Apr 8, 10, 15, 20, 23, 27.
  const expect: Array<[string, string, string, string, string]> = [
    ["loom_sent", "follow_up_1", "linkedin", "2026-04-08", "LinkedIn follow-up 1"],
    ["follow_up_1", "follow_up_2", "email", "2026-04-10", "Email Loom"],
    ["follow_up_2", "follow_up_3", "linkedin", "2026-04-15", "LinkedIn follow-up 2"],
    ["follow_up_3", "follow_up_4", "email", "2026-04-20", "Email follow-up 1"],
    ["follow_up_4", "follow_up_5", "email", "2026-04-23", "Email follow-up 2"],
    ["follow_up_5", DEAD_LEAD, "email", "2026-04-27", "Double check"],
  ];
  for (const [key, step, channel, due, label] of expect) {
    const next = nextAction(li(key, "2026-04-06T15:00:00Z"), "2026-04-01", TZ);
    assert.equal(next?.step, step, key);
    assert.equal(next?.channel, channel, key);
    assert.equal(next?.dueDate, due, key);
    assert.equal(next?.label, label, key);
    assert.equal(next?.pathway, "linkedin_email");
  }
});

test("LinkedIn only: every step is on LinkedIn, same days", () => {
  const person = li("follow_up_1", "2026-04-08T15:00:00Z", { ...LI_ONLY });
  const next = nextAction(person, "2026-04-08", TZ);
  assert.equal(next?.pathway, "linkedin_only");
  assert.equal(next?.step, "follow_up_2");
  assert.equal(next?.channel, "linkedin");
  assert.equal(next?.dueDate, "2026-04-10");
  assert.equal(stepChannel("follow_up_4", { primaryChannel: "linkedin", linkedinStatus: "connected", ...LI_ONLY }), "linkedin");
});

test("Loom sent on LinkedIn: follow-up on LinkedIn on day 2", () => {
  const next = nextAction(li("loom_sent", "2026-04-06T15:00:00Z"), "2026-04-06", TZ);
  assert.equal(next?.step, "follow_up_1");
  assert.equal(next?.kind, "message");
  assert.equal(next?.channel, "linkedin");
  assert.equal(next?.dueDate, "2026-04-08");
  assert.equal(next?.state, "upcoming");
  const loom = li("loom_sent", "2026-04-06T15:00:00Z");
  assert.equal(dueAction(loom, "2026-04-07", TZ), null);
  assert.equal(dueAction(loom, "2026-04-08", TZ)?.state, "due");
  assert.equal(dueAction(loom, "2026-04-09", TZ)?.state, "overdue");
});

test("old call steps read as the follow-up they were on, and never come back", () => {
  const old = nextAction(em("call_1", "2026-04-07T15:00:00Z"), "2026-04-07", TZ);
  assert.equal(old?.step, "follow_up_2");
  assert.equal(old?.kind, "message");
  const oldLi = nextAction(li("call_2", "2026-04-09T15:00:00Z"), "2026-04-09", TZ);
  assert.equal(oldLi?.step, "follow_up_3");
});

test("someone behind sees one step at a time, a day apart", () => {
  // Loom Apr 6, follow-up 1 done late on Fri Apr 17. Follow-up 2 (day 5) and 3 (day 9) are both past,
  // but only follow-up 2 shows, and not until Mon Apr 20.
  const late = em("follow_up_1", "2026-04-17T15:00:00Z");
  const next = nextAction(late, "2026-04-17", TZ);
  assert.equal(next?.step, "follow_up_2");
  assert.equal(next?.dueDate, "2026-04-20");
  assert.equal(next?.state, "upcoming");
  assert.equal(dueAction(late, "2026-04-20", TZ)?.step, "follow_up_2");
});

test("a step already done early is not repeated: the next one waits for its day", () => {
  // Follow-up 1 sent on day 1 (Apr 7). Follow-up 2 is still day 5.
  assert.equal(nextAction(em("follow_up_1", "2026-04-07T15:00:00Z"), "2026-04-07", TZ)?.dueDate, "2026-04-13");
});

test("without a Loom date the step-change date is the anchor", () => {
  const p = em("loom_sent", "2026-04-06T15:00:00Z", { loomSentAt: null });
  assert.equal(nextAction(p, "2026-04-06", TZ)?.dueDate, "2026-04-08");
});

test("no Primary picked: LinkedIn if connected, else email", () => {
  assert.equal(primaryOf({ primaryChannel: null, linkedinStatus: "connected" }), "linkedin");
  assert.equal(primaryOf({ primaryChannel: null, linkedinStatus: "invite_sent" }), "email");
  assert.equal(primaryOf({ primaryChannel: "email", linkedinStatus: "connected" }), "email");
});

test("real replies stop the sequence, No reply keeps it going", () => {
  for (const outcome of ["positive_reply", "negative_reply", "booked", "closed"]) {
    assert.equal(nextAction({ ...li("loom_sent", "2026-04-06T15:00:00Z"), outcome }, "2026-04-07", TZ), null, outcome);
  }
  assert.equal(nextAction({ ...li("loom_sent", "2026-04-06T15:00:00Z"), outcome: "no_reply" }, "2026-04-07", TZ)?.step, "follow_up_1");
  assert.equal(nextAction({ ...li("loom_sent", "2026-04-06T15:00:00Z"), outcome: "neutral_reply" }, "2026-04-07", TZ)?.step, "follow_up_1");
});

test("the day is taken in the app time zone", () => {
  // 11:30 p.m. Toronto on Mon = 04:30 UTC Tue. Day 0 is Monday, so day 2 is Wednesday.
  const late = li("loom_sent", "2026-04-07T03:30:00Z", { loomSentAt: new Date("2026-04-07T03:30:00Z") });
  assert.equal(nextAction(late, "2026-04-06", TZ)?.dueDate, "2026-04-08");
});

test("weekends are skipped", () => {
  assert.equal(addBusinessDays("2026-04-10", 1), "2026-04-13"); // Fri -> Mon
  assert.equal(addBusinessDays("2026-04-11", 1), "2026-04-13"); // Sat -> Mon
  // Loom sent on Friday -> day 2 is Tuesday
  const fri = li("loom_sent", "2026-04-10T15:00:00Z", { loomSentAt: new Date("2026-04-10T15:00:00Z") });
  assert.equal(nextAction(fri, "2026-04-10", TZ)?.dueDate, "2026-04-14");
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
  // Loom Mon Nov 23, day 7 skips Thanksgiving and the Friday after: Fri Dec 4
  const loom = { ...li("follow_up_2", "2026-11-23T20:00:00Z"), loomSentAt: new Date("2026-11-23T20:00:00Z") };
  assert.equal(nextAction(loom, "2026-11-23", TZ)?.dueDate, "2026-12-04");
});

test("New Year's on a Saturday is observed the Friday before", () => {
  // Jan 1 2028 is a Saturday
  assert.equal(isBusinessDay("2027-12-31"), false);
});

test("next 2 days means the next 2 business days", () => {
  // Loom on Thu Apr 9 -> day 2 is Mon Apr 13. Seen from Thu: Fri + Mon are the next 2 business days.
  const loom = li("loom_sent", "2026-04-09T15:00:00Z", { loomSentAt: new Date("2026-04-09T15:00:00Z") });
  assert.equal(upcomingAction(loom, "2026-04-09", TZ)?.dueDate, "2026-04-13");
  // ...but not from Wed Apr 8 (window ends Fri)
  assert.equal(upcomingAction(loom, "2026-04-08", TZ), null);
  // Something due today is not upcoming
  assert.equal(upcomingAction(loom, "2026-04-13", TZ), null);
});

test("the next step carries a short name", () => {
  assert.equal(nextAction(li("loom_sent", "2026-04-06T15:00:00Z"), "2026-04-06", TZ)?.label, "LinkedIn follow-up 1");
  assert.equal(nextAction(em("loom_sent", "2026-04-06T15:00:00Z"), "2026-04-06", TZ)?.label, "Email follow-up 1");
});

test("what-to-do text never repeats for different touchpoints", () => {
  for (const pathway of ["email", "linkedin_email", "linkedin_only"] as const) {
    const actions = PLANS[pathway].map((s) => s.action);
    assert.equal(new Set(actions).size, actions.length, pathway);
  }
});

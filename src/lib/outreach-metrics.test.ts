import assert from "node:assert/strict";
import test from "node:test";
import { averageWatchPercent, averageWatchSeconds, formatCompletion, formatWatchTime, latestLoomSync, loomDate, outreachTotals, outreachWeekCounts, personHasLoom, personWasContacted, weekStart } from "./outreach-metrics";

const TZ = "America/Toronto";

test("Looms sent counts unique people past Loom sent, even with a missing touch event", () => {
  const people = [
    { loomSentAt: "2026-11-20T15:00:00Z", step: "loom_sent" },
    { loomSentAt: "2026-11-20T16:00:00Z", step: "follow_up_1" },
    { loomSentAt: "2026-11-21T15:00:00Z", step: "call_1" },
    { loomSentAt: "2026-11-21T16:00:00Z", step: "follow_up_2" },
    // Jumped straight to a later step: no loomSentAt and no loom_sent event.
    { loomSentAt: null, step: "follow_up_1", stepChangedAt: "2026-11-24T15:00:00Z" },
    { loomSentAt: null, step: null },
    { loomSentAt: null, step: "dead_lead" },
  ];

  const events = [
    { kind: "loom_sent", occurredAt: "2026-11-20T15:00:00Z" },
    { kind: "loom_sent", occurredAt: "2026-11-20T16:00:00Z" },
    { kind: "loom_sent", occurredAt: "2026-11-21T15:00:00Z" },
    { kind: "loom_sent", occurredAt: "2026-11-21T16:00:00Z" },
  ];

  assert.equal(people.filter(personHasLoom).length, 5);
  assert.equal(outreachTotals(people, events).loom_sent, 5);
  assert.equal(outreachTotals(people, events).contacted, 5);
});

test("Looms made counts checked people and does not change Looms sent", () => {
  const people = [
    { loomSentAt: "2026-11-20T15:00:00Z", step: "loom_sent", loomMade: true },
    { loomSentAt: "2026-11-20T16:00:00Z", step: "follow_up_1", loomMade: false },
    { loomSentAt: null, step: null, loomMade: true },
    { loomSentAt: null, step: null },
  ];
  const totals = outreachTotals(people, []);
  assert.equal(totals.loom_made, 2);
  assert.equal(totals.loom_sent, 2);
});

test("unchecked or missing Loom Made does not count as Looms made", () => {
  assert.equal(outreachTotals([{ loomMade: false }, { loomMade: null }, {}], []).loom_made, 0);
});

test("a Loom date or a later Follow-up step both count; dead lead without a Loom does not", () => {
  assert.equal(personHasLoom({ loomSentAt: "2026-11-20T15:00:00Z", step: null }), true);
  assert.equal(personHasLoom({ loomSentAt: null, step: "call_3" }), true);
  assert.equal(personHasLoom({ loomSentAt: null, step: "dead_lead" }), false);
  assert.equal(personHasLoom({ loomSentAt: "2026-11-20T15:00:00Z", step: "dead_lead" }), true);
  assert.equal(personHasLoom({ loomSentAt: "", step: null }), false);
});

test("Contacted counts only people reached by a Loom, a follow-up message, or a call", () => {
  assert.equal(personWasContacted({ contactedAt: "2026-11-01T15:00:00Z" }), false);
  assert.equal(personWasContacted({ linkedinStatus: "invite_sent" }), false);
  assert.equal(personWasContacted({ linkedinStatus: "connected", contactedAt: "2026-11-01T15:00:00Z" }), false);
  assert.equal(personWasContacted({ loomSentAt: "2026-11-20T15:00:00Z" }), true);
  assert.equal(personWasContacted({ step: "follow_up_2" }), true);
  assert.equal(personWasContacted({ calledAt: "2026-11-21T15:00:00Z" }), true);
  const people = [
    { id: "a", contactedAt: "2026-11-01T15:00:00Z", linkedinStatus: "invite_sent" },
    { id: "b", contactedAt: null, linkedinStatus: "connected" },
    { id: "c", loomSentAt: "2026-11-20T15:00:00Z", step: "loom_sent" },
    { id: "d", contactedAt: "2026-11-02T15:00:00Z" },
    { id: "e" },
  ];
  const events = [
    { prospectId: "a", kind: "contacted", occurredAt: "2026-11-01T15:00:00Z" },
    { prospectId: "d", kind: "call", occurredAt: "2026-11-03T15:00:00Z" },
    { prospectId: "e", kind: "follow_up", occurredAt: "2026-11-04T15:00:00Z" },
  ];
  assert.equal(outreachTotals(people, events).contacted, 3);
});

test("weekly Contacted uses the first reach date and matches the total", () => {
  const people = [
    { id: "a", contactedAt: "2026-11-17T15:00:00Z", loomSentAt: "2026-11-24T15:00:00Z", step: "loom_sent" },
    { id: "b", contactedAt: "2026-11-17T15:00:00Z", linkedinStatus: "invite_sent" },
    { id: "c" },
  ];
  const events = [{ prospectId: "c", kind: "call", occurredAt: "2026-11-25T15:00:00Z" }];
  const week = weekStart("2026-11-24T15:00:00Z", TZ);
  assert.equal(outreachWeekCounts(people, events, week, TZ).contacted, 2);
  assert.equal(outreachWeekCounts(people, events, weekStart("2026-11-17T15:00:00Z", TZ), TZ).contacted, 0);
  assert.equal(outreachTotals(people, events).contacted, 2);
});

test("weekly Looms uses the person's Loom date, or the step-change date when the Loom date is missing", () => {
  const people = [
    { loomSentAt: "2026-11-24T15:00:00Z", step: "loom_sent" },
    { loomSentAt: null, step: "follow_up_1", stepChangedAt: "2026-11-25T15:00:00Z" },
  ];
  const week = weekStart("2026-11-24T15:00:00Z", TZ);
  const counts = outreachWeekCounts(people, [], week, TZ);
  assert.equal(counts.loom_sent, 2);
  assert.equal(loomDate(people[1])?.toISOString(), "2026-11-25T15:00:00.000Z");
  assert.equal(outreachWeekCounts(people, [], weekStart("2026-11-16T15:00:00Z", TZ), TZ).loom_sent, 0);
});

test("Looms viewed counts only sent Looms with a recorded view and ignores the rest", () => {
  const people = [
    { loomSentAt: "2026-11-20T15:00:00Z", step: "loom_sent", loomViews: 1, loomWatchPercent: 35 },
    { loomSentAt: "2026-11-20T16:00:00Z", step: "follow_up_1", loomViews: 0 },
    { loomSentAt: null, step: null, loomViews: 3, loomWatchPercent: 80 },
    { loomSentAt: "2026-11-21T15:00:00Z", step: "loom_sent", loomLastViewedAt: "2026-11-22T15:00:00Z" },
  ];
  const totals = outreachTotals(people, []);
  assert.equal(totals.loom_sent, 3);
  assert.equal(totals.loom_viewed, 2);
});

test("average completion uses viewed Looms only and is null when none have a percent", () => {
  const viewed = [
    { loomSentAt: "2026-11-20T15:00:00Z", step: "loom_sent", loomViews: 1, loomWatchPercent: 35 },
    { loomSentAt: "2026-11-20T16:00:00Z", step: "loom_sent", loomViews: 1, loomWatchPercent: 45 },
    { loomSentAt: "2026-11-21T15:00:00Z", step: "loom_sent", loomViews: 0 },
  ];
  assert.equal(averageWatchPercent(viewed), 40);
  assert.equal(formatCompletion(averageWatchPercent(viewed)), "40% of video");
  assert.equal(averageWatchPercent([{ loomSentAt: "2026-11-20T15:00:00Z", step: "loom_sent", loomViews: 1 }]), null);
  assert.equal(formatCompletion(null), null);
});

test("average watch seconds is only computed from viewed Looms that have a time", () => {
  const people = [
    { loomSentAt: "2026-11-20T15:00:00Z", step: "loom_sent", loomViews: 1, loomWatchPercent: 50, loomWatchSeconds: 60 },
    { loomSentAt: "2026-11-20T16:00:00Z", step: "loom_sent", loomViews: 1, loomWatchPercent: 50, loomWatchSeconds: 120 },
    { loomSentAt: "2026-11-21T15:00:00Z", step: "loom_sent", loomViews: 1, loomWatchPercent: 20 },
  ];
  assert.equal(averageWatchSeconds(people), 90);
  assert.equal(formatWatchTime(90), "1:30");
  assert.equal(formatWatchTime(8), "0:08");
  assert.equal(averageWatchSeconds(people.filter((person) => person.loomWatchSeconds == null)), null);
});

test("latest sync is the most recent loom_stats_synced_at, or null when none exist", () => {
  assert.equal(latestLoomSync([]), null);
  const date = latestLoomSync([
    { loomStatsSyncedAt: "2026-11-30T17:00:00Z" },
    { loomStatsSyncedAt: "2026-11-30T21:00:00Z" },
    { loomStatsSyncedAt: null },
  ]);
  assert.equal(date?.toISOString(), "2026-11-30T21:00:00.000Z");
});

test("weekly Looms viewed uses the last viewed date, not the Loom sent date", () => {
  const people = [
    {
      loomSentAt: "2026-11-24T15:00:00Z",
      step: "loom_sent",
      loomViews: 1,
      loomWatchPercent: 35,
      loomLastViewedAt: "2026-11-25T15:00:00Z",
    },
    { loomSentAt: "2026-11-24T16:00:00Z", step: "loom_sent", loomViews: 0 },
  ];
  const week = weekStart("2026-11-24T15:00:00Z", TZ);
  assert.equal(outreachWeekCounts(people, [], week, TZ).loom_viewed, 1);
  assert.equal(outreachWeekCounts(people, [], week, TZ).loom_sent, 2);
  assert.equal(outreachWeekCounts(people, [], weekStart("2026-11-16T15:00:00Z", TZ), TZ).loom_viewed, 0);
});

import assert from "node:assert/strict";
import test from "node:test";
import { loomStatPatch, matchLoomPerson, parseLoomStatItem } from "./loom-sync";

const people = [
  { id: "11111111-1111-4111-8111-111111111111", name: "Matt Wright", email: "matt@firm.com", firm: "Wright Law" },
  { id: "22222222-2222-4222-8222-222222222222", name: "Bart Smith", email: "bart@other.com", firm: "Smith PC" },
  { id: "33333333-3333-4333-8333-333333333333", name: "Jordan Lee", email: "jordan@lee.com", firm: "Lee LLP" },
];

test("matches by id, email, or exact name", () => {
  assert.equal(matchLoomPerson(people, { id: people[0].id }).status, "matched");
  assert.equal((matchLoomPerson(people, { email: "Matt@firm.com" }) as { person: { name: string } }).person.name, "Matt Wright");
  assert.equal((matchLoomPerson(people, { name: "bart smith" }) as { person: { name: string } }).person.name, "Bart Smith");
});

test("matches a last name in a Loom title when it is unique", () => {
  const result = matchLoomPerson(people, { title: "Wright/Baycrest" });
  assert.equal(result.status, "matched");
  if (result.status === "matched") assert.equal(result.person.name, "Matt Wright");
});

test("does not guess when two people share a last name in the title", () => {
  const crowded = [...people, { id: "44444444-4444-4444-8444-444444444444", name: "Amy Wright", email: null, firm: "Other" }];
  assert.equal(matchLoomPerson(crowded, { title: "Wright/Baycrest" }).status, "ambiguous");
});

test("parseLoomStatItem fills approximate watch seconds from duration and percent", () => {
  const item = parseLoomStatItem({ title: "Wright/Baycrest", views: 1, watchPercent: 35, durationSeconds: 200 });
  assert.equal(item?.watchPercent, 35);
  assert.equal(item?.watchSeconds, 70);
  assert.equal(item?.views, 1);
});

test("a zero view patch clears watch fields", () => {
  const patch = loomStatPatch({ name: "Matt Wright", views: 0, watchPercent: 35 }, new Date("2026-11-30T17:00:00Z"));
  assert.equal(patch.loomViews, 0);
  assert.equal(patch.loomWatchPercent, null);
  assert.equal(patch.loomLastViewedAt, null);
});

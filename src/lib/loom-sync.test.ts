import assert from "node:assert/strict";
import test from "node:test";
import { loomStatPatch, matchLoomItems, matchLoomPerson, parseLoomStatItem } from "./loom-sync";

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

const sent = [
  { id: "a1", name: "Ash Watkins", email: null, firm: "Sam & Ash Injury Law" },
  { id: "a2", name: "Joel Leppard", email: null, firm: "Bengal Law" },
  { id: "a3", name: "Kaela King", email: null, firm: "Cooper Elliott" },
  { id: "a4", name: "David Grebel", email: null, firm: "NGK Law Firm" },
  { id: "a5", name: "Annie E. Andrews", email: null, firm: "Annie Andrews" },
  { id: "a6", name: "Randy Rozek", email: null, firm: "Rozek Law Offices, SC" },
  { id: "a7", name: "Noble Mcintyre", email: null, firm: "Mcintyre Law, P.C." },
  { id: "a8", name: "Carlton Brown", email: null, firm: "Law Offices of Carlton M. Brown, PLLC" },
  { id: "a9", name: "Peter David Brown", email: null, firm: "Peter David Brown, P.A." },
  { id: "a10", name: "John K. Wright", email: null, firm: "John Wright Law Firm, PLLC" },
];

test("matches firm names and a typo in a Loom title", () => {
  assert.equal((matchLoomPerson(sent, { title: "Sam&Ash/Baycrest" }) as { person: { name: string } }).person.name, "Ash Watkins");
  assert.equal((matchLoomPerson(sent, { title: "Bengal/Baycrest" }) as { person: { name: string } }).person.name, "Joel Leppard");
  assert.equal((matchLoomPerson(sent, { title: "NGK/Baycrest" }) as { person: { name: string } }).person.name, "David Grebel");
  assert.equal((matchLoomPerson(sent, { title: "Cooper Ellioty/Baycrest" }) as { person: { name: string } }).person.name, "Kaela King");
});

test("matches a unique first name in the title", () => {
  assert.equal((matchLoomPerson(sent, { title: "Annie/Baycrest" }) as { person: { name: string } }).person.name, "Annie E. Andrews");
  assert.equal((matchLoomPerson(sent, { title: "Carlton/Baycrest" }) as { person: { name: string } }).person.name, "Carlton Brown");
});

test("keeps a shared last name ambiguous until a better title claims one person", () => {
  assert.equal(matchLoomPerson(sent, { title: "Brown/Baycrest" }).status, "ambiguous");
  const batch = matchLoomItems(sent, [{ title: "Brown/Baycrest" }, { title: "Carlton/Baycrest" }]);
  const names = batch.matched.map((row) => row.person.name).sort();
  assert.deepEqual(names, ["Carlton Brown", "Peter David Brown"]);
  assert.equal(batch.unmatched.length, 0);
  assert.equal(batch.ambiguous.length, 0);
});

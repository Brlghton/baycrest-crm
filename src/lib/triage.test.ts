import test from "node:test";
import assert from "node:assert/strict";
import { results, stage, type Result } from "./triage";
test("only an explicit closing booking advances a call to booked", () => {
  const all = Object.keys(results) as Result[];
  assert.deepEqual(all.filter(r => stage(r) === "booked"), ["booked"]);
  assert.equal(stage("missed"), "new");
  assert.equal(stage("wrong"), "new");
  assert.equal(stage("declined"), "not_a_fit");
  assert.equal(stage("undecided"), "contacted");
});

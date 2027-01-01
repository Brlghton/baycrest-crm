import test from "node:test";
import assert from "node:assert/strict";
import { firstResponse, reached } from "./inbound-metrics";
import { callOptions, results, stage, type Result } from "./triage";
test("only an explicit closing booking advances a call to booked", () => {
  const all = Object.keys(results) as Result[];
  assert.deepEqual(all.filter(r => stage(r) === "booked"), ["booked"]);
  assert.equal(stage("missed"), "new");
  assert.equal(stage("wrong"), "new");
  assert.equal(stage("declined"), "not_a_fit");
  assert.equal(stage("undecided"), "contacted");
});

test("five call choices distinguish owner conversations from attempts", () => {
  assert.deepEqual(callOptions.filter(reached), ["booked", "declined", "undecided"]);
  assert.deepEqual(callOptions.filter(r => !reached(r)), ["missed", "reception"]);
  assert.equal(stage("reception"), "new");
  const call = { id: "1", when: "", triage: false, closing: null, attendance: null };
  assert.equal(firstResponse({
    created: 1, response: null, discovery: null, signed: false, status: "contacted",
    calls: [{ ...call, result: "undecided", at: 30 }, { ...call, result: "reception", at: 10 }],
  }), 10);
});

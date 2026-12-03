import assert from "node:assert/strict";
import test from "node:test";
import { isRejected, isUnsure } from "./verify-flags";

test("Rejected and UNSURE note markers", () => {
  assert.equal(isRejected({ notes: "Rejected: not PI" }), true);
  assert.equal(isRejected({ notes: " rejected: x" }), true);
  assert.equal(isRejected({ notes: "UNSURE: x" }), false);
  assert.equal(isRejected({ notes: "note. Rejected: later" }), false);
  assert.equal(isRejected({ notes: null }), false);
  assert.equal(isUnsure({ notes: "UNSURE: weak PI" }), true);
  assert.equal(isUnsure({ notes: "Rejected: x" }), false);
});

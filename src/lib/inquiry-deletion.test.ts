import assert from "node:assert/strict";
import test from "node:test";
import { deletionBlock } from "./inquiry-deletion";

const removed = new Set(["removed"]);
const draft = {
  inquiryId: "removed", plan: null,
  docusealSubmissionId: null, docusealStatus: null, baycrestStatus: null, firmStatus: null,
  baycrestSignUrl: null, firmSignUrl: null, documentUrl: null, sentAt: null,
  baycrestSignedAt: null, firmViewedAt: null, firmSignedAt: null, completedAt: null,
  declinedAt: null, archivedAt: null, lastEvent: null, docusealError: null,
  paidAt: null, paidAmountCents: null, stripeSessionId: null,
};

test("a lead with no draft or a removed, unused draft can be deleted", () => {
  assert.equal(deletionBlock(new Set(), []), null);
  assert.equal(deletionBlock(removed, [draft]), null);
});

test("active and reselected drafts block the whole batch", () => {
  assert.equal(deletionBlock(removed, [draft, { ...draft, inquiryId: "active" }]), "draft");
  assert.equal(deletionBlock(removed, [{ ...draft, plan: "upfront" }]), "draft");
});

test("removing a contract never discards submission, signature or payment activity", () => {
  for (const evidence of [
    { docusealSubmissionId: 1 }, { sentAt: new Date() }, { completedAt: new Date() },
    { firmSignedAt: new Date() }, { archivedAt: new Date() }, { baycrestStatus: "completed" },
    { lastEvent: "submission.requested" }, { docusealError: "timeout" },
    { paidAt: new Date() }, { paidAmountCents: 0 }, { stripeSessionId: "session" },
  ]) {
    assert.equal(deletionBlock(removed, [{ ...draft, ...evidence }]), "contract");
  }
});

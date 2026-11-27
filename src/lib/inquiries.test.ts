import assert from "node:assert/strict";
import test from "node:test";
import { normalizeInquiry } from "./inquiries";

test("maps a flat Zapier payload", () => {
  const inquiry = normalizeInquiry({
    name: "Ada Lovelace",
    email: "ada@firm.example",
    phone: "514-555-0100",
    firm: "Lovelace Injury",
    case_details: "Rear-end collision",
    source: "meta",
    created_at: "2026-04-02T15:04:00.000Z",
    form_answers: { city: "Montreal", already_has_lawyer: "No" },
    campaign: "PI consults",
  });

  assert.ok(inquiry);
  assert.equal(inquiry.name, "Ada Lovelace");
  assert.equal(inquiry.firm, "Lovelace Injury");
  assert.equal(inquiry.caseDetails, "Rear-end collision");
  assert.equal(inquiry.formAnswers.city, "Montreal");
  assert.equal(inquiry.formAnswers.campaign, "PI consults");
  assert.equal(inquiry.createdAt.toISOString(), "2026-04-02T15:04:00.000Z");
});

test("reads Meta field_data and joins first and last name", () => {
  const inquiry = normalizeInquiry({
    created_time: "2026-04-03T12:00:00+0000",
    field_data: [
      { name: "first_name", values: ["Grace"] },
      { name: "last_name", values: ["Hopper"] },
      { name: "email", values: ["grace@firm.example"] },
      { name: "case_type", values: ["Slip and fall"] },
    ],
  });

  assert.ok(inquiry);
  assert.equal(inquiry.name, "Grace Hopper");
  assert.equal(inquiry.email, "grace@firm.example");
  assert.equal(inquiry.caseDetails, "Slip and fall");
  assert.equal(inquiry.source, "meta");
});

test("rejects an empty object", () => {
  assert.equal(normalizeInquiry({}), null);
  assert.equal(normalizeInquiry([]), null);
  assert.equal(normalizeInquiry("nope"), null);
});

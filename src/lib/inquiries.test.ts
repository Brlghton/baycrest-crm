import assert from "node:assert/strict";
import test from "node:test";
import {
  isConsentField,
  isHiddenInquiryField,
  normalizeInquiry,
  consentAnswerLabel,
  questionAnswerLabel,
  questionColumnWidth,
  questionLabel,
} from "./inquiries";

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


test("hides Meta metadata columns including ad group, lead gen, and event field", () => {
  const hidden = [
    "adgroup_id",
    "adgroup-id",
    "Adgroup id",
    "ad_group_id",
    "leadgen_id",
    "leadgen-id",
    "Leadgen id",
    "lead_gen_id",
    "event_field",
    "event-field",
    "Event field",
    "event",
    "ad_id",
    "campaign_name",
  ];
  for (const key of hidden) {
    assert.equal(isHiddenInquiryField(key), true, key);
  }
  assert.equal(isHiddenInquiryField("What's your role at the firm?"), false);
  assert.equal(isHiddenInquiryField("How many new PI cases does your firm take on per month?"), false);
});

test("shortens the SMS consent legal text to Consent", () => {
  const key =
    "I agree to receive calls and text messages from Baycrest Systems about my inquiry. Reply STOP to opt out.";
  assert.equal(isConsentField(key), true);
  assert.equal(questionLabel(key), "Consent");
  assert.equal(questionLabel("What's your role at the firm?"), "What's your role at the firm?");
  assert.equal(questionLabel("already_has_lawyer"), "Already has lawyer");
  assert.ok(questionColumnWidth("Consent") < questionColumnWidth(key));
});

test("consent answers show Not recorded when the value is missing", () => {
  const key =
    "I agree to receive calls and text messages from Baycrest Systems about my inquiry. Reply STOP to opt out.";
  assert.equal(consentAnswerLabel(""), "Not recorded");
  assert.equal(consentAnswerLabel(null), "Not recorded");
  assert.equal(consentAnswerLabel("   "), "Not recorded");
  assert.equal(consentAnswerLabel("yes"), "Yes");
  assert.equal(consentAnswerLabel("true"), "Yes");
  assert.equal(consentAnswerLabel("no"), "No");
  assert.equal(questionAnswerLabel(key, ""), "Not recorded");
  assert.equal(questionAnswerLabel("What's your role at the firm?", "Owner"), "Owner");
});

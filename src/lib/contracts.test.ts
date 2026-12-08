import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_AD_AND_SETUP_FUND,
  DEFAULT_CONSULTATIONS_PER_BATCH,
  DEFAULT_DELIVERY_WINDOW_DAYS,
  DEFAULT_PAYMENT_LINK,
  DEFAULT_PAYMENT_LINK_TOTAL,
  DEFAULT_PRICE_PER_CONSULTATION,
  DEFAULT_QUALIFICATION_CRITERIA,
  buildSubmissionRequest,
  clampInt,
  hasBracketedBlanks,
  contractStage,
  isHttpUrl,
  needsStatusRefresh,
  formatUsd,
  prefillFromInquiry,
  statusFromSubmission,
  totalDue,
  webhookSubmissionId,
  type DraftTerms,
} from "./contracts";

const terms: DraftTerms = {
  firmName: "Test Firm LLP",
  firmAddress: "",
  state: "Texas",
  signerName: "Pat Doe",
  signerTitle: "Partner",
  signerEmail: "pat@example.com",
  signerPhone: "",
  effectiveDate: null,
  startDate: "",
  batches: 1,
  consultationsPerBatch: 10,
  pricePerConsultation: 200,
  callWindow: 15,
  callHours: "",
  paymentLink: "",
  exclusivityArea: "Harris County",
  specialTerms: "",
  qualificationCriteria: "",
};

test("default deal totals $6,500: $4,500 ad and setup fund plus 10 x $200 fee per lead", () => {
  assert.equal(DEFAULT_CONSULTATIONS_PER_BATCH, 10);
  assert.equal(DEFAULT_PRICE_PER_CONSULTATION, 200);
  assert.equal(DEFAULT_AD_AND_SETUP_FUND, 4500);
  assert.equal(DEFAULT_DELIVERY_WINDOW_DAYS, 60);
  assert.equal(totalDue(terms), 6500);
  assert.equal(formatUsd(totalDue(terms)), "$6,500 USD");
  assert.equal(totalDue({ ...terms, batches: 2 }), 13000);
  // The default payment link is still the OLD $6,500 link (5 consultations, different terms) and must be replaced.
  // Its amount equals the new total, so the amount mismatch warning does not show.
  assert.equal(totalDue(terms), DEFAULT_PAYMENT_LINK_TOTAL);
});

test("clampInt reads money strings", () => {
  assert.equal(clampInt("1,200", 0, 1e6, 0), 1200);
  assert.equal(clampInt("$900", 0, 1e6, 0), 900);
  assert.equal(clampInt("abc", 1, 9, 5), 5);
  assert.equal(clampInt("0", 1, 9, 5), 1);
});

test("prefill uses inquiry fields and the role answer", () => {
  const p = prefillFromInquiry({
    name: "Pat Doe",
    email: "pat@example.com",
    phone: "+15125550100",
    firm: null,
    formAnswers: { what_is_your_role_at_the_firm: "owner_/_partner", firm_name: "Doe Law" },
  });
  assert.equal(p.firmName, "Doe Law");
  assert.equal(p.signerName, "Pat Doe");
  assert.equal(p.signerTitle, "Owner / Partner");
  assert.equal(p.signerPhone, "+15125550100");
});

test("submission request keeps order, skips blanks, auto dates", () => {
  const req = buildSubmissionRequest({
    terms,
    effectiveDate: "2026-11-20",
    draftId: "d1",
    baycrestEmail: "brighton@baycrestgrowth.com",
    baycrestName: "Brighton Christensen",
  });
  assert.equal(req.template_id, 7393700);
  assert.equal(req.order, "preserved");
  assert.equal(req.send_email, false);
  const [b, f] = req.submitters;
  assert.equal(b.role, "Baycrest");
  assert.equal(b.send_email, false);
  assert.equal(f.role, "Firm");
  assert.equal(f.send_email, true);
  assert.equal(f.email, "pat@example.com");
  assert.equal(f.completed_redirect_url, undefined);
  assert.equal(b.completed_redirect_url, undefined);
  const byName = Object.fromEntries(b.fields.map((x) => [x.name, x]));
  assert.equal(byName["Total Due"].default_value, "6,500");
  assert.equal(byName["Fee per Lead"].default_value, "200");
  assert.equal(byName["Ad and Setup Fund"].default_value, "4,500");
  assert.equal(byName["Delivery Window"].default_value, "60");
  assert.equal(byName["Price per Consultation"], undefined);
  assert.equal(byName["Consultations per Batch"], undefined);
  assert.equal(byName["Fee per Consultation"], undefined);
  assert.equal(byName["Booking Calendar"], undefined);
  assert.equal(byName["Leads per Batch"].default_value, "10");
  assert.equal(byName["Number of Batches"].default_value, "1");
  assert.equal(byName["Effective Date"].default_value, "2026-11-20");
  assert.equal(byName["Call Window"].default_value, "15");
  assert.equal(byName["Start Date"], undefined);
  assert.equal(byName["Call Hours"], undefined);
  assert.equal(byName["Payment Link"], undefined);
  assert.equal(byName["Qualification Criteria"], undefined);
  assert.deepEqual(byName["Baycrest Date"], { name: "Baycrest Date", default_value: "{{date}}", readonly: true });
  const firmDate = f.fields.find((x) => x.name === "Firm Signature Date");
  assert.deepEqual(firmDate, { name: "Firm Signature Date", default_value: "{{date}}", readonly: true });
  assert.equal(f.fields.find((x) => x.name === "Firm Signer Name")?.default_value, "Pat Doe");
});

test("call hours and criteria map into the submission", () => {
  const req = buildSubmissionRequest({
    terms: {
      ...terms,
      callWindow: 10,
      callHours: "Mon to Fri 8am to 6pm Central",
      startDate: "December 1, 2026",
      qualificationCriteria: DEFAULT_QUALIFICATION_CRITERIA,
    },
    effectiveDate: "2026-11-22",
    draftId: "d2",
    baycrestEmail: "brighton@baycrestgrowth.com",
    baycrestName: "Brighton Christensen",
  });
  const byName = Object.fromEntries(req.submitters[0].fields.map((x) => [x.name, x.default_value]));
  assert.equal(byName["Call Window"], "10");
  assert.equal(byName["Call Hours"], "Mon to Fri 8am to 6pm Central");
  assert.equal(byName["Start Date"], undefined);
  assert.equal(byName["Qualification Criteria"], DEFAULT_QUALIFICATION_CRITERIA);
  assert.ok(hasBracketedBlanks(DEFAULT_QUALIFICATION_CRITERIA));
  assert.ok(!hasBracketedBlanks("Injured in Texas within 2 years"));
  assert.ok(!/leads?\b|\u2014|\u2013/i.test(DEFAULT_QUALIFICATION_CRITERIA));
  assert.ok(!/Qualified Inquiry|a person who/i.test(DEFAULT_QUALIFICATION_CRITERIA));
  assert.ok(DEFAULT_QUALIFICATION_CRITERIA.startsWith("(1) "));
});

test("default payment link maps into the submission", () => {
  const req = buildSubmissionRequest({
    terms: { ...terms, paymentLink: DEFAULT_PAYMENT_LINK },
    effectiveDate: "2026-11-22",
    draftId: "d3",
    baycrestEmail: "brighton@baycrestgrowth.com",
    baycrestName: "Brighton Christensen",
  });
  const [b, f] = req.submitters;
  const byName = Object.fromEntries(b.fields.map((x) => [x.name, x.default_value]));
  assert.equal(byName["Payment Link"], "https://buy.stripe.com/3cI14n0gG7s99oQ5qM48003");
  assert.equal(f.completed_redirect_url, "https://buy.stripe.com/3cI14n0gG7s99oQ5qM48003");
  assert.equal(b.completed_redirect_url, undefined);
});

test("stages", () => {
  const base = {
    docusealSubmissionId: null,
    docusealStatus: null,
    baycrestStatus: null,
    firmStatus: null,
    archivedAt: null,
    completedAt: null,
    declinedAt: null,
  };
  assert.equal(contractStage(base), "draft");
  assert.equal(contractStage({ ...base, docusealSubmissionId: 1, baycrestStatus: "awaiting" }), "awaiting_baycrest");
  assert.equal(contractStage({ ...base, docusealSubmissionId: 1, baycrestStatus: "completed", firmStatus: "sent" }), "sent_to_firm");
  assert.equal(contractStage({ ...base, docusealSubmissionId: 1, baycrestStatus: "completed", firmStatus: "opened" }), "firm_opened");
  assert.equal(contractStage({ ...base, docusealSubmissionId: 1, docusealStatus: "completed" }), "signed");
  assert.equal(
    contractStage({ ...base, docusealSubmissionId: 1, baycrestStatus: "completed", firmStatus: "completed" }),
    "signed",
  );
  assert.equal(contractStage({ ...base, docusealSubmissionId: 1, archivedAt: new Date() }), "archived");
  assert.equal(needsStatusRefresh({ ...base, docusealSubmissionId: 1, baycrestStatus: "completed", firmStatus: "sent" }), true);
  assert.equal(needsStatusRefresh({ ...base, docusealSubmissionId: 1, firmStatus: "completed" }), false);
  assert.equal(needsStatusRefresh(base), false);
  assert.equal(isHttpUrl("https://buy.stripe.com/3cI14n0gG7s99oQ5qM48003"), true);
  assert.equal(isHttpUrl("javascript:alert(1)"), false);
  assert.equal(isHttpUrl(""), false);
});

test("status from API submission", () => {
  const s = statusFromSubmission({
    id: 9,
    status: "pending",
    submitters: [
      { role: "Baycrest", status: "completed", completed_at: "2026-11-20T20:00:00Z", embed_src: "https://docuseal.com/s/a" },
      { role: "Firm", status: "opened", opened_at: "2026-11-20T21:00:00Z", embed_src: "https://docuseal.com/s/b" },
    ],
  });
  assert.equal(s.baycrestStatus, "completed");
  assert.equal(s.firmStatus, "opened");
  assert.equal(s.baycrestSignUrl, "https://docuseal.com/s/a");
  assert.ok(s.baycrestSignedAt instanceof Date);
  assert.equal(s.completedAt, null);
});

test("webhook submission id", () => {
  assert.equal(webhookSubmissionId({ event_type: "form.completed", data: { id: 5, submission_id: 77 } }), 77);
  assert.equal(webhookSubmissionId({ event_type: "submission.completed", data: { id: 77 } }), 77);
  assert.equal(webhookSubmissionId({ event_type: "form.viewed", data: { submission: { id: 12 } } }), 12);
  assert.equal(webhookSubmissionId({ event_type: "form.viewed", data: {} }), null);
  assert.equal(webhookSubmissionId(null), null);
});

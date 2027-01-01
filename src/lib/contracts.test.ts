import assert from "node:assert/strict";
import test from "node:test";
import {
  CONTRACT_PLANS,
  DEFAULT_PLAN,
  PLAN_ORDER,
  canChoosePlan,
  PLAN_NOT_READY,
  REDUCED_PLAN_SETUP,
  baycrestFieldValues,
  isContractPlan,
  isPlanReady,
  wrongPaymentLink,
  DEFAULT_AD_AND_SETUP_FUND,
  DEFAULT_CONSULTATIONS_PER_BATCH,
  DEFAULT_DELIVERY_WINDOW_DAYS,
  DEFAULT_PRICE_PER_CONSULTATION,
  DEFAULT_QUALIFICATION_CRITERIA,
  buildSubmissionRequest,
  clampInt,
  hasBracketedBlanks,
  contractStage,
  isHttpUrl,
  isPartialPlan,
  isUpfrontPlan,
  upfrontRefundRule,
  needsStatusRefresh,
  formatUsd,
  prefillFromInquiry,
  statusFromSubmission,
  totalDue,
  canonicalPaymentLink,
  webhookSubmissionId,
  withClientReferenceId,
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
  paymentLink: "",
  exclusivityArea: "Harris County",
  specialTerms: "",
  qualificationCriteria: "",
};

test("default deal totals $6,000: $4,000 ad and setup fund plus 10 x $200 fee per lead", () => {
  assert.equal(DEFAULT_CONSULTATIONS_PER_BATCH, 10);
  assert.equal(DEFAULT_PRICE_PER_CONSULTATION, 200);
  assert.equal(DEFAULT_AD_AND_SETUP_FUND, 4000);
  assert.equal(DEFAULT_DELIVERY_WINDOW_DAYS, 60);
  assert.equal(totalDue(terms), 6000);
  assert.equal(formatUsd(totalDue(terms)), "$6,000 USD");
  assert.equal(totalDue({ ...terms, batches: 2 }), 12000);
  assert.equal(totalDue(terms), CONTRACT_PLANS.upfront.linkTotal);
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
  assert.equal(byName["Total Due"].default_value, "6,000");
  assert.equal(byName["Fee per Lead"].default_value, "200");
  assert.equal(byName["Ad and Setup Fund"].default_value, "4,000");
  assert.equal(byName["Delivery Window"].default_value, "60");
  assert.equal(byName["Price per Consultation"], undefined);
  assert.equal(byName["Consultations per Batch"], undefined);
  assert.equal(byName["Fee per Consultation"], undefined);
  assert.equal(byName["Booking Calendar"], undefined);
  assert.equal(byName["Leads per Batch"].default_value, "10");
  assert.equal(byName["Number of Batches"].default_value, "1");
  assert.equal(byName["Effective Date"].default_value, "2026-11-20");
  assert.equal(byName["Call Window"], undefined);
  assert.equal(byName["Call Hours"], undefined);
  assert.equal(byName["Start Date"], undefined);
  assert.equal(byName["Payment Link"], undefined);
  assert.equal(byName["Qualification Criteria"], undefined);
  assert.deepEqual(byName["Baycrest Date"], { name: "Baycrest Date", default_value: "{{date}}", readonly: true });
  const firmDate = f.fields.find((x) => x.name === "Firm Signature Date");
  assert.deepEqual(firmDate, { name: "Firm Signature Date", default_value: "{{date}}", readonly: true });
  assert.equal(f.fields.find((x) => x.name === "Firm Signer Name")?.default_value, "Pat Doe");
});

test("qualification criteria maps into the submission and call fields do not", () => {
  const req = buildSubmissionRequest({
    terms: {
      ...terms,
      startDate: "December 1, 2026",
      qualificationCriteria: DEFAULT_QUALIFICATION_CRITERIA,
    },
    effectiveDate: "2026-11-22",
    draftId: "d2",
    baycrestEmail: "brighton@baycrestgrowth.com",
    baycrestName: "Brighton Christensen",
  });
  const byName = Object.fromEntries(req.submitters[0].fields.map((x) => [x.name, x.default_value]));
  assert.equal(byName["Call Window"], undefined);
  assert.equal(byName["Call Hours"], undefined);
  assert.equal(byName["Start Date"], undefined);
  assert.equal(byName["Qualification Criteria"], DEFAULT_QUALIFICATION_CRITERIA);
  assert.ok(hasBracketedBlanks(DEFAULT_QUALIFICATION_CRITERIA));
  assert.ok(!hasBracketedBlanks("Injured in Texas within 2 years"));
  assert.ok(!/leads?\b|\u2014|\u2013/i.test(DEFAULT_QUALIFICATION_CRITERIA));
  assert.ok(!/Qualified Inquiry|a person who/i.test(DEFAULT_QUALIFICATION_CRITERIA));
  assert.ok(DEFAULT_QUALIFICATION_CRITERIA.startsWith("(1) "));
});

test("payment link maps into the submission", () => {
  const req = buildSubmissionRequest({
    terms: { ...terms, paymentLink: "https://buy.stripe.com/test_example" },
    effectiveDate: "2026-11-22",
    draftId: "d3",
    baycrestEmail: "brighton@baycrestgrowth.com",
    baycrestName: "Brighton Christensen",
  });
  const [b, f] = req.submitters;
  const byName = Object.fromEntries(b.fields.map((x) => [x.name, x.default_value]));
  assert.equal(byName["Payment Link"], "https://buy.stripe.com/test_example?client_reference_id=d3");
  assert.equal(f.completed_redirect_url, "https://buy.stripe.com/test_example?client_reference_id=d3");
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

test("partial plan uses its own template and charges only the fund at signing", () => {
  assert.equal(totalDue(terms, "partial"), 4300);
  assert.equal(totalDue(terms, "partial"), CONTRACT_PLANS.partial.linkTotal);
  const req = buildSubmissionRequest({
    terms,
    effectiveDate: "2026-12-09",
    draftId: "d4",
    baycrestEmail: "brighton@baycrestgrowth.com",
    baycrestName: "Brighton Christensen",
    plan: "partial",
  });
  assert.equal(req.template_id, 7432349);
  const byName = Object.fromEntries(req.submitters[0].fields.map((x) => [x.name, x.default_value]));
  assert.equal(byName["Total Due"], "4,300");
  assert.equal(byName["Fee per Lead"], "170");
});

test("a plan link that charges the wrong amount is caught", () => {
  assert.equal(wrongPaymentLink(CONTRACT_PLANS.upfront.paymentLink, "upfront", 6000), false);
  assert.equal(wrongPaymentLink(CONTRACT_PLANS.partial.paymentLink, "upfront", 6000), true);
  assert.equal(wrongPaymentLink(CONTRACT_PLANS.upfront.paymentLink, "upfront", 12000), true);
  assert.equal(wrongPaymentLink("https://buy.stripe.com/test_example", "partial", 4300), false);
  assert.equal(
    wrongPaymentLink(`${CONTRACT_PLANS.upfront.paymentLink}?client_reference_id=draft-1`, "upfront", 6000),
    false,
  );
  assert.equal(
    wrongPaymentLink(`${CONTRACT_PLANS.partial.paymentLink}?client_reference_id=draft-1`, "upfront", 6000),
    true,
  );
});

test("buy.stripe.com links keep existing query params and gain this contract's client_reference_id", () => {
  const tagged = withClientReferenceId(CONTRACT_PLANS.upfront.paymentLink, "11111111-1111-4111-8111-111111111111");
  const url = new URL(tagged);
  assert.equal(url.origin + url.pathname, CONTRACT_PLANS.upfront.paymentLink);
  assert.equal(url.searchParams.get("client_reference_id"), "11111111-1111-4111-8111-111111111111");
  const again = withClientReferenceId(tagged, "11111111-1111-4111-8111-111111111111");
  assert.equal(new URL(again).searchParams.getAll("client_reference_id").length, 1);
  const withEmail = withClientReferenceId(
    `${CONTRACT_PLANS.partial.paymentLink}?prefilled_email=billing%40firm.example`,
    "22222222-2222-4222-8222-222222222222",
  );
  const parsed = new URL(withEmail);
  assert.equal(parsed.searchParams.get("prefilled_email"), "billing@firm.example");
  assert.equal(parsed.searchParams.get("client_reference_id"), "22222222-2222-4222-8222-222222222222");
  assert.equal(withClientReferenceId("https://example.com/pay", "draft-1"), "https://example.com/pay");
  assert.equal(canonicalPaymentLink(CONTRACT_PLANS.upfront.paymentLinkId), CONTRACT_PLANS.upfront.paymentLink);
  assert.equal(canonicalPaymentLink(tagged), CONTRACT_PLANS.upfront.paymentLink);
});

test("reduced plan is $5,500 per batch, all upfront, whatever lead fee the draft has stored", () => {
  assert.equal(isContractPlan("reduced"), true);
  assert.equal(totalDue(terms, "reduced"), 5500);
  assert.equal(totalDue(terms, "reduced"), CONTRACT_PLANS.reduced.linkTotal);
  assert.equal(totalDue({ ...terms, pricePerConsultation: 350 }, "reduced"), 5500);
  assert.equal(totalDue({ ...terms, batches: 2 }, "reduced"), 11000);
  const values = baycrestFieldValues({ ...terms, pricePerConsultation: 350 }, "2026-12-21", "reduced");
  assert.equal(values["Ad and Setup Fund"], "3,500");
  assert.equal(values["Fee per Lead"], "200");
  assert.equal(values["Leads per Batch"], "10");
  assert.equal(values["Total Due"], "5,500");
  assert.deepEqual(Object.keys(values), Object.keys(baycrestFieldValues(terms, "2026-12-21", "upfront")));
});

test("a plan can only be sent once it has its own template and Stripe link", () => {
  const paymentLink = "https://buy.stripe.com/test_reduced";
  assert.equal(isPlanReady("upfront"), true);
  assert.equal(isPlanReady("partial"), true);
  assert.equal(isPlanReady("reduced", { templateId: null, paymentLink: "" }), false);
  assert.equal(isPlanReady("reduced", { templateId: 1, paymentLink: "" }), false);
  assert.equal(isPlanReady("reduced", { templateId: null, paymentLink }), false);
  assert.equal(isPlanReady("reduced", { templateId: 1, paymentLink }), true);

  const build = () =>
    buildSubmissionRequest({
      terms,
      effectiveDate: "2026-12-21",
      draftId: "d5",
      baycrestEmail: "brighton@baycrestgrowth.com",
      baycrestName: "Brighton Christensen",
      plan: "reduced",
    });
  if (isPlanReady("reduced")) assert.equal(build().template_id, REDUCED_PLAN_SETUP.templateId);
  else assert.throws(build, { message: PLAN_NOT_READY });

  const others = [CONTRACT_PLANS.upfront, CONTRACT_PLANS.partial];
  assert.ok(!others.some((p) => p.templateId === CONTRACT_PLANS.reduced.templateId));
  assert.ok(!others.some((p) => p.paymentLink === CONTRACT_PLANS.reduced.paymentLink));
});

test("payment link checks cover the reduced plan and still allow a blank link on the other plans", () => {
  assert.equal(wrongPaymentLink(CONTRACT_PLANS.upfront.paymentLink, "reduced", 5500), true);
  assert.equal(wrongPaymentLink(CONTRACT_PLANS.partial.paymentLink, "reduced", 5500), true);
  assert.equal(wrongPaymentLink("", "upfront", 6000), false);
  assert.equal(wrongPaymentLink("", "partial", 4300), false);
  assert.equal(canonicalPaymentLink(""), "");
});

test("retired reduced plan cannot be chosen, but existing reduced contracts keep their terms", () => {
  assert.deepEqual(PLAN_ORDER, ["upfront15", "partial15", "upfront", "partial"]);
  assert.equal(canChoosePlan("reduced", null), false);
  for (const current of PLAN_ORDER) {
    assert.equal(canChoosePlan("reduced", current), false);
    assert.equal(canChoosePlan(current, null), true);
    assert.equal(canChoosePlan(current, "reduced"), true);
  }
  assert.equal(canChoosePlan("reduced", "reduced"), true);
  assert.equal(canChoosePlan("nope", null), false);
  assert.equal(isContractPlan("reduced"), true);
  assert.equal(CONTRACT_PLANS.reduced.label, "Reduced (legacy): $5,500");
  assert.equal(totalDue(terms, "reduced"), 5500);
  assert.equal(baycrestFieldValues(terms, "2026-12-21", "reduced")["Total Due"], "5,500");
});

test("15-lead plans: $9,000 upfront and $6,450 + $170 per lead, listed first", () => {
  assert.deepEqual(PLAN_ORDER.slice(0, 2), ["upfront15", "partial15"]);
  assert.equal(DEFAULT_PLAN, "upfront15");
  assert.equal(isContractPlan("upfront15"), true);
  assert.equal(isContractPlan("partial15"), true);
  assert.equal(isContractPlan("nope"), false);
  const fifteen = { ...terms, consultationsPerBatch: 15 };
  assert.equal(totalDue(fifteen, "upfront15"), 9000);
  assert.equal(totalDue(fifteen, "upfront15"), CONTRACT_PLANS.upfront15.linkTotal);
  assert.equal(totalDue(fifteen, "partial15"), 6450);
  assert.equal(totalDue(fifteen, "partial15"), CONTRACT_PLANS.partial15.linkTotal);
  assert.equal(totalDue({ ...fifteen, batches: 2 }, "upfront15"), 18000);
  // 10-lead step-down plans are unchanged.
  assert.equal(totalDue(terms, "upfront"), 6000);
  assert.equal(totalDue(terms, "partial"), 4300);

  const up = buildSubmissionRequest({ terms: { ...fifteen, paymentLink: CONTRACT_PLANS.upfront15.paymentLink }, effectiveDate: "2027-01-01", draftId: "d15", baycrestEmail: "brighton@baycrestgrowth.com", baycrestName: "Brighton Christensen", plan: "upfront15" });
  assert.equal(up.template_id, 7724650);
  const upFields = Object.fromEntries(up.submitters[0].fields.map((x) => [x.name, x.default_value]));
  assert.equal(upFields["Leads per Batch"], "15");
  assert.equal(upFields["Ad and Setup Fund"], "6,000");
  assert.equal(upFields["Fee per Lead"], "200");
  assert.equal(upFields["Total Due"], "9,000");
  assert.ok(upFields["Payment Link"].startsWith(CONTRACT_PLANS.upfront15.paymentLink));

  const part = buildSubmissionRequest({ terms: fifteen, effectiveDate: "2027-01-01", draftId: "d15b", baycrestEmail: "brighton@baycrestgrowth.com", baycrestName: "Brighton Christensen", plan: "partial15" });
  assert.equal(part.template_id, 7724651);
  const partFields = Object.fromEntries(part.submitters[0].fields.map((x) => [x.name, x.default_value]));
  assert.equal(partFields["Leads per Batch"], "15");
  assert.equal(partFields["Ad and Setup Fund"], "6,450");
  assert.equal(partFields["Fee per Lead"], "170");
  assert.equal(partFields["Total Due"], "6,450");

  assert.equal(upfrontRefundRule("upfront15"), "If fewer than 15 qualified leads are delivered within 60 days, Baycrest refunds $200 for each missing lead.");
  assert.equal(upfrontRefundRule("upfront"), "If fewer than 10 qualified leads are delivered within 60 days, Baycrest refunds $200 for each missing lead.");
  assert.equal(isPartialPlan("partial15"), true);
  assert.equal(isUpfrontPlan("upfront15"), true);

  // Payment link checks tell the 15-lead and 10-lead links apart.
  assert.equal(wrongPaymentLink(CONTRACT_PLANS.upfront15.paymentLink, "upfront15", 9000), false);
  assert.equal(wrongPaymentLink(CONTRACT_PLANS.upfront.paymentLink, "upfront15", 9000), true);
  assert.equal(wrongPaymentLink(CONTRACT_PLANS.upfront15.paymentLink, "upfront", 6000), true);
  assert.equal(wrongPaymentLink(CONTRACT_PLANS.partial15.paymentLink, "partial15", 6450), false);
  assert.equal(wrongPaymentLink(CONTRACT_PLANS.partial.paymentLink, "partial15", 6450), true);
  assert.equal(canonicalPaymentLink(CONTRACT_PLANS.partial15.paymentLinkId), CONTRACT_PLANS.partial15.paymentLink);
});

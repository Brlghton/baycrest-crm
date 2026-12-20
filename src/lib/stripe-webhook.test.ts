import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { CONTRACT_PLANS } from "./contracts";
import { matchCheckoutPayment, parseCheckoutCompleted, verifyStripeSignature } from "./stripe-webhook";

const secret = "whsec_test_secret";

function signed(payload: string, timestamp: number) {
  const v1 = createHmac("sha256", secret).update(`${timestamp}.${payload}`, "utf8").digest("hex");
  return `t=${timestamp},v1=${v1},v0=deadbeef`;
}

test("stripe signature accepts a current v1 header and rejects stale or missing secrets", () => {
  const payload = '{"id":"evt_1"}';
  const now = 1_800_000_000_000;
  const header = signed(payload, Math.floor(now / 1000));
  assert.equal(verifyStripeSignature(payload, header, secret, now), true);
  assert.equal(verifyStripeSignature(payload, header, "", now), false);
  assert.equal(verifyStripeSignature(payload, null, secret, now), false);
  assert.equal(verifyStripeSignature(payload, signed(payload, Math.floor(now / 1000) - 301), secret, now), false);
  assert.equal(verifyStripeSignature('{"id":"evt_2"}', header, secret, now), false);
});

test("checkout.session.completed reads email, amount, and metadata", () => {
  const payment = parseCheckoutCompleted({
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_1",
        customer_email: "Pat@Firm.Example",
        amount_total: 700000,
        payment_status: "paid",
        payment_link: CONTRACT_PLANS.upfront.paymentLink,
        metadata: { inquiry_id: "inq-1" },
      },
    },
  });
  assert.ok(payment);
  assert.equal(payment.sessionId, "cs_test_1");
  assert.equal(payment.email, "pat@firm.example");
  assert.equal(payment.amountCents, 700000);
  assert.equal(payment.inquiryId, "inq-1");
  assert.equal(payment.clientReferenceId, null);
  assert.equal(payment.paid, true);
  assert.equal(parseCheckoutCompleted({ type: "invoice.paid", data: { object: { id: "cs_x" } } }), null);
});

test("checkout.session.completed reads client_reference_id and a plink_ payment link", () => {
  const payment = parseCheckoutCompleted({
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_ref_1",
        customer_details: { email: "billing@other.example" },
        amount_total: 700000,
        payment_status: "paid",
        payment_link: CONTRACT_PLANS.upfront.paymentLinkId,
        client_reference_id: "draft-upfront",
      },
    },
  });
  assert.ok(payment);
  assert.equal(payment.clientReferenceId, "draft-upfront");
  assert.equal(payment.paymentLink, CONTRACT_PLANS.upfront.paymentLinkId);
  assert.equal(payment.inquiryId, null);
  assert.equal(payment.email, "billing@other.example");
});

test("payment matching prefers metadata, then a unique email", () => {
  const rows = [
    {
      draftId: "d1",
      inquiryId: "i1",
      inquiryEmail: "pat@firm.example",
      signerEmail: "pat@firm.example",
      paymentLink: CONTRACT_PLANS.upfront.paymentLink,
      paidAt: null,
      stripeSessionId: null,
    },
    {
      draftId: "d2",
      inquiryId: "i2",
      inquiryEmail: "other@firm.example",
      signerEmail: "other@firm.example",
      paymentLink: CONTRACT_PLANS.partial.paymentLink,
      paidAt: null,
      stripeSessionId: null,
    },
  ];
  const payment = parseCheckoutCompleted({
    type: "checkout.session.completed",
    data: { object: { id: "cs_2", customer_details: { email: "pat@firm.example" }, amount_total: 700000, payment_status: "paid" } },
  });
  assert.equal(matchCheckoutPayment(payment!, rows)?.draftId, "d1");
  assert.equal(
    matchCheckoutPayment({ ...payment!, inquiryId: "i2", email: "nobody@firm.example" }, rows)?.draftId,
    "d2",
  );
});

function candidate(overrides: Partial<Parameters<typeof matchCheckoutPayment>[1][number]> & { draftId: string; inquiryId: string }) {
  return {
    inquiryEmail: "pat@firm.example",
    signerEmail: "pat@firm.example",
    paymentLink: CONTRACT_PLANS.upfront.paymentLink,
    paidAt: null,
    stripeSessionId: null,
    ...overrides,
  };
}

test("client_reference_id matches the contract even when the payer email is different", () => {
  const rows = [
    candidate({ draftId: "draft-a", inquiryId: "inq-a", inquiryEmail: "signer@firm.example", signerEmail: "signer@firm.example" }),
    candidate({
      draftId: "draft-b",
      inquiryId: "inq-b",
      inquiryEmail: "other@firm.example",
      signerEmail: "other@firm.example",
      paymentLink: CONTRACT_PLANS.partial.paymentLink,
    }),
  ];
  const payment = parseCheckoutCompleted({
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_diff_email",
        customer_details: { email: "accounts.payable@billing.example" },
        amount_total: 700000,
        payment_status: "paid",
        payment_link: CONTRACT_PLANS.upfront.paymentLinkId,
        client_reference_id: "draft-a",
      },
    },
  });
  assert.equal(matchCheckoutPayment(payment!, rows)?.draftId, "draft-a");
});

test("plink_ ID maps to the buy.stripe.com URL when client_reference_id is absent", () => {
  const rows = [
    candidate({
      draftId: "draft-upfront",
      inquiryId: "inq-upfront",
      inquiryEmail: "signer@firm.example",
      signerEmail: "signer@firm.example",
    }),
    candidate({
      draftId: "draft-partial",
      inquiryId: "inq-partial",
      inquiryEmail: "partial@firm.example",
      signerEmail: "partial@firm.example",
      paymentLink: `${CONTRACT_PLANS.partial.paymentLink}?client_reference_id=draft-partial`,
    }),
  ];
  const payment = parseCheckoutCompleted({
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_plink",
        customer_details: { email: "accounts.payable@billing.example" },
        amount_total: 700000,
        payment_status: "paid",
        payment_link: CONTRACT_PLANS.upfront.paymentLinkId,
      },
    },
  });
  assert.equal(payment?.clientReferenceId, null);
  assert.equal(matchCheckoutPayment(payment!, rows)?.draftId, "draft-upfront");
});

test("shared payment links stay unmatched when several unpaid contracts could fit", () => {
  const rows = [
    candidate({
      draftId: "draft-one",
      inquiryId: "inq-one",
      inquiryEmail: "one@firm.example",
      signerEmail: "one@firm.example",
    }),
    candidate({
      draftId: "draft-two",
      inquiryId: "inq-two",
      inquiryEmail: "two@firm.example",
      signerEmail: "two@firm.example",
    }),
  ];
  const payment = parseCheckoutCompleted({
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_ambiguous",
        customer_details: { email: "accounts.payable@billing.example" },
        amount_total: 700000,
        payment_status: "paid",
        payment_link: CONTRACT_PLANS.upfront.paymentLinkId,
      },
    },
  });
  assert.equal(matchCheckoutPayment(payment!, rows), null);
  assert.equal(
    matchCheckoutPayment({ ...payment!, email: "two@firm.example" }, rows)?.draftId,
    "draft-two",
  );
});

test("duplicate checkout.session.completed deliveries stay on the same paid contract", () => {
  const paid = candidate({
    draftId: "draft-paid",
    inquiryId: "inq-paid",
    paidAt: "2026-12-20T12:00:00.000Z",
    stripeSessionId: "cs_dup",
  });
  const other = candidate({
    draftId: "draft-open",
    inquiryId: "inq-open",
    inquiryEmail: "open@firm.example",
    signerEmail: "open@firm.example",
  });
  const payment = parseCheckoutCompleted({
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_dup",
        customer_details: { email: "accounts.payable@billing.example" },
        amount_total: 700000,
        payment_status: "paid",
        payment_link: CONTRACT_PLANS.upfront.paymentLinkId,
        client_reference_id: "draft-paid",
      },
    },
  });
  assert.equal(matchCheckoutPayment(payment!, [paid, other])?.draftId, "draft-paid");
  const alreadyPaid = matchCheckoutPayment(
    { ...payment!, sessionId: "cs_later", clientReferenceId: "draft-paid" },
    [paid, other],
  );
  assert.equal(alreadyPaid?.draftId, "draft-paid");
  assert.ok(alreadyPaid?.paidAt);
});

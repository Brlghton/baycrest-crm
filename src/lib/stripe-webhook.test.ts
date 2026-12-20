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
  assert.equal(payment.paid, true);
  assert.equal(parseCheckoutCompleted({ type: "invoice.paid", data: { object: { id: "cs_x" } } }), null);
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

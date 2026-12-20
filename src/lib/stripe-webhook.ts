import { createHmac, timingSafeEqual } from "node:crypto";
import { canonicalPaymentLink } from "./contracts";

const TOLERANCE_SECONDS = 300;

export type CheckoutPayment = {
  sessionId: string;
  email: string | null;
  amountCents: number | null;
  paymentLink: string | null;
  inquiryId: string | null;
  draftId: string | null;
  clientReferenceId: string | null;
  paid: boolean;
};

function hexEqual(a: string, b: string) {
  try {
    const left = Buffer.from(a, "hex");
    const right = Buffer.from(b, "hex");
    return left.length === right.length && left.length > 0 && timingSafeEqual(left, right);
  } catch {
    return false;
  }
}

/** Verifies Stripe-Signature against the raw body. Rejects missing, stale, or unmatched signatures. */
export function verifyStripeSignature(payload: string, header: string | null, secret: string, now = Date.now()) {
  if (!secret.trim() || !header) return false;
  const parts = header.split(",").map((part) => part.trim());
  const timestamp = parts.find((part) => part.startsWith("t="))?.slice(2) ?? "";
  const signatures = parts.filter((part) => part.startsWith("v1=")).map((part) => part.slice(3));
  if (!/^\d+$/.test(timestamp) || signatures.length === 0) return false;
  const age = Math.abs(now / 1000 - Number(timestamp));
  if (age > TOLERANCE_SECONDS) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${payload}`, "utf8").digest("hex");
  return signatures.some((signature) => hexEqual(signature, expected));
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function meta(object: Record<string, unknown>, keys: string[]) {
  const metadata = object.metadata && typeof object.metadata === "object" ? (object.metadata as Record<string, unknown>) : {};
  for (const key of keys) {
    const value = text(metadata[key]) || text(object[key]);
    if (value) return value;
  }
  return "";
}

/** Checkout Sessions send `payment_link` as a `plink_...` ID, or occasionally as an expanded object. */
function paymentLinkValue(session: Record<string, unknown>) {
  const raw = session.payment_link;
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  if (raw && typeof raw === "object") {
    const id = text((raw as Record<string, unknown>).id);
    if (id) return id;
  }
  return meta(session, ["payment_link", "paymentLink", "payment_link_url"]) || null;
}

/** Pulls the checkout fields used to mark a contract paid. */
export function parseCheckoutCompleted(body: unknown): CheckoutPayment | null {
  if (!body || typeof body !== "object") return null;
  const event = body as { type?: unknown; data?: unknown };
  if (event.type !== "checkout.session.completed") return null;
  const data = event.data && typeof event.data === "object" ? (event.data as { object?: unknown }).object : null;
  if (!data || typeof data !== "object") return null;
  const session = data as Record<string, unknown>;
  const sessionId = text(session.id);
  if (!sessionId) return null;
  const details = session.customer_details && typeof session.customer_details === "object" ? (session.customer_details as Record<string, unknown>) : {};
  const email = (text(session.customer_email) || text(details.email)).toLowerCase() || null;
  const amount = typeof session.amount_total === "number" && Number.isFinite(session.amount_total) ? Math.round(session.amount_total) : null;
  return {
    sessionId,
    email,
    amountCents: amount,
    paymentLink: paymentLinkValue(session),
    inquiryId: meta(session, ["inquiry_id", "inquiryId"]) || null,
    draftId: meta(session, ["draft_id", "draftId", "contract_id"]) || null,
    clientReferenceId: text(session.client_reference_id) || null,
    paid: session.payment_status === "paid" || session.status === "complete",
  };
}

export type PaymentCandidate = {
  draftId: string;
  inquiryId: string;
  inquiryEmail: string | null;
  signerEmail: string | null;
  paymentLink: string;
  paidAt: Date | string | null;
  stripeSessionId: string | null;
};

function sameEmail(a: string | null | undefined, b: string | null) {
  return Boolean(a && b && a.trim().toLowerCase() === b);
}

function linkMatches(stored: string, incoming: string | null) {
  if (!incoming) return false;
  const left = canonicalPaymentLink(stored);
  const right = canonicalPaymentLink(incoming);
  return Boolean(left && right && left === right);
}

/**
 * Picks one contract draft for a completed checkout.
 * Session ID wins (duplicate webhooks), then client_reference_id as the contract ID,
 * then metadata, then email, then an unambiguous payment-link / plink_ match.
 */
export function matchCheckoutPayment(payment: CheckoutPayment, rows: PaymentCandidate[]) {
  const already = rows.find((row) => row.stripeSessionId === payment.sessionId);
  if (already) return already;
  if (payment.clientReferenceId) {
    const byContract = rows.find((row) => row.draftId === payment.clientReferenceId);
    if (byContract) return byContract;
  }
  if (payment.draftId) {
    const byDraft = rows.find((row) => row.draftId === payment.draftId);
    if (byDraft) return byDraft;
  }
  if (payment.inquiryId) {
    const byInquiry = rows.find((row) => row.inquiryId === payment.inquiryId);
    if (byInquiry) return byInquiry;
  }
  const byEmail = rows.filter((row) => sameEmail(row.inquiryEmail, payment.email) || sameEmail(row.signerEmail, payment.email));
  if (byEmail.length === 1) return byEmail[0];
  if (byEmail.length > 1) {
    const unpaid = byEmail.filter((row) => !row.paidAt);
    const linked = unpaid.filter((row) => linkMatches(row.paymentLink, payment.paymentLink));
    if (linked.length === 1) return linked[0];
    if (unpaid.length === 1) return unpaid[0];
  }
  const byLink = rows.filter((row) => !row.paidAt && linkMatches(row.paymentLink, payment.paymentLink));
  return byLink.length === 1 ? byLink[0] : null;
}

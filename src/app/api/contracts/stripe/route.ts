import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { contractDrafts, inquiries } from "@/db/schema";
import { matchCheckoutPayment, parseCheckoutCompleted, verifyStripeSignature } from "@/lib/stripe-webhook";

export const dynamic = "force-dynamic";

/**
 * Stripe webhook. Verifies Stripe-Signature with STRIPE_WEBHOOK_SECRET.
 * Without that secret the route stays up and rejects every request, so the app can deploy first.
 */
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";
  if (!secret) {
    return NextResponse.json({ ok: false, error: "Stripe webhook is not configured." }, { status: 503 });
  }

  const payload = await request.text();
  if (!verifyStripeSignature(payload, request.headers.get("stripe-signature"), secret)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = payload ? JSON.parse(payload) : null;
  } catch {
    return NextResponse.json({ ok: false, error: "Expected a JSON object." }, { status: 400 });
  }

  const payment = parseCheckoutCompleted(body);
  if (!payment) return NextResponse.json({ ok: true, ignored: true });
  if (!payment.paid) return NextResponse.json({ ok: true, ignored: true });

  const rows = await db
    .select({
      draftId: contractDrafts.id,
      inquiryId: contractDrafts.inquiryId,
      inquiryEmail: inquiries.email,
      signerEmail: contractDrafts.signerEmail,
      paymentLink: contractDrafts.paymentLink,
      paidAt: contractDrafts.paidAt,
      stripeSessionId: contractDrafts.stripeSessionId,
    })
    .from(contractDrafts)
    .innerJoin(inquiries, eq(inquiries.id, contractDrafts.inquiryId));

  const match = matchCheckoutPayment(payment, rows);
  if (!match) return NextResponse.json({ ok: true, matched: false });
  if (match.stripeSessionId === payment.sessionId || match.paidAt) {
    return NextResponse.json({ ok: true, id: match.draftId, paid: true });
  }

  await db
    .update(contractDrafts)
    .set({
      paidAt: new Date(),
      paidAmountCents: payment.amountCents,
      stripeSessionId: payment.sessionId,
      updatedAt: new Date(),
    })
    .where(eq(contractDrafts.id, match.draftId));

  return NextResponse.json({ ok: true, id: match.draftId, paid: true });
}

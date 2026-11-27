import { NextResponse } from "next/server";
import { db } from "@/db";
import { inquiries } from "@/db/schema";
import { normalizeInquiry } from "@/lib/inquiries";
import { secretsEqual } from "@/lib/password";

export const dynamic = "force-dynamic";

function unauthorized() {
  return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
}

export async function POST(request: Request) {
  const expected = process.env.INQUIRY_WEBHOOK_SECRET;
  const header = request.headers.get("x-inquiry-secret") ?? "";
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const provided = (header || bearer).slice(0, 500);
  if (!expected || !secretsEqual(provided, expected)) return unauthorized();

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 500_000) {
      return NextResponse.json({ ok: false, error: "Payload is too large." }, { status: 413 });
    }
    body = raw ? JSON.parse(raw) : null;
  } catch {
    return NextResponse.json({ ok: false, error: "Expected a JSON object." }, { status: 400 });
  }

  const inquiry = normalizeInquiry(body);
  if (!inquiry) {
    return NextResponse.json(
      { ok: false, error: "No lead fields found. Send a JSON object with the lead." },
      { status: 400 },
    );
  }

  try {
    const [row] = await db
      .insert(inquiries)
      .values({
        name: inquiry.name,
        email: inquiry.email,
        phone: inquiry.phone,
        firm: inquiry.firm,
        caseDetails: inquiry.caseDetails,
        formAnswers: inquiry.formAnswers,
        source: inquiry.source,
        rawPayload: inquiry.raw,
        createdAt: inquiry.createdAt,
        updatedAt: new Date(),
      })
      .returning({ id: inquiries.id });

    // Website (non-Meta) inquiries: ping the Zapier "website inquiry alert" so
    // Brighton gets the same text as Meta leads. Meta leads are texted by their
    // own Zap, so source "meta" is skipped here to avoid double texts.
    const hook = process.env.INQUIRY_ALERT_HOOK_URL;
    if (hook && (inquiry.source ?? "").toLowerCase() !== "meta") {
      try {
        await fetch(hook, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(4000),
          body: JSON.stringify({
            id: row.id,
            name: inquiry.name,
            email: inquiry.email,
            phone: inquiry.phone,
            firm: inquiry.firm,
            case_details: inquiry.caseDetails,
            source: inquiry.source,
            form_answers: inquiry.formAnswers,
          }),
        });
      } catch (error) {
        console.error("inquiry alert hook failed", error);
      }
    }

    return NextResponse.json({ ok: true, id: row.id }, { status: 201 });
  } catch (error) {
    console.error("inquiry webhook failed", error);
    return NextResponse.json({ ok: false, error: "Could not store the inquiry." }, { status: 500 });
  }
}

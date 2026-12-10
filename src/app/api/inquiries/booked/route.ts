import { desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { inquiries } from "@/db/schema";
import {
  appendNotes,
  bookingNote,
  formatStartEastern,
  mergeBookingAnswers,
  normalizeEmail,
  normalizePhoneDigits,
  parseBookingPayload,
} from "@/lib/booked";
import { secretsEqual } from "@/lib/password";

export const dynamic = "force-dynamic";

function unauthorized() {
  return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
}

function authorize(request: Request) {
  const expected = process.env.INQUIRY_WEBHOOK_SECRET;
  const header = request.headers.get("x-inquiry-secret") ?? "";
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const provided = (header || bearer).slice(0, 500);
  return Boolean(expected && secretsEqual(provided, expected));
}

export async function POST(request: Request) {
  if (!authorize(request)) return unauthorized();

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

  const payload = parseBookingPayload(body);
  if (!payload) {
    return NextResponse.json({ ok: false, error: "Expected a JSON object." }, { status: 400 });
  }

  const email = normalizeEmail(payload.email);
  const phoneDigits = normalizePhoneDigits(payload.phone);
  if (!email && !phoneDigits) {
    return NextResponse.json(
      { ok: false, error: "Email or phone is required." },
      { status: 400 },
    );
  }

  const startEastern = formatStartEastern(payload.startRaw);
  const note = bookingNote(payload, startEastern);
  const now = new Date();

  try {
    let existing:
      | typeof inquiries.$inferSelect
      | undefined;

    if (email) {
      const [row] = await db
        .select()
        .from(inquiries)
        .where(sql`lower(trim(${inquiries.email})) = ${email}`)
        .orderBy(desc(inquiries.createdAt))
        .limit(1);
      existing = row;
    }

    if (!existing && phoneDigits) {
      const [row] = await db
        .select()
        .from(inquiries)
        .where(
          sql`
            CASE
              WHEN length(regexp_replace(coalesce(${inquiries.phone}, ''), '[^0-9]', '', 'g')) = 11
               AND regexp_replace(coalesce(${inquiries.phone}, ''), '[^0-9]', '', 'g') LIKE '1%'
              THEN substr(regexp_replace(coalesce(${inquiries.phone}, ''), '[^0-9]', '', 'g'), 2)
              ELSE regexp_replace(coalesce(${inquiries.phone}, ''), '[^0-9]', '', 'g')
            END = ${phoneDigits}
          `,
        )
        .orderBy(desc(inquiries.createdAt))
        .limit(1);
      existing = row;
    }

    if (existing) {
      const formAnswers = mergeBookingAnswers(
        existing.formAnswers as Record<string, unknown> | null,
        payload,
        startEastern,
      );
      await db
        .update(inquiries)
        .set({
          status: "booked",
          // A new booking puts a removed person back on the Contracts tab.
          contractsRemovedAt: null,
          notes: appendNotes(existing.notes, note),
          formAnswers,
          updatedAt: now,
        })
        .where(eq(inquiries.id, existing.id));

      return NextResponse.json(
        { ok: true, id: existing.id, created: false, status: "booked" },
        { status: 200 },
      );
    }

    const [row] = await db
      .insert(inquiries)
      .values({
        name: payload.name,
        email: payload.email,
        phone: payload.phone,
        firm: payload.firm,
        formAnswers: mergeBookingAnswers({}, payload, startEastern),
        source: "calendly",
        status: "booked",
        notes: note,
        rawPayload: body,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: inquiries.id });

    return NextResponse.json(
      { ok: true, id: row.id, created: true, status: "booked" },
      { status: 201 },
    );
  } catch (error) {
    console.error("inquiry booked webhook failed", error);
    return NextResponse.json({ ok: false, error: "Could not store the booking." }, { status: 500 });
  }
}

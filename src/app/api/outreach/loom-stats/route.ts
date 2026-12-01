import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { prospects } from "@/db/schema";
import { loomStatPatch, matchLoomPerson, parseLoomStatItem, type LoomStatItem, type LoomSyncPerson } from "@/lib/loom-sync";
import { secretsEqual } from "@/lib/password";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function unauthorized() {
  return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
}

function expectedSecret() {
  return process.env.LOOM_SYNC_SECRET || process.env.CRON_SECRET || "";
}

function providedSecret(request: Request) {
  const header = request.headers.get("x-loom-sync-secret") ?? "";
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  return (header || bearer).slice(0, 500);
}

/**
 * POST /api/outreach/loom-stats
 * Authorization: Bearer LOOM_SYNC_SECRET (or x-loom-sync-secret).
 * If LOOM_SYNC_SECRET is unset, CRON_SECRET is accepted.
 *
 * Body: { items: [{ id?, name?, email?, firm?, title?, loomUrl?, views?, watchPercent?, watchSeconds?, durationSeconds?, lastViewedAt? }] }
 * durationSeconds is optional; when present with watchPercent it fills approximate watchSeconds.
 */
export async function POST(request: Request) {
  const expected = expectedSecret();
  if (!expected || !secretsEqual(providedSecret(request), expected)) return unauthorized();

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

  const itemsRaw =
    body && typeof body === "object" && !Array.isArray(body) && Array.isArray((body as { items?: unknown }).items)
      ? (body as { items: unknown[] }).items
      : Array.isArray(body)
        ? body
        : null;
  if (!itemsRaw) {
    return NextResponse.json({ ok: false, error: "Send a JSON object with an items array." }, { status: 400 });
  }
  if (itemsRaw.length > 5000) {
    return NextResponse.json({ ok: false, error: "Too many items." }, { status: 400 });
  }

  const items: LoomStatItem[] = [];
  const invalid: number[] = [];
  itemsRaw.forEach((raw, index) => {
    const item = parseLoomStatItem(raw);
    if (item) items.push(item);
    else invalid.push(index);
  });

  const people: LoomSyncPerson[] = await db
    .select({
      id: prospects.id,
      name: prospects.name,
      email: prospects.email,
      firm: prospects.firm,
    })
    .from(prospects);

  const syncedAt = new Date();
  const updated: { id: string; name: string; views: number; watchPercent: number | null }[] = [];
  const unmatched: LoomStatItem[] = [];
  const ambiguous: { item: LoomStatItem; candidates: { id: string; name: string }[] }[] = [];

  for (const item of items) {
    const match = matchLoomPerson(people, item);
    if (match.status === "unmatched") {
      unmatched.push(item);
      continue;
    }
    if (match.status === "ambiguous") {
      ambiguous.push({ item, candidates: match.candidates.map((person) => ({ id: person.id, name: person.name })) });
      continue;
    }
    const patch = loomStatPatch(item, syncedAt);
    await db.update(prospects).set(patch).where(eq(prospects.id, match.person.id));
    updated.push({
      id: match.person.id,
      name: match.person.name,
      views: patch.loomViews,
      watchPercent: patch.loomWatchPercent,
    });
  }

  return NextResponse.json({
    ok: true,
    syncedAt: syncedAt.toISOString(),
    updated: updated.length,
    unmatched: unmatched.length,
    ambiguous: ambiguous.length,
    invalid: invalid.length,
    people: updated,
    leftover: { unmatched, ambiguous, invalid },
  });
}

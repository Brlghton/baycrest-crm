import { NextResponse } from "next/server";
import { db } from "@/db";
import { contractDrafts } from "@/db/schema";
import { refreshLiveDrafts } from "@/lib/contract-store";
import { needsStatusRefresh } from "@/lib/contracts";
import { docusealConnected } from "@/lib/docuseal";
import { secretsEqual } from "@/lib/password";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Light status poll for sent contracts. Vercel runs this a few times a day
 * between 10 AM and 11 PM ET (15:00, 19:00, 23:00, 03:00 UTC, never before 10 AM ET).
 * Authenticated with Authorization: Bearer CRON_SECRET, same as intake.
 */
export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET;
  const provided = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").slice(0, 500);
  if (!expected || !secretsEqual(provided, expected)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!docusealConnected()) return NextResponse.json({ ok: true, checked: 0, skipped: "not connected" });
  try {
    const drafts = await db.select().from(contractDrafts);
    const live = drafts.filter(needsStatusRefresh);
    await refreshLiveDrafts(live);
    return NextResponse.json({ ok: true, checked: live.length });
  } catch (error) {
    console.error("contract status cron failed", error);
    return NextResponse.json({ ok: false, error: "Could not refresh contract status." }, { status: 500 });
  }
}

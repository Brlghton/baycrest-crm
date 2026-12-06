import { NextResponse } from "next/server";
import { secretsEqual } from "@/lib/password";
import { checkReplies } from "@/lib/reply-check";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Called hourly by the Vercel schedule (10 AM to 11 PM Eastern) with Authorization: Bearer CRON_SECRET.
 * Read only Gmail check that marks repliers as Replied.
 */
export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET;
  const provided = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").slice(0, 500);
  if (!expected || !secretsEqual(provided, expected)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await checkReplies({ budgetMs: 50_000 });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("reply check failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ ok: false, error: "Reply check failed" }, { status: 500 });
  }
}

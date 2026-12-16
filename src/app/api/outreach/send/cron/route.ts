import { NextResponse } from "next/server";
import { secretsEqual } from "@/lib/password";
import { sendNextDue } from "@/lib/send-runner";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Called every minute on weekdays by the Vercel schedule. Sends at most one queued email. */
export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET;
  const provided = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").slice(0, 500);
  if (!expected || !secretsEqual(provided, expected)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await sendNextDue()) });
  } catch (error) {
    console.error("email send failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ ok: false, error: "Send failed" }, { status: 500 });
  }
}

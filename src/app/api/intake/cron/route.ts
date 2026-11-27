import { NextResponse } from "next/server";
import { runIntake } from "@/lib/intake/engine";
import { secretsEqual } from "@/lib/password";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Called by the Vercel schedule every 15 minutes with Authorization: Bearer CRON_SECRET. */
export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET;
  const provided = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").slice(0, 500);
  if (!expected || !secretsEqual(provided, expected)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runIntake();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("intake run failed", error);
    return NextResponse.json({ ok: false, error: "Intake run failed" }, { status: 500 });
  }
}

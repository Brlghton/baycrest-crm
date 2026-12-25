import { db } from "@/db";
import { inquiries } from "@/db/schema";
import { secretsEqual } from "@/lib/password";
import { parseReply, skylineKey } from "@/lib/skyline";

export async function POST(request: Request) {
  if (!secretsEqual(request.headers.get("x-skyline-key") || "", skylineKey()))
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.text();
  if (body.length > 250000) return Response.json({ error: "Payload too large" }, { status: 413 });
  let data: unknown;
  try { data = JSON.parse(body); } catch {
    return Response.json({ error: "Expected JSON" }, { status: 400 });
  }
  const lead = parseReply(data);
  if (!lead) return Response.json({ error: "Send flat fields with event positive_reply, event_id, Email and Full Reply" }, { status: 422 });
  if (request.headers.get("x-validate-only") === "true")
    return Response.json({ ok: true, validationOnly: true, saved: false });
  try {
    const rows = await db.insert(inquiries).values(lead)
      .onConflictDoNothing({ target: inquiries.id }).returning({ id: inquiries.id });
    return Response.json({ ok: true, id: lead.id, duplicate: !rows.length }, { status: rows.length ? 201 : 200 });
  } catch {
    return Response.json({ error: "Storage unavailable" }, { status: 503 });
  }
}

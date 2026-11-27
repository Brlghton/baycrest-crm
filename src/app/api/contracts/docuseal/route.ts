import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { contractDrafts } from "@/db/schema";
import { refreshDraftStatus } from "@/lib/contract-store";
import { webhookSubmissionId } from "@/lib/contracts";
import { docusealConnected } from "@/lib/docuseal";
import { secretsEqual } from "@/lib/password";

export const dynamic = "force-dynamic";

/**
 * DocuSeal account webhook. Authenticated by the shared secret in the
 * x-baycrest-webhook-secret header (set as a webhook secret in the DocuSeal console)
 * or a token query parameter. Events for submissions the CRM did not create are ignored.
 */
function authorize(request: Request) {
  const expected = process.env.DOCUSEAL_WEBHOOK_SECRET ?? "";
  const header = request.headers.get("x-baycrest-webhook-secret") ?? "";
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const provided = (header || token).slice(0, 500);
  return Boolean(expected && provided && secretsEqual(provided, expected));
}

type SubmitterEvent = {
  role?: string;
  status?: string;
  opened_at?: string | null;
  completed_at?: string | null;
  declined_at?: string | null;
};

function when(value: unknown) {
  if (typeof value !== "string" || !value) return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export async function POST(request: Request) {
  if (!authorize(request)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 2_000_000) {
      return NextResponse.json({ ok: false, error: "Payload is too large." }, { status: 413 });
    }
    body = raw ? JSON.parse(raw) : null;
  } catch {
    return NextResponse.json({ ok: false, error: "Expected a JSON object." }, { status: 400 });
  }

  const submissionId = webhookSubmissionId(body);
  const eventType = String((body as { event_type?: unknown } | null)?.event_type ?? "").slice(0, 60);
  if (!submissionId) return NextResponse.json({ ok: true, matched: false });

  try {
    const [draft] = await db
      .select()
      .from(contractDrafts)
      .where(eq(contractDrafts.docusealSubmissionId, submissionId))
      .limit(1);
    if (!draft) return NextResponse.json({ ok: true, matched: false });

    // Apply what the event says right away, then confirm against the API when connected.
    const data = ((body as { data?: unknown }).data ?? {}) as SubmitterEvent & { status?: string; archived_at?: string };
    const patch: Partial<typeof contractDrafts.$inferInsert> = { lastEvent: eventType || null, updatedAt: new Date() };
    if (eventType.startsWith("form.")) {
      if (data.role === "Baycrest") {
        if (data.status) patch.baycrestStatus = data.status;
        if (when(data.completed_at)) patch.baycrestSignedAt = when(data.completed_at);
      } else if (data.role === "Firm") {
        if (data.status) patch.firmStatus = data.status;
        if (when(data.opened_at)) patch.firmViewedAt = when(data.opened_at);
        if (when(data.completed_at)) patch.firmSignedAt = when(data.completed_at);
      }
      if (eventType === "form.declined") {
        patch.docusealStatus = "declined";
        patch.declinedAt = when(data.declined_at) ?? new Date();
      }
    } else if (eventType === "submission.completed") {
      patch.docusealStatus = "completed";
      patch.completedAt = new Date();
    } else if (eventType === "submission.expired") {
      patch.docusealStatus = "expired";
    } else if (eventType === "submission.archived") {
      patch.archivedAt = when(data.archived_at) ?? new Date();
    }
    const [updated] = await db.update(contractDrafts).set(patch).where(eq(contractDrafts.id, draft.id)).returning();

    if (docusealConnected()) await refreshDraftStatus(updated);
    return NextResponse.json({ ok: true, matched: true });
  } catch (error) {
    console.error("docuseal webhook failed", error);
    return NextResponse.json({ ok: false, error: "Could not store the event." }, { status: 500 });
  }
}

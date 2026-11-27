import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { DOCUSEAL_TEMPLATE_ID } from "@/lib/contracts";
import { docusealConnected, getTemplate } from "@/lib/docuseal";

export const dynamic = "force-dynamic";

/** Signed in only. Read only check that the DocuSeal key can see the services agreement template. */
export async function GET() {
  await requireSession();
  if (!docusealConnected()) return NextResponse.json({ ok: false, connected: false });
  try {
    const t = await getTemplate(DOCUSEAL_TEMPLATE_ID);
    return NextResponse.json({
      ok: true,
      connected: true,
      templateId: t.id,
      templateName: t.name,
      archived: Boolean(t.archived_at),
      fieldCount: t.fields?.length ?? 0,
      roles: (t.submitters ?? []).map((s) => s.name),
    });
  } catch (error) {
    const status = (error as { status?: number }).status ?? 0;
    const message = error instanceof Error ? error.message : "DocuSeal failed.";
    return NextResponse.json({ ok: false, connected: true, status, error: message });
  }
}

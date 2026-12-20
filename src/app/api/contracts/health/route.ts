import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { CONTRACT_PLANS, DOCUSEAL_TEMPLATE_IDS } from "@/lib/contracts";
import { docusealConnected, getTemplate } from "@/lib/docuseal";

export const dynamic = "force-dynamic";

function planFor(templateId: number) {
  return templateId === CONTRACT_PLANS.partial.templateId ? "partial" : "upfront";
}

/** Signed in only. Read only check that the DocuSeal key can see both active agreement templates. */
export async function GET() {
  await requireSession();
  if (!docusealConnected()) return NextResponse.json({ ok: false, connected: false });
  const templates = [];
  for (const id of DOCUSEAL_TEMPLATE_IDS) {
    try {
      const t = await getTemplate(id);
      templates.push({
        plan: planFor(id),
        templateId: t.id,
        templateName: t.name,
        archived: Boolean(t.archived_at),
        fieldCount: t.fields?.length ?? 0,
        roles: (t.submitters ?? []).map((s) => s.name),
      });
    } catch (error) {
      const status = (error as { status?: number }).status ?? 0;
      const message = error instanceof Error ? error.message : "DocuSeal failed.";
      return NextResponse.json({ ok: false, connected: true, status, templateId: id, error: message, templates });
    }
  }
  const archived = templates.some((t) => t.archived);
  return NextResponse.json({
    ok: !archived,
    connected: true,
    templates,
    templateId: templates[0]?.templateId,
    templateName: templates[0]?.templateName,
    archived,
    fieldCount: templates[0]?.fieldCount,
    roles: templates[0]?.roles,
  });
}

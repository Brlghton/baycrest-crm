import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { CONTRACT_PLANS, isPlanReady, type ContractPlan } from "@/lib/contracts";
import { docusealConnected, getTemplate } from "@/lib/docuseal";

export const dynamic = "force-dynamic";

/** Signed in only. Read only check that the DocuSeal key can see every agreement template that is set up. */
export async function GET() {
  await requireSession();
  if (!docusealConnected()) return NextResponse.json({ ok: false, connected: false });
  const templates = [];
  const plans = Object.keys(CONTRACT_PLANS) as ContractPlan[];
  const notReady = plans.filter((plan) => !isPlanReady(plan));
  for (const plan of plans) {
    const id = CONTRACT_PLANS[plan].templateId;
    if (id === null) continue;
    try {
      const t = await getTemplate(id);
      templates.push({
        plan,
        templateId: t.id,
        templateName: t.name,
        archived: Boolean(t.archived_at),
        fieldCount: t.fields?.length ?? 0,
        roles: (t.submitters ?? []).map((s) => s.name),
      });
    } catch (error) {
      const status = (error as { status?: number }).status ?? 0;
      const message = error instanceof Error ? error.message : "DocuSeal failed.";
      return NextResponse.json({ ok: false, connected: true, status, templateId: id, error: message, templates, notReady });
    }
  }
  const archived = templates.some((t) => t.archived);
  return NextResponse.json({
    ok: !archived,
    connected: true,
    templates,
    notReady,
    templateId: templates[0]?.templateId,
    templateName: templates[0]?.templateName,
    archived,
    fieldCount: templates[0]?.fieldCount,
    roles: templates[0]?.roles,
  });
}

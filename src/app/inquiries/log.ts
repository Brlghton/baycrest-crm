"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { inquiries, inboundCalls } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { isUuid } from "@/lib/text";
import { results, stage, type Result } from "@/lib/triage";

export async function logCall(id: string, result: Result, attempt: string) {
  await requireSession();
  if (!isUuid(id) || !isUuid(attempt) || !Object.hasOwn(results, result)) return { ok: false };
  await db.transaction(async tx => {
    const added = await tx.insert(inboundCalls).values({ id: attempt, inquiryId: id, result })
      .onConflictDoNothing().returning({id: inboundCalls.id});
    if (!added.length) return;
    await tx.update(inquiries).set({
      status: stage(result), updatedAt: new Date(),
      ...(result === "booked" ? { contractsRemovedAt: null } : {}),
    }).where(eq(inquiries.id, id));
  });
  revalidatePath("/inquiries");
  revalidatePath("/contracts");
  return { ok: true };
}

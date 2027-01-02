"use server";

import { and, asc, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { contractDrafts, inquiries, smsMessages } from "@/db/schema";
import { setIntakeSwitch } from "@/lib/intake/settings";
import { requireSession } from "@/lib/auth";
import { deletionBlock } from "@/lib/inquiry-deletion";
import { isInquiryStatus } from "@/lib/inquiries";
import { clip, isUuid } from "@/lib/text";

function back(id: string, error?: string): never {
  const params = new URLSearchParams({ id });
  if (error) params.set("error", error);
  redirect(`/inquiries?${params.toString()}`);
}

export async function updateInquiryStatus(formData: FormData) {
  await requireSession();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!isUuid(id)) back(id, "save");
  if (!isInquiryStatus(status)) back(id, "save");

  await db
    .update(inquiries)
    .set({ status, updatedAt: new Date() })
    .where(eq(inquiries.id, id));
  revalidatePath("/inquiries");
  back(id);
}

export async function updateInquiryNotes(formData: FormData) {
  await requireSession();
  const id = String(formData.get("id") ?? "");
  if (!isUuid(id)) redirect("/inquiries?error=save");
  const notes = clip(formData.get("notes"), 20000) ?? "";

  await db
    .update(inquiries)
    .set({ notes, updatedAt: new Date() })
    .where(eq(inquiries.id, id));
  revalidatePath("/inquiries");
  back(id);
}

export async function deleteInquiry(formData: FormData) {
  await requireSession();
  const id = String(formData.get("id") ?? "");
  if (!isUuid(id)) redirect("/inquiries");
  const result = await removeInquiry(id);
  if (!result.ok) back(id, "delete");
  redirect("/inquiries");
}

export async function setInquiryStatus(id: string, status: string) {
  await requireSession();
  if (!isUuid(id) || !isInquiryStatus(status)) return { ok: false as const };
  await db.update(inquiries).set({ status, updatedAt: new Date() }).where(eq(inquiries.id, id));
  revalidatePath("/inquiries");
  return { ok: true as const };
}

export async function saveInquiryNotes(id: string, notes: string) {
  await requireSession();
  if (!isUuid(id)) return { ok: false as const };
  await db
    .update(inquiries)
    .set({ notes: clip(notes, 20000) ?? "", updatedAt: new Date() })
    .where(eq(inquiries.id, id));
  revalidatePath("/inquiries");
  return { ok: true as const };
}

export async function removeInquiry(id: string) {
  return removeInquiries([id]);
}

export async function removeInquiries(ids: string[]) {
  await requireSession();
  if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== "string" || !isUuid(id))) {
    return { ok: false, reason: "invalid" } as const;
  }
  const clean = [...new Set(ids)];
  const result = await db.transaction(async tx => {
    // Lock parents before checking drafts so a concurrent FK insert cannot be cascaded away.
    const rows = await tx.select({ id: inquiries.id, removed: inquiries.contractsRemovedAt }).from(inquiries)
      .where(inArray(inquiries.id, clean)).orderBy(inquiries.id).for("update");
    if (rows.length !== clean.length) return { ok: false, reason: "missing" } as const;
    // Hold both locks through the cascade. Any protected draft blocks the entire batch.
    const drafts = await tx.select().from(contractDrafts)
      .where(inArray(contractDrafts.inquiryId, clean)).orderBy(contractDrafts.inquiryId).for("update");
    const removed = new Set(rows.filter(row => row.removed !== null).map(row => row.id));
    const reason = deletionBlock(removed, drafts);
    if (reason) return { ok: false, reason } as const;
    await tx.delete(inquiries).where(inArray(inquiries.id, clean));
    return { ok: true } as const;
  });
  if (result.ok) {
    revalidatePath("/inquiries");
    revalidatePath("/contracts");
    revalidatePath("/outreach");
  }
  return result;
}

export async function setAutoTexting(on: boolean) {
  await requireSession();
  await setIntakeSwitch(on);
  revalidatePath("/inquiries");
  return { ok: true as const };
}

export async function loadInquiryTexts(id: string) {
  await requireSession();
  if (!isUuid(id)) return [];
  return db
    .select()
    .from(smsMessages)
    .where(eq(smsMessages.inquiryId, id))
    .orderBy(asc(smsMessages.createdAt))
    .limit(200);
}

/** Stop any further auto texts for this inquiry. Brighton handles it by hand. */
export async function stopInquiryTexts(id: string) {
  await requireSession();
  if (!isUuid(id)) return { ok: false as const };
  await db
    .update(inquiries)
    .set({ smsState: "done", smsNote: "Stopped by Brighton", updatedAt: new Date() })
    .where(and(eq(inquiries.id, id), inArray(inquiries.smsState, ["pending", "first_sent", "error"])));
  revalidatePath("/inquiries");
  return { ok: true as const };
}

export async function clearNeedsBrighton(id: string) {
  await requireSession();
  if (!isUuid(id)) return { ok: false as const };
  await db.update(inquiries).set({ smsNeedsBrighton: false, updatedAt: new Date() }).where(eq(inquiries.id, id));
  revalidatePath("/inquiries");
  return { ok: true as const };
}

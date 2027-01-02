"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { inquiries, inboundCalls } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { clip, isUuid } from "@/lib/text";
import { callOptions, stage, type Result } from "@/lib/triage";
import {
  closingResults,
  type ClosingResult,
  outcomes,
  reached,
  type Attendance,
} from "@/lib/inbound-metrics";

const validTime = (t: number) => Number.isSafeInteger(t) && t > 0 && t < 8640000000000000;

export async function logCall(
  id: string,
  result: Result,
  attempt: string,
  triage: boolean,
  closing: number | null,
  details: { receptionist?: string; notes?: string; recap?: string; calledAt?: number | null } = {},
) {
  await requireSession();
  if (
    !isUuid(id) ||
    !isUuid(attempt) ||
    !callOptions.some((key) => key === result) ||
    typeof triage !== "boolean" ||
    (triage && !reached(result)) ||
    (result === "booked" ? !closing || !validTime(closing) : closing !== null) ||
    !details || typeof details !== "object"
  )
    return { ok: false };
  const calledAt =
    typeof details.calledAt === "number" && validTime(details.calledAt) && result !== "booked"
      ? new Date(details.calledAt)
      : null;
  await db.transaction(async (tx) => {
    const added = await tx
      .insert(inboundCalls)
      .values({
        id: attempt,
        inquiryId: id,
        result,
        triageCompleted: triage,
        closingAt: closing ? new Date(closing) : null,
        attendance: closing ? "scheduled" : null,
        receptionist: result === "reception" ? clip(details.receptionist, 200) : null,
        callNotes: result === "reception" ? clip(details.notes, 2000) : null,
        recap: result === "undecided" ? clip(details.recap, 2000) : null,
        calledAt,
      })
      .onConflictDoNothing()
      .returning({ id: inboundCalls.id });
    if (!added.length) return;
    await tx
      .update(inquiries)
      .set({
        status: stage(result),
        updatedAt: new Date(),
        ...(result === "booked" ? { contractsRemovedAt: null } : {}),
      })
      .where(eq(inquiries.id, id));
  });
  revalidatePath("/inquiries");
  revalidatePath("/contracts");
  return { ok: true };
}

export async function updateCall(
  id: string,
  callId: string,
  triage: boolean | null,
  closing: number | null,
  attendance: Attendance | null,
  closingResult: ClosingResult | null = null,
) {
  await requireSession();
  if (!isUuid(id) || !isUuid(callId) || (triage !== null && typeof triage !== "boolean"))
    return { ok: false };
  if (closingResult !== null && (attendance !== "attended" || !closingResults.includes(closingResult)))
    return { ok: false };
  const where = and(eq(inboundCalls.id, callId), eq(inboundCalls.inquiryId, id));
  const [call] = await db.select({ result: inboundCalls.result }).from(inboundCalls).where(where);
  if (!call || !reached(call.result)) return { ok: false };
  if (call.result === "booked") {
    if (
      !attendance ||
      !outcomes.includes(attendance) ||
      !closing ||
      !validTime(closing) ||
      ((attendance === "attended" || attendance === "no_show") && closing > Date.now())
    )
      return { ok: false };
  } else if (closing !== null || attendance !== null) return { ok: false };
  const changed = await db
    .update(inboundCalls)
    .set({
      triageCompleted: triage,
      closingAt: closing ? new Date(closing) : null,
      attendance,
      closingResult,
    })
    .where(where)
    .returning({ id: inboundCalls.id });
  revalidatePath("/inquiries");
  return { ok: changed.length === 1 };
}

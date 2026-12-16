"use server";

import { send } from "@vercel/queue";
import { and, eq, isNull, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { loadFlowTemplates, loadOutreach } from "@/db/queries";
import { prospects } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { appTimeZone, todayISO } from "@/lib/dates";
import { mergeTemplate, todayBatch } from "@/lib/flow";
import { accessToken, gmailStatus, sendMessage } from "@/lib/gmail";
import { mailtoHref } from "@/lib/links";
import { isUuid } from "@/lib/text";
import { canStartSending, delaySeconds, planTimes, SEND_TOPIC, summarize, type SendItem } from "@/lib/send-queue";
import { changeSendQueue } from "@/lib/send-runner";

/** Today's unsent people with a usable email, with the exact wording each would get. */
async function todaysEmails() {
  const [{ people }, templates] = await Promise.all([loadOutreach(), loadFlowTemplates()]);
  const zone = appTimeZone();
  const seen = new Set<string>();
  return todayBatch(people, "email", todayISO(new Date(), zone), zone).flatMap((person) => {
    const to = person.email?.trim() ?? "";
    if ((person.emailFlow && person.emailFlow !== "pending") || !mailtoHref(to) || seen.has(to.toLowerCase())) return [];
    seen.add(to.toLowerCase());
    return [{ id: person.id, name: person.name, firm: person.firm ?? "", to, subject: mergeTemplate(templates.emailSubject, person), body: mergeTemplate(templates.emailBody, person) }];
  });
}

export async function previewSend() {
  await requireSession();
  return todaysEmails();
}

/** Queues only the people ticked on the confirm screen. Vercel Queues delivers each at its time. */
export async function startSend(ids: string[]) {
  await requireSession();
  const now = new Date();
  if (!canStartSending(now, appTimeZone())) return { ok: false as const, error: "Start sending on a weekday between 8 AM and 4 PM Eastern." };
  if ((await gmailStatus()) !== "connected") return { ok: false as const, error: "Connect Gmail first." };
  const wanted = new Set(ids);
  const emails = (await todaysEmails()).filter((email) => wanted.has(email.id));
  if (!emails.length) return { ok: false as const, error: "Nobody left to send to today." };
  const times = planTimes(emails.length, now);
  const items: SendItem[] = emails.map(({ id, name, to, subject, body }, i) => ({ id, name, to, subject, body, sendAt: times[i], status: "waiting" }));
  const started = await changeSendQueue((queue) =>
    summarize(queue, now).running ? { queue, result: false } : { queue: { createdAt: now.toISOString(), items }, result: true },
  );
  if (!started) return { ok: false as const, error: "A send is already running." };
  const batch = now.toISOString();
  try {
    for (const item of items) await send(SEND_TOPIC, { batch, id: item.id }, { delaySeconds: delaySeconds(item, new Date()) });
  } catch (error) {
    console.error("queueing failed", error instanceof Error ? error.message : "unknown");
    // Stop the whole batch, so a half queued list never looks like it is still running.
    await stopSend();
    return { ok: false as const, error: "Vercel could not schedule the emails, so the rest were stopped." };
  }
  revalidatePath("/outreach/email");
  return { ok: true as const };
}

export async function stopSend() {
  await requireSession();
  await changeSendQueue((queue) => ({
    queue: { ...queue, items: queue.items.map((item) => (item.status === "waiting" ? { ...item, status: "skipped" as const } : item)) },
    result: null,
  }));
  revalidatePath("/outreach/email");
}

/** The pop-up's Send button: one email, sent now from the connected Gmail account. */
export async function sendOne(id: string, mail: { to: string; cc: string; subject: string; body: string }) {
  await requireSession();
  const fail = (error: string) => ({ ok: false as const, error });
  const to = mail.to.trim();
  const cc = mail.cc.split(",").map((address) => address.trim()).filter(Boolean);
  const subject = mail.subject.trim();
  const body = mail.body.trim();
  if (!isUuid(id) || !mailtoHref(to)) return fail("Check the To address.");
  if (cc.some((address) => !mailtoHref(address))) return fail("Check the CC address.");
  if (!subject || !body) return fail("The subject and message can't be empty.");

  let token: string;
  try {
    token = await accessToken();
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Gmail is not connected.");
  }

  // Claim the person first, so a double click or a running batch cannot send a second copy.
  const now = new Date();
  const claimed = await db
    .update(prospects)
    .set({ emailFlow: "sent", emailSentAt: now, email: to, outreachType: "interview", lastTouchedAt: now, updatedAt: now })
    .where(and(eq(prospects.id, id), or(isNull(prospects.emailFlow), eq(prospects.emailFlow, "pending"))))
    .returning({ id: prospects.id });
  if (!claimed.length) return fail("This person was already marked as sent.");

  try {
    const sent = await sendMessage({ to, cc: cc.join(", "), subject, body }, token);
    await db.update(prospects).set({ gmailThreadId: sent.threadId || null, gmailMessageId: sent.messageId || null }).where(eq(prospects.id, id));
  } catch (error) {
    await db.update(prospects).set({ emailFlow: null, emailSentAt: null }).where(eq(prospects.id, id));
    return fail(error instanceof Error ? error.message : "Gmail did not send it.");
  }
  revalidatePath("/outreach/email");
  revalidatePath("/metrics");
  return { ok: true as const };
}

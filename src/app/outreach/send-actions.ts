"use server";

import { send } from "@vercel/queue";
import { revalidatePath } from "next/cache";
import { loadFlowTemplates, loadOutreach } from "@/db/queries";
import { requireSession } from "@/lib/auth";
import { appTimeZone, todayISO } from "@/lib/dates";
import { mergeTemplate, todayBatch } from "@/lib/flow";
import { gmailStatus } from "@/lib/gmail";
import { mailtoHref } from "@/lib/links";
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

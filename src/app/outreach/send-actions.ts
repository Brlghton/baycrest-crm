"use server";

import { revalidatePath } from "next/cache";
import { loadFlowTemplates, loadOutreach } from "@/db/queries";
import { requireSession } from "@/lib/auth";
import { appTimeZone, todayISO } from "@/lib/dates";
import { mergeTemplate, todayBatch } from "@/lib/flow";
import { gmailStatus } from "@/lib/gmail";
import { mailtoHref } from "@/lib/links";
import { canStartSending, planTimes, summarize, type SendItem } from "@/lib/send-queue";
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

/** Queues only the people shown on the confirm screen. The cron sends them. */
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
  revalidatePath("/outreach/email");
  return started ? { ok: true as const } : { ok: false as const, error: "A send is already running." };
}

export async function stopSend() {
  await requireSession();
  await changeSendQueue((queue) => ({
    queue: { ...queue, items: queue.items.map((item) => (item.status === "waiting" ? { ...item, status: "skipped" as const } : item)) },
    result: null,
  }));
  revalidatePath("/outreach/email");
}

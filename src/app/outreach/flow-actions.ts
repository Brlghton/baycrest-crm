"use server";

import { asc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { appSettings, outreachStatuses, prospects } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import {
  FLOW_TEMPLATE_KEY,
  isEmailAction,
  isLiAction,
  sanitizeTemplates,
  type EmailAction,
  type FlowTemplates,
  type LiAction,
} from "@/lib/flow";
import { UNDO_LIMIT, emailRewind, liRewind, restore, snapshot, type UndoEntry } from "@/lib/undo";
import { readUndo, undoKey } from "@/lib/undo-store";
import { isUuid } from "@/lib/text";

function refresh() {
  revalidatePath("/outreach");
  revalidatePath("/outreach/email");
  revalidatePath("/metrics");
}

const LI_SAID: Record<LiAction, string> = {
  connect_note: "Request sent",
  connect_plain: "Request sent",
  accepted: "Accepted",
  interview_asked: "Messaged",
  replied: "Positive reply",
  booked: "Booked",
  not_interested: "Negative reply",
  skipped: "Skipped",
};
const EMAIL_SAID: Record<EmailAction, string> = {
  sent: "Sent",
  replied: "Positive reply",
  booked: "Booked",
  not_interested: "Negative reply",
  skipped: "Skipped",
};

async function legacyStatusId() {
  const rows = await db.select().from(outreachStatuses).orderBy(asc(outreachStatuses.position));
  return rows.find((status) => status.key === "not_contacted")?.id ?? rows[0]?.id ?? null;
}

async function writeUndo(channel: "linkedin" | "email", entries: UndoEntry[]) {
  await db
    .insert(appSettings)
    .values({ key: undoKey(channel), value: entries, updatedAt: new Date() })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: sql`excluded.value`, updatedAt: new Date() } });
}

/** Saves how a person looked before a click, for the Undo button. */
async function remember(id: string, channel: "linkedin" | "email", what: string) {
  const [row] = await db.select().from(prospects).where(eq(prospects.id, id)).limit(1);
  if (!row) return;
  const entry = { id, label: `${row.name || "No name"} ${what}`, before: snapshot(row, channel) };
  await writeUndo(channel, [...(await readUndo(channel)), entry].slice(-UNDO_LIMIT));
}

/** Puts the last status click back the way it was. An email that already went out stays sent. */
export async function undoLast(channel: "linkedin" | "email") {
  await requireSession();
  if (channel !== "linkedin" && channel !== "email") return;
  const entries = await readUndo(channel);
  const last = entries.pop();
  if (!last) return;
  await db.update(prospects).set({ ...restore(last.before, channel), updatedAt: new Date() }).where(eq(prospects.id, last.id));
  await writeUndo(channel, entries);
  refresh();
}

export async function saveFlowTemplates(input: FlowTemplates) {
  await requireSession();
  const value = sanitizeTemplates(input);
  await db
    .insert(appSettings)
    .values({ key: FLOW_TEMPLATE_KEY, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: sql`excluded.value`, updatedAt: new Date() } });
  refresh();
  return value;
}

export async function addFlowPerson(input: Record<string, string> = {}) {
  await requireSession();
  const statusId = await legacyStatusId();
  if (!statusId) return;
  const clean = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, 500) : "");
  await db.insert(prospects).values({
    name: clean(input.name),
    firm: clean(input.firm) || null,
    linkedinUrl: clean(input.linkedinUrl) || null,
    email: clean(input.email) || null,
    statusId,
    statusChangedAt: new Date(),
  });
  refresh();
}

export async function setLinkedinFlow(id: string, action: LiAction) {
  await requireSession();
  if (!isUuid(id) || !isLiAction(action)) return;
  const [row] = await db
    .select({
      liConnectSentAt: prospects.liConnectSentAt,
      liAcceptedAt: prospects.liAcceptedAt,
      liInterviewAskedAt: prospects.liInterviewAskedAt,
      liRepliedAt: prospects.liRepliedAt,
      liBookedAt: prospects.liBookedAt,
      liSkippedAt: prospects.liSkippedAt,
    })
    .from(prospects)
    .where(eq(prospects.id, id))
    .limit(1);
  if (!row) return;
  await remember(id, "linkedin", `marked ${LI_SAID[action]}`);
  const now = new Date();
  const patch: Partial<typeof prospects.$inferInsert> = { updatedAt: now, lastTouchedAt: now, ...liRewind(action) };
  if (action === "connect_note" || action === "connect_plain") {
    patch.liFlow = "connect_sent";
    patch.liConnectNote = action === "connect_note";
    if (!row.liConnectSentAt) patch.liConnectSentAt = now;
  } else if (action === "accepted") {
    patch.liFlow = "accepted";
    if (!row.liAcceptedAt) patch.liAcceptedAt = now;
  } else if (action === "interview_asked") {
    patch.liFlow = "interview_asked";
    if (!row.liInterviewAskedAt) patch.liInterviewAskedAt = now;
  } else if (action === "replied") {
    patch.liFlow = "replied";
    if (!row.liRepliedAt) patch.liRepliedAt = now;
  } else if (action === "booked") {
    patch.liFlow = "booked";
    if (!row.liBookedAt) patch.liBookedAt = now;
  } else if (action === "not_interested") {
    patch.liFlow = "not_interested";
    if (!row.liRepliedAt) patch.liRepliedAt = now;
  } else if (action === "skipped") {
    patch.liFlow = "skipped";
    if (!row.liSkippedAt) patch.liSkippedAt = now;
  }
  await db.update(prospects).set(patch).where(eq(prospects.id, id));
  refresh();
}

export async function setEmailFlow(id: string, action: EmailAction) {
  await requireSession();
  if (!isUuid(id) || !isEmailAction(action)) return;
  const [row] = await db
    .select({
      emailSentAt: prospects.emailSentAt,
      emailRepliedAt: prospects.emailRepliedAt,
      emailBookedAt: prospects.emailBookedAt,
      emailPassedAt: prospects.emailPassedAt,
    })
    .from(prospects)
    .where(eq(prospects.id, id))
    .limit(1);
  if (!row) return;
  const now = new Date();
  await remember(id, "email", `marked ${EMAIL_SAID[action]}`);
  const patch: Partial<typeof prospects.$inferInsert> = { updatedAt: now, lastTouchedAt: now, emailFlow: action, ...emailRewind(action) };
  if (action === "sent" && !row.emailSentAt) patch.emailSentAt = now;
  if ((action === "replied" || action === "not_interested") && !row.emailRepliedAt) patch.emailRepliedAt = now;
  if (action === "booked" && !row.emailBookedAt) patch.emailBookedAt = now;
  if ((action === "not_interested" || action === "skipped") && !row.emailPassedAt) patch.emailPassedAt = now;
  await db.update(prospects).set(patch).where(eq(prospects.id, id));
  refresh();
}

/** The one LinkedIn follow up went out, so they leave today's follow up list. */
export async function markFollowedUp(id: string) {
  await requireSession();
  if (!isUuid(id)) return;
  await remember(id, "linkedin", "marked followed up");
  const now = new Date();
  await db.update(prospects).set({ liFollowedUpAt: now, lastTouchedAt: now, updatedAt: now }).where(eq(prospects.id, id));
  refresh();
}

/** Takes back a mistaken Connect, Mark sent or Skip, so the person returns to the queue. */
export async function undoFlow(id: string, channel: "linkedin" | "email") {
  await requireSession();
  if (!isUuid(id)) return;
  await remember(id, channel, "cleared");
  const patch: Partial<typeof prospects.$inferInsert> =
    channel === "linkedin"
      ? { liFlow: null, liConnectNote: null, liSkippedAt: null, ...liRewind("connect_plain"), liConnectSentAt: null }
      : {
          emailFlow: null,
          emailSentAt: null,
          emailPassedAt: null,
          emailRepliedAt: null,
          emailBookedAt: null,
          emailTheirLastAt: null,
          emailMyLastAt: null,
          emailReplyThreadId: null,
        };
  await db.update(prospects).set({ ...patch, updatedAt: new Date() }).where(eq(prospects.id, id));
  refresh();
}

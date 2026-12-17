import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import type { UndoEntry } from "./undo";

export const undoKey = (channel: "linkedin" | "email") => `undo_${channel}_v1`;

export async function readUndo(channel: "linkedin" | "email"): Promise<UndoEntry[]> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, undoKey(channel))).limit(1);
  return Array.isArray(row?.value) ? (row.value as UndoEntry[]) : [];
}

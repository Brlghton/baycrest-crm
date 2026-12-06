import "server-only";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, prospects } from "@/db/schema";
import { appTimeZone, todayISO } from "./dates";
import {
  DEFAULT_EMAIL_BATCH,
  LINKEDIN_BATCH,
  batchNeed,
  clampBatchSize,
  isEmailQueue,
  isLinkedinQueue,
  pickBatch,
  sortEmailQueue,
  type BatchSizes,
} from "./queues";

const SIZES_KEY = "outreach_email_batch";
const DAY_KEY = "outreach_batch_day";

export async function readEmailBatchSizes(): Promise<BatchSizes> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, SIZES_KEY)).limit(1);
  const value = (row?.value ?? {}) as Partial<BatchSizes>;
  return {
    pitch: clampBatchSize(value.pitch ?? DEFAULT_EMAIL_BATCH.pitch, DEFAULT_EMAIL_BATCH.pitch),
    interview: clampBatchSize(value.interview ?? DEFAULT_EMAIL_BATCH.interview, DEFAULT_EMAIL_BATCH.interview),
  };
}

export async function saveEmailBatchSizes(sizes: BatchSizes) {
  const value = { pitch: clampBatchSize(sizes.pitch, DEFAULT_EMAIL_BATCH.pitch), interview: clampBatchSize(sizes.interview, DEFAULT_EMAIL_BATCH.interview) };
  await db
    .insert(appSettings)
    .values({ key: SIZES_KEY, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: sql`excluded.value`, updatedAt: new Date() } });
  return value;
}

/** True for the first caller of the day only, so two page loads never build two batches. */
async function claimDay(today: string) {
  const rows = await db.execute(sql`
    insert into app_settings (key, value, updated_at) values (${DAY_KEY}, ${JSON.stringify(today)}::jsonb, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
    where app_settings.value is distinct from excluded.value
    returning key`);
  return rows.length > 0;
}

type QueueRow = { id: string; outreachType: string | null; loomUrl: string | null };

async function topUp(queue: QueueRow[], sizes: BatchSizes, today: string) {
  const need = batchNeed(queue, sizes);
  const { pitch, interview } = pickBatch(
    queue.filter((p) => !p.outreachType),
    need,
  );
  const now = new Date();
  for (const [type, rows] of [["pitch", pitch], ["interview", interview]] as const) {
    if (rows.length === 0) continue;
    await db
      .update(prospects)
      .set({ outreachType: type, batchDate: today, updatedAt: now })
      .where(and(inArray(prospects.id, rows.map((r) => r.id)), isNull(prospects.outreachType)));
  }
  return pitch.length + interview.length;
}

/**
 * Tags the next people in each queue as interview or pitch, once a day (or right away when the
 * sizes change). Email: the saved sizes. LinkedIn: 10 and 10. People tagged earlier and not yet
 * sent count toward today's sizes, so the queue never piles up.
 */
export async function ensureDailyBatches(options: { force?: boolean } = {}) {
  const today = todayISO(new Date(), appTimeZone());
  if (!options.force && !(await claimDay(today))) return 0;
  const sizes = await readEmailBatchSizes();
  const rows = await db
    .select({
      id: prospects.id,
      name: prospects.name,
      listTag: prospects.listTag,
      notes: prospects.notes,
      linkedinStatus: prospects.linkedinStatus,
      linkedinUrl: prospects.linkedinUrl,
      step: prospects.step,
      outcome: prospects.outcome,
      email: prospects.email,
      metaAds: prospects.metaAds,
      metaAdsUrl: prospects.metaAdsUrl,
      loomUrl: prospects.loomUrl,
      outreachType: prospects.outreachType,
    })
    .from(prospects);
  const email = await topUp(sortEmailQueue(rows.filter(isEmailQueue)), sizes, today);
  const linkedin = await topUp(sortEmailQueue(rows.filter(isLinkedinQueue)), LINKEDIN_BATCH, today);
  return email + linkedin;
}

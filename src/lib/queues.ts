import { mailtoHref, safeWebUrl } from "./links";
import { hasReplied } from "./outcomes";
import { isRejected } from "./verify-flags";

/** Untagged rows are the original Outreach prospects from before the Email and LinkedIn lists. */
export function isOriginalProspect(p: { listTag?: string | null }) {
  return !p.listTag;
}

/** Email Queue: the Email list, plus original prospects who have a usable email and have not been sent a Loom or replied. */
export function isEmailQueue(p: { listTag?: string | null; step?: string | null; outcome?: string | null; email?: string | null }) {
  return (p.listTag === "Email list" || isOriginalProspect(p)) && !p.step && !hasReplied(p.outcome) && !!mailtoHref(p.email);
}

export function isLinkedinQueue(p: {
  listTag?: string | null;
  notes?: string | null;
  linkedinStatus?: string | null;
  step?: string | null;
  outcome?: string | null;
  linkedinUrl?: string | null;
}) {
  return (
    p.listTag === "LinkedIn list" &&
    !isRejected(p) &&
    p.linkedinStatus === "not_connected" &&
    !p.step &&
    !hasReplied(p.outcome) &&
    !!safeWebUrl(p.linkedinUrl)
  );
}

export function isWaitingForAccept(p: { listTag?: string | null; linkedinStatus?: string | null; step?: string | null; outcome?: string | null }) {
  return p.listTag === "LinkedIn list" && p.linkedinStatus === "invite_sent" && !p.step && !hasReplied(p.outcome);
}

/** LinkedIn-list people who accepted and still need a Loom. Originals and Email-list people stay in Email Queue instead. */
export function needsLoomNow(p: { listTag?: string | null; linkedinStatus?: string | null; step?: string | null; outcome?: string | null }) {
  return p.listTag === "LinkedIn list" && p.linkedinStatus === "connected" && !p.step && !hasReplied(p.outcome);
}

/** Prefer the 6-month Ad Library link; fall back to the older Meta ads field when it already holds a URL. */
export function metaAdsHref(p: { metaAdsUrl?: string | null; metaAds?: string | null }) {
  return safeWebUrl(p.metaAdsUrl) ?? safeWebUrl(p.metaAds);
}

/** Link when a URL is known; otherwise "Yes" if that is what was stored. */
export function metaAdsLabel(p: { metaAdsUrl?: string | null; metaAds?: string | null }): "View ads" | "Yes" | "" {
  if (metaAdsHref(p)) return "View ads";
  const raw = (p.metaAdsUrl ?? p.metaAds ?? "").trim();
  return /^yes$/i.test(raw) ? "Yes" : "";
}

/** True when the Meta ads column would show a link or "Yes". */
export function hasMetaAds(p: { metaAdsUrl?: string | null; metaAds?: string | null }) {
  return metaAdsLabel(p) !== "";
}

/**
 * Email Queue order: people with Meta ads first, then the previous order
 * (originals ahead of list rows, then name) within each group.
 */
export function compareEmailQueue(
  a: { name: string; listTag?: string | null; metaAdsUrl?: string | null; metaAds?: string | null },
  b: { name: string; listTag?: string | null; metaAdsUrl?: string | null; metaAds?: string | null },
) {
  return (
    Number(hasMetaAds(b)) - Number(hasMetaAds(a)) ||
    Number(isOriginalProspect(b)) - Number(isOriginalProspect(a)) ||
    a.name.localeCompare(b.name)
  );
}

export function sortEmailQueue<T extends { name: string; listTag?: string | null; metaAdsUrl?: string | null; metaAds?: string | null }>(rows: T[]) {
  return [...rows].sort(compareEmailQueue);
}

/** Default daily batch sizes. Email sizes are adjustable in the CRM (saved in app_settings). */
export const DEFAULT_EMAIL_BATCH = { pitch: 10, interview: 30 } as const;
/** LinkedIn sends at most 20 connection requests a day: 10 interview, 10 pitch. */
export const LINKEDIN_BATCH = { pitch: 10, interview: 10 } as const;

export type BatchSizes = { pitch: number; interview: number };

export function clampBatchSize(value: unknown, fallback: number) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), 500) : fallback;
}

/**
 * Splits the next people in queue order into the two tags. Anyone who already has a Loom link
 * pasted is pitch. The rest alternate pitch, interview, pitch... down the (ads first) order, so
 * both tags get an even share of firms running ads; once one tag is full the other takes the rest.
 */
export function pickBatch<T extends { loomUrl?: string | null }>(pool: T[], need: BatchSizes) {
  const pitch: T[] = [];
  const interview: T[] = [];
  let needPitch = Math.max(0, need.pitch);
  let needInterview = Math.max(0, need.interview);
  const rest: T[] = [];
  for (const p of pool) {
    if ((p.loomUrl ?? "").trim() && needPitch > 0) {
      pitch.push(p);
      needPitch--;
    } else rest.push(p);
  }
  let turn: "pitch" | "interview" = "pitch";
  for (const p of rest) {
    if (needPitch <= 0 && needInterview <= 0) break;
    const take: "pitch" | "interview" = turn === "pitch" ? (needPitch > 0 ? "pitch" : "interview") : needInterview > 0 ? "interview" : "pitch";
    if (take === "pitch") {
      pitch.push(p);
      needPitch--;
    } else {
      interview.push(p);
      needInterview--;
    }
    turn = take === "pitch" ? "interview" : "pitch";
  }
  return { pitch, interview };
}

/** How many more of each tag a queue needs to reach today's sizes, counting people already tagged and still waiting. */
export function batchNeed(queue: { outreachType?: string | null }[], sizes: BatchSizes): BatchSizes {
  const waitingPitch = queue.filter((p) => p.outreachType === "pitch").length;
  const waitingInterview = queue.filter((p) => p.outreachType === "interview").length;
  return { pitch: Math.max(0, sizes.pitch - waitingPitch), interview: Math.max(0, sizes.interview - waitingInterview) };
}

/** Email-pathway follow ups that get a one click Gmail draft (days 2, 5, 9, 12), mapped to touchpoint 1 to 4. */
export const EMAIL_FOLLOW_UP_TOUCHPOINT: Record<string, number> = { follow_up_1: 1, follow_up_2: 2, follow_up_3: 3, follow_up_4: 4 };

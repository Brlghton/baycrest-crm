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

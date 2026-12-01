import { isUuid } from "./text";

export type LoomSyncPerson = {
  id: string;
  name: string;
  email?: string | null;
  firm?: string | null;
};

export type LoomStatItem = {
  id?: string;
  name?: string;
  email?: string;
  firm?: string;
  title?: string;
  loomUrl?: string;
  views?: number;
  watchSeconds?: number;
  watchPercent?: number;
  durationSeconds?: number;
  lastViewedAt?: string;
};

export type LoomMatchResult =
  | { status: "matched"; person: LoomSyncPerson }
  | { status: "unmatched" }
  | { status: "ambiguous"; candidates: LoomSyncPerson[] };

export function compactName(value: string | null | undefined) {
  return (value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function lastName(value: string | null | undefined) {
  const parts = compactName(value).split(" ").filter(Boolean);
  return parts.at(-1) ?? "";
}

function unique(people: LoomSyncPerson[]) {
  if (people.length === 1) return people[0];
  return null;
}

/** Prefer an exact id, then email, then full name, then name and firm, then a unique name in the video title. */
export function matchLoomPerson(people: LoomSyncPerson[], item: LoomStatItem): LoomMatchResult {
  if (item.id && isUuid(item.id)) {
    const person = people.find((row) => row.id === item.id);
    return person ? { status: "matched", person } : { status: "unmatched" };
  }

  const email = compactName(item.email);
  if (email) {
    const hits = people.filter((row) => compactName(row.email) === email);
    const one = unique(hits);
    if (one) return { status: "matched", person: one };
    if (hits.length > 1) return { status: "ambiguous", candidates: hits };
  }

  const name = compactName(item.name);
  const firm = compactName(item.firm);
  if (name && firm) {
    const hits = people.filter((row) => compactName(row.name) === name && compactName(row.firm) === firm);
    const one = unique(hits);
    if (one) return { status: "matched", person: one };
    if (hits.length > 1) return { status: "ambiguous", candidates: hits };
  }

  if (name) {
    const exact = people.filter((row) => compactName(row.name) === name);
    const one = unique(exact);
    if (one) return { status: "matched", person: one };
    if (exact.length > 1) return { status: "ambiguous", candidates: exact };

    const named = people.filter((row) => {
      const personName = compactName(row.name);
      return personName === name || personName.endsWith(` ${name}`) || name.endsWith(` ${personName}`);
    });
    const namedOne = unique(named);
    if (namedOne) return { status: "matched", person: namedOne };
    if (named.length > 1) return { status: "ambiguous", candidates: named };
  }

  const title = compactName(item.title);
  if (title) {
    const full = people.filter((row) => {
      const personName = compactName(row.name);
      return personName.length > 0 && (title.includes(personName) || personName.includes(title));
    });
    const fullOne = unique(full);
    if (fullOne) return { status: "matched", person: fullOne };
    if (full.length > 1) return { status: "ambiguous", candidates: full };

    const segments = title.split(" ").filter((part) => part.length > 1);
    const lastHits = people.filter((row) => {
      const last = lastName(row.name);
      return last.length > 1 && segments.includes(last);
    });
    const lastOne = unique(lastHits);
    if (lastOne) return { status: "matched", person: lastOne };
    if (lastHits.length > 1) return { status: "ambiguous", candidates: lastHits };
  }

  return { status: "unmatched" };
}

export function parseNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function parseLoomStatItem(raw: unknown): LoomStatItem | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const item: LoomStatItem = {};
  if (typeof row.id === "string" && row.id.trim()) item.id = row.id.trim();
  if (typeof row.name === "string" && row.name.trim()) item.name = row.name.trim();
  if (typeof row.email === "string" && row.email.trim()) item.email = row.email.trim();
  if (typeof row.firm === "string" && row.firm.trim()) item.firm = row.firm.trim();
  if (typeof row.title === "string" && row.title.trim()) item.title = row.title.trim();
  if (typeof row.loomUrl === "string" && row.loomUrl.trim()) item.loomUrl = row.loomUrl.trim();

  const views = parseNumber(row.views);
  if (views != null) item.views = Math.max(0, Math.round(views));

  const watchPercent = parseNumber(row.watchPercent);
  if (watchPercent != null) item.watchPercent = Math.min(100, Math.max(0, Math.round(watchPercent)));

  const durationSeconds = parseNumber(row.durationSeconds);
  if (durationSeconds != null && durationSeconds > 0) item.durationSeconds = durationSeconds;

  const watchSeconds = parseNumber(row.watchSeconds);
  if (watchSeconds != null) item.watchSeconds = Math.max(0, Math.round(watchSeconds));
  else if (item.durationSeconds != null && item.watchPercent != null) {
    item.watchSeconds = Math.round((item.durationSeconds * item.watchPercent) / 100);
  }

  if (typeof row.lastViewedAt === "string" && row.lastViewedAt.trim()) item.lastViewedAt = row.lastViewedAt.trim();

  if (!item.id && !item.name && !item.email && !item.title && !item.loomUrl) return null;
  return item;
}

export type LoomStatPatch = {
  loomViews: number;
  loomWatchPercent: number | null;
  loomWatchSeconds: number | null;
  loomLastViewedAt: Date | null;
  loomStatsSyncedAt: Date;
  updatedAt: Date;
};

export function loomStatPatch(item: LoomStatItem, syncedAt: Date): LoomStatPatch {
  const views = item.views ?? (item.watchPercent != null || item.lastViewedAt || (item.watchSeconds ?? 0) > 0 ? 1 : 0);
  const lastViewedAt = item.lastViewedAt ? new Date(item.lastViewedAt) : null;
  const validLastViewed = lastViewedAt && !Number.isNaN(lastViewedAt.getTime()) ? lastViewedAt : null;
  return {
    loomViews: views,
    loomWatchPercent: views > 0 ? (item.watchPercent ?? null) : null,
    loomWatchSeconds: views > 0 ? (item.watchSeconds ?? null) : null,
    loomLastViewedAt: views > 0 ? validLastViewed : null,
    loomStatsSyncedAt: syncedAt,
    updatedAt: syncedAt,
  };
}

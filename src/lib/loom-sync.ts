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

const TITLE_NOISE = new Set([
  "baycrest",
  "law",
  "firm",
  "llc",
  "pc",
  "pa",
  "pllc",
  "llp",
  "offices",
  "office",
  "the",
  "and",
  "of",
  "injury",
  "associates",
  "attorney",
  "attorneys",
]);

export function nameTokens(value: string | null | undefined) {
  return compactName(value).split(" ").filter((part) => part.length > 1);
}

export function distinctiveTokens(value: string | null | undefined) {
  return nameTokens(value).filter((part) => !TITLE_NOISE.has(part));
}

export function firstName(value: string | null | undefined) {
  return nameTokens(value)[0] ?? "";
}

function editDistance(a: string, b: string) {
  if (a === b) return 0;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const grid = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i += 1) grid[i][0] = i;
  for (let j = 0; j < cols; j += 1) grid[0][j] = j;
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      grid[i][j] = Math.min(grid[i - 1][j] + 1, grid[i][j - 1] + 1, grid[i - 1][j - 1] + cost);
    }
  }
  return grid[a.length][b.length];
}

/** Exact token match, or one typo when both tokens are long enough (Ellioty vs Elliott). */
export function tokensClose(a: string, b: string) {
  if (a === b) return true;
  return a.length >= 6 && b.length >= 6 && editDistance(a, b) === 1;
}

function tokenIn(haystack: string[], needle: string) {
  return haystack.some((part) => tokensClose(part, needle));
}

function pick(hits: LoomSyncPerson[]): LoomMatchResult | null {
  const one = unique(hits);
  if (one) return { status: "matched", person: one };
  if (hits.length > 1) return { status: "ambiguous", candidates: hits };
  return null;
}

/** Prefer an exact id, then email, then full name, then name and firm, then a unique name or firm in the video title. */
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

    const segments = distinctiveTokens(item.title);
    const lastHits = people.filter((row) => tokenIn(segments, lastName(row.name)));
    const lastPick = pick(lastHits);
    if (lastPick) return lastPick;

    const firstHits = people.filter((row) => tokenIn(segments, firstName(row.name)));
    const firstPick = pick(firstHits);
    if (firstPick) return firstPick;

    const firmHits = people.filter((row) => {
      const firmTokens = distinctiveTokens(row.firm);
      return segments.length > 0 && firmTokens.length > 0 && segments.every((part) => tokenIn(firmTokens, part));
    });
    const firmPick = pick(firmHits);
    if (firmPick) return firmPick;
  }

  return { status: "unmatched" };
}

export type LoomBatchResult = {
  matched: { item: LoomStatItem; person: LoomSyncPerson }[];
  unmatched: LoomStatItem[];
  ambiguous: { item: LoomStatItem; candidates: LoomSyncPerson[] }[];
};

/** Match a list of videos, then retry leftovers after unique matches have been claimed. */
export function matchLoomItems(people: LoomSyncPerson[], items: LoomStatItem[]): LoomBatchResult {
  const leftover = [...items];
  const available = [...people];
  const matched: LoomBatchResult["matched"] = [];
  let unmatched: LoomStatItem[] = [];
  let ambiguous: LoomBatchResult["ambiguous"] = [];

  while (leftover.length > 0) {
    unmatched = [];
    ambiguous = [];
    const claimed: { item: LoomStatItem; person: LoomSyncPerson }[] = [];
    for (const item of leftover) {
      const result = matchLoomPerson(available, item);
      if (result.status === "matched") claimed.push({ item, person: result.person });
      else if (result.status === "ambiguous") ambiguous.push({ item, candidates: result.candidates });
      else unmatched.push(item);
    }
    if (claimed.length === 0) break;
    for (const row of claimed) {
      matched.push(row);
      const index = available.findIndex((person) => person.id === row.person.id);
      if (index >= 0) available.splice(index, 1);
    }
    leftover.length = 0;
    leftover.push(...unmatched, ...ambiguous.map((row) => row.item));
  }

  return { matched, unmatched, ambiguous };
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

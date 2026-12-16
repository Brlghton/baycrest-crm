import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSecrets } from "@/db/schema";

/**
 * gmail.compose creates drafts and sends the queued first emails ("Send today's emails"). gmail.readonly lets the
 * reply check read tracked threads and search by sender; gmail.metadata cannot search.
 */
export const GMAIL_COMPOSE_SCOPE = "https://www.googleapis.com/auth/gmail.compose";
export const GMAIL_READ_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
export const GMAIL_SCOPE = `${GMAIL_COMPOSE_SCOPE} ${GMAIL_READ_SCOPE}`;
export const GMAIL_ACCOUNT = "brighton@baycrestgrowth.com";
const SECRET_KEY = "gmail_refresh_token";
const SCOPE_KEY = "gmail_scopes";

export function googleClient() {
  const id = process.env.GOOGLE_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

export function redirectUri(origin: string) {
  return `${origin}/api/gmail/callback`;
}

async function saveSecret(key: string, value: string) {
  await db
    .insert(appSecrets)
    .values({ key, value })
    .onConflictDoUpdate({ target: appSecrets.key, set: { value, updatedAt: new Date() } });
}

/** Saves the refresh token and the scopes Google granted with it. */
export async function saveRefreshToken(token: string, scopes = "") {
  await saveSecret(SECRET_KEY, token);
  await saveSecret(SCOPE_KEY, scopes);
}

async function readScopes() {
  const [row] = await db.select({ value: appSecrets.value }).from(appSecrets).where(eq(appSecrets.key, SCOPE_KEY));
  return (row?.value ?? "").split(/\s+/).filter(Boolean);
}

export function hasReadScope(scopes: string | string[]) {
  const list = Array.isArray(scopes) ? scopes : scopes.split(/\s+/);
  return list.includes(GMAIL_READ_SCOPE);
}

async function readRefreshToken() {
  const [row] = await db.select({ value: appSecrets.value }).from(appSecrets).where(eq(appSecrets.key, SECRET_KEY));
  return row?.value ?? process.env.GMAIL_REFRESH_TOKEN?.trim() ?? null;
}

export async function gmailStatus() {
  const client = googleClient();
  if (!client) return "no_client" as const;
  if (!(await readRefreshToken())) return "not_connected" as const;
  // A token from before the reply check lacks the read scope: Connect Gmail shows again.
  return hasReadScope(await readScopes()) ? ("connected" as const) : ("needs_scope" as const);
}

export async function exchangeCode(code: string, origin: string) {
  const client = googleClient();
  if (!client) throw new Error("Google OAuth client is not configured.");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: client.id,
      client_secret: client.secret,
      redirect_uri: redirectUri(origin),
      grant_type: "authorization_code",
    }),
  });
  const json = (await response.json()) as { refresh_token?: string; access_token?: string; scope?: string; error?: string };
  if (!response.ok || !json.access_token) throw new Error(`Google sign-in failed (${json.error ?? response.status}).`);
  return { accessToken: json.access_token, refreshToken: json.refresh_token ?? null, scope: json.scope ?? "" };
}

export async function accessToken() {
  const client = googleClient();
  if (!client) throw new Error("Gmail is not set up yet: the Google OAuth client is missing.");
  const refresh = await readRefreshToken();
  if (!refresh) throw new Error("Gmail is not connected. Press Connect Gmail first.");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: client.id, client_secret: client.secret, refresh_token: refresh, grant_type: "refresh_token" }),
  });
  const json = (await response.json()) as { access_token?: string; error?: string };
  if (!response.ok || !json.access_token) {
    throw new Error(`Gmail access expired (${json.error ?? response.status}). Press Connect Gmail again.`);
  }
  return json.access_token;
}

/** Email address of the account behind an access token. */
export async function profileEmail(token: string) {
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error("Could not read the Gmail account.");
  return ((await response.json()) as { emailAddress?: string }).emailAddress ?? "";
}

function header(value: string) {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function encodedSubject(subject: string) {
  const clean = header(subject);
  return /^[\x20-\x7e]*$/.test(clean) ? clean : `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

export type DraftMessage = {
  to: string;
  cc?: string;
  subject: string;
  body: string;
  /** Set for a follow up: the RFC Message-ID being replied to, and the thread's References chain. */
  inReplyTo?: string;
  references?: string;
};

export function buildRawMessage({ to, cc, subject, body, inReplyTo, references }: DraftMessage) {
  const lines = [
    `To: ${header(to)}`,
    ...(cc ? [`Cc: ${header(cc)}`] : []),
    `Subject: ${encodedSubject(subject)}`,
    ...(inReplyTo ? [`In-Reply-To: ${header(inReplyTo)}`, `References: ${header(references || inReplyTo)}`] : []),
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(body, "utf8").toString("base64").replace(/(.{76})/g, "$1\r\n"),
  ];
  return Buffer.from(lines.join("\r\n"), "utf8").toString("base64url");
}

/**
 * Creates a draft in the connected account's Drafts folder. Never sends.
 * With threadId it is saved as a reply in that Gmail thread.
 */
export async function createDraft(message: DraftMessage & { threadId?: string }, token?: string) {
  const auth = token ?? (await accessToken());
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/drafts", {
    method: "POST",
    headers: { Authorization: `Bearer ${auth}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { raw: buildRawMessage(message), ...(message.threadId ? { threadId: message.threadId } : {}) } }),
  });
  if (!response.ok) throw new Error(`Gmail would not save the draft (status ${response.status}).`);
  const json = (await response.json()) as { id?: string; message?: { id?: string; threadId?: string } };
  return { draftId: json.id ?? "", messageId: json.message?.id ?? "", threadId: json.message?.threadId ?? "" };
}

/** Sends from the connected account. Only the Email tab's Send buttons call this. */
export async function sendMessage(message: DraftMessage, token: string) {
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: buildRawMessage(message) }),
  });
  if (!response.ok) throw new Error(`Gmail did not send it (status ${response.status}).`);
  const json = (await response.json()) as { id?: string; threadId?: string };
  return { messageId: json.id ?? "", threadId: json.threadId ?? "" };
}

export type GmailMessageMeta = {
  id: string;
  threadId: string;
  labelIds: string[];
  internalDate: number;
  headers: Record<string, string>;
};

const META_HEADERS = ["From", "Subject", "Message-ID", "References", "Auto-Submitted"];

function toMeta(raw: {
  id?: string;
  threadId?: string;
  labelIds?: string[];
  internalDate?: string;
  payload?: { headers?: { name?: string; value?: string }[] };
}): GmailMessageMeta {
  const headers: Record<string, string> = {};
  for (const h of raw.payload?.headers ?? []) if (h.name) headers[h.name.toLowerCase()] = h.value ?? "";
  return { id: raw.id ?? "", threadId: raw.threadId ?? "", labelIds: raw.labelIds ?? [], internalDate: Number(raw.internalDate ?? 0), headers };
}

function metaQuery() {
  return META_HEADERS.map((h) => `metadataHeaders=${encodeURIComponent(h)}`).join("&");
}

/** Messages in a thread (headers only). Null when the thread is gone. Needs gmail.readonly. */
export async function threadMessages(threadId: string, token: string): Promise<GmailMessageMeta[] | null> {
  const response = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(threadId)}?format=metadata&${metaQuery()}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Gmail would not read the thread (status ${response.status}).`);
  const json = (await response.json()) as { messages?: Parameters<typeof toMeta>[0][] };
  return (json.messages ?? []).map(toMeta);
}

/** Message ids matching a Gmail search. Needs gmail.readonly. */
export async function searchMessageIds(q: string, token: string, max = 5): Promise<string[]> {
  const response = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${max}&q=${encodeURIComponent(q)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`Gmail search failed (status ${response.status}).`);
  const json = (await response.json()) as { messages?: { id?: string }[] };
  return (json.messages ?? []).map((m) => m.id ?? "").filter(Boolean);
}

export async function messageMeta(id: string, token: string): Promise<GmailMessageMeta> {
  const response = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&${metaQuery()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`Gmail would not read the message (status ${response.status}).`);
  return toMeta(await response.json());
}

import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSecrets } from "@/db/schema";

/**
 * Narrowest scope Gmail offers for creating drafts. The CRM only ever calls drafts.create,
 * never any send endpoint.
 */
export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.compose";
export const GMAIL_ACCOUNT = "brighton@baycrestgrowth.com";
const SECRET_KEY = "gmail_refresh_token";

export function googleClient() {
  const id = process.env.GOOGLE_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

export function redirectUri(origin: string) {
  return `${origin}/api/gmail/callback`;
}

export async function saveRefreshToken(token: string) {
  await db
    .insert(appSecrets)
    .values({ key: SECRET_KEY, value: token })
    .onConflictDoUpdate({ target: appSecrets.key, set: { value: token, updatedAt: new Date() } });
}

async function readRefreshToken() {
  const [row] = await db.select({ value: appSecrets.value }).from(appSecrets).where(eq(appSecrets.key, SECRET_KEY));
  return row?.value ?? process.env.GMAIL_REFRESH_TOKEN?.trim() ?? null;
}

export async function gmailStatus() {
  const client = googleClient();
  if (!client) return "no_client" as const;
  return (await readRefreshToken()) ? ("connected" as const) : ("not_connected" as const);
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
  const json = (await response.json()) as { refresh_token?: string; access_token?: string; error?: string };
  if (!response.ok || !json.access_token) throw new Error(`Google sign-in failed (${json.error ?? response.status}).`);
  return { accessToken: json.access_token, refreshToken: json.refresh_token ?? null };
}

async function accessToken() {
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

export function buildRawMessage({ to, subject, body }: { to: string; subject: string; body: string }) {
  const lines = [
    `To: ${header(to)}`,
    `Subject: ${encodedSubject(subject)}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(body, "utf8").toString("base64").replace(/(.{76})/g, "$1\r\n"),
  ];
  return Buffer.from(lines.join("\r\n"), "utf8").toString("base64url");
}

/** Creates a draft in the connected account's Drafts folder. Never sends. */
export async function createDraft(message: { to: string; subject: string; body: string }) {
  const token = await accessToken();
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/drafts", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { raw: buildRawMessage(message) } }),
  });
  if (!response.ok) throw new Error(`Gmail would not save the draft (status ${response.status}).`);
  return ((await response.json()) as { id?: string }).id ?? "";
}

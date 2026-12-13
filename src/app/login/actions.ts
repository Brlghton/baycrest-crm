"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { secretsEqual } from "@/lib/password";
import {
  SESSION_COOKIE,
  createSessionToken,
  sessionCookieOptions,
} from "@/lib/session";

export async function login(formData: FormData) {
  const expected = process.env.APP_PASSWORD;
  const secret = process.env.SESSION_SECRET;
  if (!expected || !secret) redirect("/login?error=config");

  const password = String(formData.get("password") ?? "");
  if (!secretsEqual(password, expected)) redirect("/login?error=1");

  const token = await createSessionToken(secret);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, sessionCookieOptions());
  redirect("/inquiries");
}

export async function logout() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}

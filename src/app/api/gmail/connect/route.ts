import { NextResponse, type NextRequest } from "next/server";
import { GMAIL_ACCOUNT, GMAIL_SCOPE, googleClient, redirectUri } from "@/lib/gmail";

/** Starts the one-time Google sign-in. Protected by the CRM session (see proxy.ts). */
export async function GET(request: NextRequest) {
  const client = googleClient();
  const origin = request.nextUrl.origin;
  if (!client) {
    return NextResponse.redirect(new URL("/outreach?tab=email&gmail=no_client", origin));
  }
  const state = crypto.randomUUID();
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: client.id,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: GMAIL_SCOPE,
    access_type: "offline",
    prompt: "consent",
    login_hint: GMAIL_ACCOUNT,
    state,
  }).toString();
  const response = NextResponse.redirect(url);
  response.cookies.set("gmail_oauth_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/gmail" });
  return response;
}

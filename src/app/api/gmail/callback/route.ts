import { NextResponse, type NextRequest } from "next/server";
import { GMAIL_ACCOUNT, exchangeCode, profileEmail, saveRefreshToken } from "@/lib/gmail";

function back(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/outreach", request.nextUrl.origin));
  response.cookies.delete({ name: "gmail_oauth_state", path: "/api/gmail" });
  return response;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const expected = request.cookies.get("gmail_oauth_state")?.value;
  if (params.get("error")) return back(request);
  const code = params.get("code");
  if (!code || !expected || params.get("state") !== expected) return back(request);
  try {
    const { accessToken, refreshToken, scope } = await exchangeCode(code, request.nextUrl.origin);
    if (!refreshToken) return back(request);
    const email = await profileEmail(accessToken);
    if (email.toLowerCase() !== GMAIL_ACCOUNT) return back(request);
    await saveRefreshToken(refreshToken, scope);
    return back(request);
  } catch {
    return back(request);
  }
}

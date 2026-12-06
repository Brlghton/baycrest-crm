import { NextResponse, type NextRequest } from "next/server";
import { GMAIL_ACCOUNT, exchangeCode, profileEmail, saveRefreshToken } from "@/lib/gmail";

function back(request: NextRequest, status: string) {
  const response = NextResponse.redirect(new URL(`/outreach?tab=email&gmail=${status}`, request.nextUrl.origin));
  response.cookies.delete({ name: "gmail_oauth_state", path: "/api/gmail" });
  return response;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const expected = request.cookies.get("gmail_oauth_state")?.value;
  if (params.get("error")) return back(request, "denied");
  const code = params.get("code");
  if (!code || !expected || params.get("state") !== expected) return back(request, "failed");
  try {
    const { accessToken, refreshToken, scope } = await exchangeCode(code, request.nextUrl.origin);
    if (!refreshToken) return back(request, "no_refresh");
    const email = await profileEmail(accessToken);
    if (email.toLowerCase() !== GMAIL_ACCOUNT) return back(request, "wrong_account");
    await saveRefreshToken(refreshToken, scope);
    return back(request, "connected");
  } catch {
    return back(request, "failed");
  }
}

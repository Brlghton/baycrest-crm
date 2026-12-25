import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname === "/robots.txt" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/api/skyline" ||
    pathname === "/api/inquiries" ||
    pathname === "/api/inquiries/booked" ||
    pathname === "/api/contracts/docuseal" ||
    pathname === "/api/contracts/stripe" ||
    pathname === "/api/contracts/cron" ||
    pathname === "/api/intake/cron" ||
    pathname === "/api/outreach/replies/cron" ||
    pathname === "/api/queues/email-send" ||
    pathname === "/api/intake/twilio" ||
    pathname === "/api/outreach/loom-stats"
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const signedIn = await verifySessionToken(token);

  if (pathname === "/login") {
    if (signedIn) return NextResponse.redirect(new URL("/inquiries", request.url));
    return NextResponse.next();
  }

  if (!signedIn) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (pathname === "/") {
    return NextResponse.redirect(new URL("/inquiries", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|brand/|favicon.ico|icon.png|.*\\.png$).*)"],
};

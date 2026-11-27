import { NextResponse } from "next/server";

import { resetPeopleToFreshList } from "@/app/outreach/actions";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (request.headers.get("x-fresh-start") !== "baycrest-reset-once") {
    return NextResponse.json({ ok: false, error: "Missing confirmation." }, { status: 400 });
  }
  const result = await resetPeopleToFreshList();
  return NextResponse.json(result);
}

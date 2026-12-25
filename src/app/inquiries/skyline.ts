"use server";

import { requireSession } from "@/lib/auth";
import { skylineKey } from "@/lib/skyline";

export async function getSkylineKey() {
  await requireSession();
  return skylineKey();
}

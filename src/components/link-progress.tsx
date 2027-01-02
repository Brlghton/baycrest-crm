"use client";

import { useLinkStatus } from "next/link";

export function LinkProgress() {
  const { pending } = useLinkStatus();
  return pending ? <span role="status" aria-label="Loading" className="desk-link-progress" /> : null;
}

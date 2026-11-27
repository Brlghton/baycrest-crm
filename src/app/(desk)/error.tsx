"use client";

import { Button } from "@/components/ui/button";

export default function DeskError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-ink/10 bg-card p-6 shadow-[0_8px_30px_-12px_rgba(38,41,43,0.12)]">
      <h1 className="text-2xl font-semibold tracking-tight">This page did not load.</h1>
      <p className="mt-2 text-ink/65">
        Check the database connection, then try again. Nothing on this screen was changed.
      </p>
      <Button type="button" className="mt-5" onClick={() => reset()}>
        Try again
      </Button>
    </div>
  );
}

"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { previewSend, startSend, stopSend } from "@/app/outreach/send-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { isoInZone } from "@/lib/flow";
import type { SendSummary } from "@/lib/send-queue";
import { cn } from "@/lib/utils";

type Preview = Awaited<ReturnType<typeof previewSend>>;
export type SendState = SendSummary & { gmailConnected: boolean };

export function SendPanel({ state, sentToday, goal, today, zone }: { state: SendState; sentToday: number; goal: number; today: string; zone: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [busy, start] = useTransition();

  useEffect(() => {
    if (!state.running) return;
    const timer = window.setInterval(() => router.refresh(), 10_000);
    return () => window.clearInterval(timer);
  }, [state.running, router]);

  /** Today's batch finished with nothing left over. Tomorrow the button is back to normal. */
  const allSent = !state.running && state.sent > 0 && state.sent === state.total && isoInZone(state.createdAt, zone) === today;
  const pill = "inline-flex h-10 items-center rounded-full border-2 bg-white px-5 text-[15px] font-semibold text-ink";
  const first = preview?.[0];
  const picked = preview?.filter((email) => !left.has(email.id)) ?? [];

  function toggle(id: string) {
    setLeft((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  return (
    <section className="mx-auto mb-6 w-fit max-w-full rounded-[25px] bg-white px-6 py-4 text-center text-ink">
      <div className="flex flex-wrap items-center justify-center gap-4">
        {!state.gmailConnected ? (
          <a href="/api/gmail/connect" className="inline-flex h-10 items-center rounded-full bg-ink px-4 text-sm font-medium text-canvas">Connect Gmail</a>
        ) : state.running ? (
          <span className={cn(pill, "border-yellow-400")}>Sending</span>
        ) : allSent ? (
          <span className={cn(pill, "border-green-600")}>All sent</span>
        ) : (
          <Button type="button" className="h-10 rounded-full px-5 text-[15px]" disabled={busy} onClick={() => { setError(""); setLeft(new Set()); start(async () => setPreview(await previewSend())); }}>
            {busy ? "Loading" : "Send today's emails"}
          </Button>
        )}
        <p className="text-base font-semibold tabular-nums">Sent today: {sentToday} out of {goal}</p>
        {state.running ? (
          <button type="button" disabled={busy} className="cursor-pointer text-sm underline" onClick={() => start(async () => { await stopSend(); router.refresh(); })}>Stop</button>
        ) : null}
      </div>
      {state.note ? <p className="mt-2 text-sm text-amber-700">{state.note}</p> : null}
      {state.problems.map((problem) => <p key={problem} className="mt-2 text-sm text-amber-700">{problem}</p>)}

      <Dialog open={preview !== null} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-semibold tracking-tight">
              {preview?.length ? `Send ${picked.length} ${picked.length === 1 ? "email" : "emails"}?` : "Nobody left to send to today"}
            </DialogTitle>
          </DialogHeader>
          {first ? (
            <>
              <ul className="divide-y divide-ink/10 text-sm">
                {preview.map((email) => (
                  <li key={email.id}>
                    <label className="flex cursor-pointer items-start gap-3 py-2">
                      <input type="checkbox" className="mt-1 size-4 accent-ink" checked={!left.has(email.id)} onChange={() => toggle(email.id)} />
                      <span className="min-w-0">
                        <span className="font-semibold">{email.name || "No name"}</span> <span className="text-ink/55">{email.firm}</span>
                        <span className="block break-all text-ink/55">{email.to}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="rounded-2xl bg-canvas p-3 text-sm">
                <p className="mb-2 font-semibold">{first.subject}</p>
                <p className="whitespace-pre-wrap">{first.body}</p>
              </div>
              <p className="text-sm text-ink/60">From brighton@baycrestgrowth.com, one every 2 to 5 minutes.</p>
              {error ? <p className="text-sm text-amber-700">{error}</p> : null}
              <Button
                type="button"
                disabled={busy || picked.length === 0}
                onClick={() =>
                  start(async () => {
                    const result = await startSend(picked.map((email) => email.id));
                    if (!result.ok) return setError(result.error);
                    setPreview(null);
                    router.refresh();
                  })
                }
              >
                {busy ? "Starting" : "Send"}
              </Button>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}

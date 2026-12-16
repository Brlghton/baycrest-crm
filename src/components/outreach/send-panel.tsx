"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { previewSend, startSend, stopSend } from "@/app/outreach/send-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { SendSummary } from "@/lib/send-queue";

type Preview = Awaited<ReturnType<typeof previewSend>>;
export type SendState = SendSummary & { gmailConnected: boolean };

export function SendPanel({ state }: { state: SendState }) {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [busy, start] = useTransition();

  useEffect(() => {
    if (!state.running) return;
    const timer = window.setInterval(() => router.refresh(), 60_000);
    return () => window.clearInterval(timer);
  }, [state.running, router]);

  const time = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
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
    <section className="mb-6 rounded-[25px] bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm" suppressHydrationWarning>
          {state.running
            ? `Sending: ${state.sent} of ${state.total} sent, done around ${time(state.lastAt ?? "")}. You can close this tab.`
            : state.total
              ? `Last send: ${state.sent} of ${state.total} sent.`
              : "Sends one email every 2 to 5 minutes. You can close the tab."}
        </p>
        {!state.gmailConnected ? (
          <a href="/api/gmail/connect" className="inline-flex h-10 items-center rounded-full bg-ink px-4 text-sm font-medium text-canvas">Connect Gmail</a>
        ) : state.running ? (
          <Button type="button" variant="outline" disabled={busy} onClick={() => start(async () => { await stopSend(); router.refresh(); })}>Stop sending</Button>
        ) : (
          <Button type="button" disabled={busy} onClick={() => { setError(""); setLeft(new Set()); start(async () => setPreview(await previewSend())); }}>
            {busy ? "Loading" : "Send today's emails"}
          </Button>
        )}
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

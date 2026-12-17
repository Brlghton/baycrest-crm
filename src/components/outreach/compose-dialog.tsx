"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { sendOne } from "@/app/outreach/send-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { AutoTextarea } from "@/components/ui/auto-textarea";

export type Compose = { id: string; name: string; to: string; subject: string; body: string };

export function ComposeDialog({ draft, onClose }: { draft: Compose | null; onClose: () => void }) {
  return (
    <Dialog open={draft !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold tracking-tight">Email {draft?.name}</DialogTitle>
        </DialogHeader>
        {draft ? <ComposeForm key={draft.id} draft={draft} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function ComposeForm({ draft, onClose }: { draft: Compose; onClose: () => void }) {
  const router = useRouter();
  const [mail, setMail] = useState({ to: draft.to, cc: "", subject: draft.subject, body: draft.body });
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const set = (key: keyof typeof mail) => (event: { target: { value: string } }) => setMail((current) => ({ ...current, [key]: event.target.value }));
  const label = "grid gap-1.5 text-sm font-semibold";

  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setError("");
        start(async () => {
          const result = await sendOne(draft.id, mail);
          if (!result.ok) return setError(result.error);
          onClose();
          router.refresh();
        });
      }}
    >
      <label className={label}>To<Input type="email" required value={mail.to} onChange={set("to")} /></label>
      <label className={label}>CC<Input value={mail.cc} onChange={set("cc")} /></label>
      <label className={label}>Subject<Input required value={mail.subject} onChange={set("subject")} /></label>
      <label className={label}>
        Message
        <AutoTextarea required value={mail.body} onChange={set("body")} className="w-full rounded-2xl border border-ink/10 bg-canvas p-3 text-base leading-6 font-normal outline-none focus:border-ink sm:text-sm" />
      </label>
      <p className="text-sm text-ink/60">From brighton@baycrestgrowth.com</p>
      {error ? <p className="text-sm text-amber-700">{error}</p> : null}
      <Button type="submit" disabled={busy}>{busy ? "Sending" : "Send"}</Button>
    </form>
  );
}

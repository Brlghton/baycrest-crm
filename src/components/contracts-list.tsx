"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { setRemovedFromContracts } from "@/app/contracts/actions";
import { ChipPill } from "@/components/grid/chip";
import { Input } from "@/components/ui/input";
import { STAGE_CHIP } from "@/components/contract-stage";
import { STAGE_LABEL, type ContractStage } from "@/lib/contracts";

type Item = { id: string; title: string; firm: string; email: string; when: string; stage: ContractStage; removed: boolean };

export function ContractsList({ items, connected, testMode }: { items: Item[]; connected: boolean; testMode: boolean }) {
  const [q, setQ] = useState("");
  const [showRemoved, setShowRemoved] = useState(false);
  const [pending, startTransition] = useTransition();
  const removedCount = items.filter((i) => i.removed).length;
  const viewingRemoved = showRemoved && removedCount > 0;
  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    const shown = items.filter((i) => i.removed === viewingRemoved);
    if (!term) return shown;
    return shown.filter((i) => `${i.title} ${i.firm} ${i.email}`.toLowerCase().includes(term));
  }, [items, q, viewingRemoved]);
  const setRemoved = (id: string, removed: boolean) =>
    startTransition(async () => {
      await setRemovedFromContracts(id, removed);
    });
  return (
    <div className="grid gap-3">
      {!connected ? (
        <p className="rounded-xl border border-[#e3a008]/40 bg-[#fff8e1] px-3 py-2 text-sm">
          DocuSeal not connected. Drafts save, sending is off.
        </p>
      ) : testMode ? (
        <p className="rounded-xl border border-[#e3a008]/40 bg-[#fff8e1] px-3 py-2 text-sm">
          DocuSeal test mode. Contracts sent now are stamped not for production use.
        </p>
      ) : null}
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search name, firm or email"
        aria-label="Search contracts"
        className="max-w-md"
      />
      {visible.length === 0 ? (
        <p className="text-sm text-ink/60">{q.trim() ? "No matches." : "Nobody here."}</p>
      ) : (
        <ul className="grid gap-2">
          {visible.map((i) => (
            <li
              key={i.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-ink/10 bg-card px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{i.firm || i.title}</p>
                <p className="truncate text-sm text-ink/60">
                  {i.firm ? `${i.title} · ` : ""}
                  {i.when}
                </p>
              </div>
              <ChipPill label={STAGE_LABEL[i.stage]} chip={STAGE_CHIP[i.stage]} />
              <button
                type="button"
                onClick={() => setRemoved(i.id, !i.removed)}
                disabled={pending}
                className="inline-flex h-10 items-center rounded-xl border border-ink/15 px-4 text-sm font-medium hover:bg-ink/5 disabled:opacity-50"
              >
                {i.removed ? "Add back" : "Remove"}
              </button>
              <Link
                href={`/contracts/${i.id}`}
                className="inline-flex h-10 items-center rounded-xl bg-ink px-4 text-sm font-medium text-canvas hover:bg-ink/85"
              >
                Contract
              </Link>
            </li>
          ))}
        </ul>
      )}
      {removedCount > 0 ? (
        <button type="button" onClick={() => setShowRemoved(!viewingRemoved)} className="justify-self-start text-sm text-ink/60 underline">
          {viewingRemoved ? "Back to contracts" : `Show removed (${removedCount})`}
        </button>
      ) : null}
    </div>
  );
}

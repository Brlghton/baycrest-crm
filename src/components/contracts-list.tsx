"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChipPill } from "@/components/grid/chip";
import { Input } from "@/components/ui/input";
import { STAGE_CHIP } from "@/components/contract-stage";
import { STAGE_LABEL, type ContractStage } from "@/lib/contracts";

type Item = { id: string; title: string; firm: string; email: string; when: string; stage: ContractStage };

export function ContractsList({ items, connected, testMode }: { items: Item[]; connected: boolean; testMode: boolean }) {
  const [q, setQ] = useState("");
  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return items;
    return items.filter((i) => `${i.title} ${i.firm} ${i.email}`.toLowerCase().includes(term));
  }, [items, q]);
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
        <p className="text-sm text-ink/60">No inquiries yet.</p>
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
    </div>
  );
}

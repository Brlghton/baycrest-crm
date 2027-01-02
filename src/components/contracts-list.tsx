"use client";

import Link from "next/link";
import { LinkProgress } from "./link-progress";
import { CalendarDays, ChevronRight, Phone } from "lucide-react";
import { memo, useEffect, useState } from "react";
import { ChipPill } from "@/components/grid/chip";
import { DeskOverview } from "@/components/desk-overview";
import { STAGE_CHIP } from "@/components/contract-stage";
import { STAGE_LABEL, type ContractStage } from "@/lib/contracts";
import { telHref } from "@/lib/links";

type Item = {
  id: string;
  title: string;
  firm: string;
  email: string;
  when: string;
  stage: ContractStage;
  paid: boolean;
  phone: string;
  bookedStart: string;
  bookedEvent: string;
};

const ContractCard = memo(function ContractCard({ item }: { item: Item }) {
  const phone = telHref(item.phone);
  const name = item.firm || item.title;
  return (
    <li className="contract-record relative">
      <div className="flex items-center gap-3 pb-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <h2 className="text-[17px] leading-tight font-semibold tracking-[-0.015em]">
                <Link href={`/contracts/${item.id}`} className="after:absolute after:inset-0">
                  <LinkProgress />
                  <span className="sr-only">Open contract for </span>{name}
                </Link>
              </h2>
              {item.firm && item.title !== name && (
                <p className="mt-1 text-sm text-[var(--quiet)]">{item.title}</p>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <ChipPill label={STAGE_LABEL[item.stage]} chip={STAGE_CHIP[item.stage]} />
              {item.paid && <ChipPill label="Paid" chip={STAGE_CHIP.signed} />}
            </div>
          </div>
          {(item.bookedEvent || item.bookedStart) && (
            <p className="mt-2 flex items-center gap-2 text-sm [overflow-wrap:anywhere]">
              <CalendarDays size={15} className="shrink-0" aria-hidden="true" />
              {item.bookedEvent} {item.bookedStart}
            </p>
          )}
        </div>
        <ChevronRight size={18} className="shrink-0 text-[var(--quiet)]" aria-hidden="true" />
      </div>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 border-t border-[#e6eaec] text-sm [overflow-wrap:anywhere]">
        {phone ? (
          <a className="relative flex min-h-11 items-center gap-2 font-medium hover:underline" href={phone}>
            <Phone size={15} className="shrink-0" aria-hidden="true" />{item.phone}
          </a>
        ) : item.phone}
        <span className="ml-auto py-2 text-[13px] text-[var(--quiet)]">
          <span className="sr-only">Inquiry received </span>{item.when}
        </span>
      </div>
    </li>
  );
});

type StatusUpdate = Pick<Item, "id" | "stage" | "paid">;
type Updates = Promise<StatusUpdate[]>;

export function ContractsList({ items: stored, updates, connected, testMode }: {
  items: Item[];
  updates?: Updates;
  connected: boolean;
  testMode: boolean;
}) {
  const [fresh, setFresh] = useState<{ source: Updates; items: Item[] } | null>(null);
  useEffect(() => {
    if (!updates) return;
    let active = true;
    updates.then(changes => {
      if (!active) return;
      const byId = new Map(changes.map(change => [change.id, change]));
      setFresh({ source: updates, items: stored.map(item => ({ ...item, ...byId.get(item.id) })) });
    });
    return () => { active = false; };
  }, [updates, stored]);
  const items = fresh && fresh.source === updates ? fresh.items : stored;
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const groups = [
    { label: "All contracts", shortLabel: "All", matches: () => true },
    { label: "Drafts", matches: (i: Item) => i.stage === "draft" },
    { label: "Awaiting signature", shortLabel: "Awaiting", matches: (i: Item) => ["awaiting_baycrest", "sent_to_firm", "firm_opened"].includes(i.stage) },
    { label: "Signed", matches: (i: Item) => i.stage === "signed" },
    { label: "Paid", matches: (i: Item) => i.paid },
  ];
  const filters = groups.map(({ label, shortLabel, matches }) => ({ label, shortLabel, count: items.filter(matches).length }));
  const query = q.trim().toLowerCase();
  const visible = items.filter(groups[active].matches).filter(i => !query ||
    [i.title, i.firm, i.email, i.phone, i.bookedStart, i.bookedEvent].join(" ").toLowerCase().includes(query),
  );
  return (
    <div className="mx-auto max-w-5xl">
      {updates && fresh?.source !== updates && <p className="sr-only" role="status">Checking signature status</p>}
      {!connected ? (
        <p className="mb-4 rounded-xl border border-[#e3a008]/40 bg-[#fff8e1] px-3 py-2 text-sm">
          DocuSeal not connected. Drafts save, sending is off.
        </p>
      ) : testMode ? (
        <p className="mb-4 rounded-xl border border-[#e3a008]/40 bg-[#fff8e1] px-3 py-2 text-sm">
          DocuSeal test mode. Contracts sent now are stamped not for production use.
        </p>
      ) : null}
      <DeskOverview title="Contracts" filters={filters} active={active} onFilter={setActive} query={q} onSearch={setQ} />
      {visible.length === 0 ? (
        <p className="desk-empty">{items.length ? "No matching contracts." : "No contracts yet."}</p>
      ) : (
        <ul className="grid gap-3">
          {visible.map((item) => <ContractCard key={item.id} item={item} />)}
        </ul>
      )}
    </div>
  );
}

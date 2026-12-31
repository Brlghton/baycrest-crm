"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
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

function BookingDetails({ item }: { item: Item }) {
  const href = telHref(item.phone);
  const parts: ReactNode[] = [];
  if (item.phone) {
    parts.push(
      href ? (
        <a key="phone" href={href} className="underline underline-offset-2">
          {item.phone}
        </a>
      ) : (
        <span key="phone">{item.phone}</span>
      ),
    );
  }
  if (item.bookedStart) parts.push(<span key="start">{item.bookedStart}</span>);
  if (item.bookedEvent) parts.push(<span key="event">{item.bookedEvent}</span>);
  if (parts.length === 0) return null;
  return (
    <p className="mt-0.5 text-sm leading-5 text-ink">
      {parts.map((part, index) => (
        <span
          key={index}
          className={index > 0 ? "before:px-1.5 before:text-ink/30 before:content-['·']" : undefined}
        >
          {part}
        </span>
      ))}
    </p>
  );
}

export function ContractsList({ items, connected, testMode }: { items: Item[]; connected: boolean; testMode: boolean }) {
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
  const visible = items.filter(groups[active].matches).filter(i =>
    [i.title, i.firm, i.email, i.phone, i.bookedStart, i.bookedEvent].join(" ").toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <div>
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
        <p className="text-sm text-ink/60">{items.length ? "No matching contracts." : "No contracts yet."}</p>
      ) : (
        <ul className="divide-y divide-ink/10 rounded-[18px] border border-ink/10 bg-white">
          {visible.map((i) => (
            <li
              key={i.id}
              className="flex flex-col gap-2 px-4 py-5 sm:px-6 sm:flex-row sm:items-center sm:gap-x-3 sm:gap-y-1"
            >
              <div className="min-w-0 sm:flex-1">
                <p className="truncate font-semibold">{i.firm || i.title}</p>
                <p className="truncate text-sm text-ink/60">
                  {i.firm ? `${i.title} · ` : ""}
                  {i.when}
                </p>
                <BookingDetails item={i} />
              </div>
              <div className="flex items-center justify-end gap-3">
                <ChipPill label={STAGE_LABEL[i.stage]} chip={STAGE_CHIP[i.stage]} />
                {i.paid ? <ChipPill label="Paid" chip={STAGE_CHIP.signed} /> : null}
                <Link
                  href={`/contracts/${i.id}`}
                  className="inline-flex h-10 items-center rounded-full bg-ink px-4 text-sm font-medium text-canvas hover:bg-ink/85"
                >
                  Contract
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

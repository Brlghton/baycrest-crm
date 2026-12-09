"use client";

import Link from "next/link";
import { useMemo } from "react";
import { LI_DAILY_GOAL, LI_WEEK_GOAL, flowSnapshot, type DealCounts } from "@/lib/flow";
import { GoalLine } from "./flow-bits";
import type { Person } from "./types";

function Tile({ label, value, hint, href }: { label: string; value: string | number; hint?: string; href?: string }) {
  const className = "block rounded-2xl border border-ink/10 bg-card px-3 py-3 hover:border-ink/25";
  const body = (
    <>
      <p className="text-xs font-medium text-ink/60">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-ink">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-ink/55">{hint}</p> : null}
    </>
  );
  if (!href) return <div className={className}>{body}</div>;
  return (
    <Link href={href} className={className}>
      {body}
    </Link>
  );
}

export function MetricsView({
  people,
  zone,
  today,
  deals,
}: {
  people: Person[];
  zone: string;
  today: string;
  deals: DealCounts;
}) {
  const snap = useMemo(() => flowSnapshot(people, today, zone, deals), [people, today, zone, deals]);
  return (
    <div className="grid gap-4">
      <h1 className="text-xl font-semibold tracking-tight">Metrics</h1>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Tile href="/outreach" label="Connects today" value={`${snap.connects.todayCount}/${LI_DAILY_GOAL}`} />
        <Tile href="/outreach" label="Connects this week" value={`${snap.connects.weekCount}/${LI_WEEK_GOAL}`} />
        <Tile href="/outreach" label="Accepted" value={snap.accepted} />
        <Tile href="/outreach" label="LinkedIn asks" value={snap.asks} />
        <Tile
          href="/outreach/email"
          label="Emails sent"
          value={snap.emailSent}
          hint={`${snap.emails.todayCount} today · ${snap.emails.weekCount} this week`}
        />
        <Tile label="Replies" value={snap.replies} />
        <Tile label="Interviews booked" value={snap.booked} />
        <Tile
          href="/contracts"
          label="Deals signed"
          value={deals.signed}
          hint={`${deals.inProgress} in progress · ${deals.drafts} drafts`}
        />
      </div>
      <GoalLine todayCount={snap.connects.todayCount} weekCount={snap.connects.weekCount} days={snap.connects.days} today={today} totals={false} />
    </div>
  );
}

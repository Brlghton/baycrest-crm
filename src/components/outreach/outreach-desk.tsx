"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import {
  advanceStepQuick,
  setLinkedinStatus,
  setOutcome as setOutcomeAction,
  setLoomMade,
  setPrimaryChannel,
  setStep as setStepAction,
  updateProspectField,
} from "@/app/outreach/actions";
import { PersonDetail } from "@/components/person-detail";
import { formatWhen } from "@/lib/dates";
import { latestLoomSync } from "@/lib/outreach-metrics";
import { cn } from "@/lib/utils";
import { MetricsView } from "./metrics-view";
import { PeopleView } from "./people-view";
import { EmailQueueView, LinkedinQueueView } from "./queues-view";
import { TodayView } from "./today-view";
import type { Ops, Person, TouchEventRow } from "./types";

const TABS = [
  { id: "today", label: "Today" },
  { id: "people", label: "People" },
  { id: "email", label: "Email queue" },
  { id: "linkedin", label: "LinkedIn queue" },
  { id: "metrics", label: "Metrics" },
] as const;

export type Tab = (typeof TABS)[number]["id"];

export function OutreachDesk({
  initialTab,
  people: serverPeople,
  events,
  today,
  zone,
}: {
  initialTab: Tab;
  people: Person[];
  events: TouchEventRow[];
  today: string;
  zone: string;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [visited, setVisited] = useState<Set<Tab>>(() => new Set([initialTab]));
  const [patches, setPatches] = useState<Record<string, Partial<Person>>>({});
  const [base, setBase] = useState(serverPeople);
  const [openId, setOpenId] = useState<string | null>(null);
  const [, start] = useTransition();

  // Fresh server data replaces local optimistic edits.
  if (base !== serverPeople) {
    setBase(serverPeople);
    setPatches({});
  }

  const people = useMemo(
    () => serverPeople.map((p) => (patches[p.id] ? { ...p, ...patches[p.id] } : p)),
    [serverPeople, patches],
  );

  const patch = useCallback((id: string, change: Partial<Person>) => {
    setPatches((current) => ({ ...current, [id]: { ...current[id], ...change } }));
  }, []);

  const ops = useMemo<Ops>(
    () => ({
      editField: (id, field, value) => {
        patch(id, { [field]: value } as Partial<Person>);
        start(() => updateProspectField(id, field, value));
      },
      setLinkedin: (id, value) => {
        setPatches((current) => {
          const local = current[id] ?? {};
          const step = "step" in local ? local.step : serverPeople.find((p) => p.id === id)?.step;
          const change: Partial<Person> = { linkedinStatus: value as Person["linkedinStatus"] };
          // Mirrors the server: Connected makes LinkedIn primary unless they're already in the sequence.
          if (value === "connected" && !step) change.primaryChannel = "linkedin";
          if (value === "invite_sent") change.inviteSentAt = new Date();
          if (value === "connected") change.acceptedAt = new Date();
          return { ...current, [id]: { ...local, ...change } };
        });
        start(() => setLinkedinStatus(id, value));
      },
      setPrimary: (id, value) => {
        patch(id, { primaryChannel: (value || null) as Person["primaryChannel"] });
        start(() => setPrimaryChannel(id, value));
      },
      setLoomMade: (id, value) => {
        patch(id, { loomMade: value });
        start(() => setLoomMade(id, value));
      },
      setStep: (id, value) => {
        const now = new Date();
        patch(id, { step: (value || null) as Person["step"], stepChangedAt: value ? now : null, lastTouchedAt: value ? now : undefined });
        start(() => setStepAction(id, value));
      },
      setOutcome: (id, outcome) => {
        patch(id, { outcome: (outcome || null) as Person["outcome"] });
        start(async () => void (await setOutcomeAction(id, outcome)));
      },
      completeStep: (id, step) => {
        const now = new Date();
        patch(id, { step, stepChangedAt: now, lastTouchedAt: now });
        start(() => advanceStepQuick(id, step));
      },
      openPerson: (id) => setOpenId(id),
    }),
    [patch, serverPeople],
  );

  function go(next: Tab) {
    setTab(next);
    setVisited((current) => (current.has(next) ? current : new Set(current).add(next)));
    const url = next === "today" ? "/outreach" : `/outreach?tab=${next}`;
    window.history.replaceState(window.history.state, "", url);
  }

  const openPerson = openId ? people.find((p) => p.id === openId) ?? null : null;

  const lastSyncedAt = useMemo(() => latestLoomSync(people), [people]);
  const lastSyncedLabel = lastSyncedAt
    ? `Last synced ${formatWhen(lastSyncedAt, zone)}`
    : "Not synced yet";

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1">
        <nav className="grid w-full max-w-3xl grid-cols-2 gap-2 sm:grid-cols-5" aria-label="Outreach">
          {TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.id)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center justify-center rounded-xl px-2 text-sm font-medium",
                  active ? "bg-ink text-canvas" : "border border-ink/10 bg-card text-ink/80",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
        {tab === "metrics" ? (
          <p className="text-xs text-ink/60 whitespace-nowrap">{lastSyncedLabel}</p>
        ) : null}
      </div>

      {visited.has("today") ? (
        <div hidden={tab !== "today"} data-view="today">
          <TodayView people={people} ops={ops} today={today} zone={zone} />
        </div>
      ) : null}
      {visited.has("people") ? (
        <div hidden={tab !== "people"} data-view="people">
          <PeopleView people={people} ops={ops} today={today} zone={zone} />
        </div>
      ) : null}
      {visited.has("email") ? (
        <div hidden={tab !== "email"} data-view="email">
          <EmailQueueView people={people} ops={ops} />
        </div>
      ) : null}
      {visited.has("linkedin") ? (
        <div hidden={tab !== "linkedin"} data-view="linkedin">
          <LinkedinQueueView people={people} ops={ops} today={today} zone={zone} />
        </div>
      ) : null}
      {visited.has("metrics") ? (
        <div hidden={tab !== "metrics"} data-view="metrics">
          <MetricsView people={people} events={events} zone={zone} />
        </div>
      ) : null}

      {openPerson ? (
        <PersonDetail
          key={openPerson.id}
          person={openPerson}
          today={today}
          zone={zone}
          open
          onOpenChange={(open) => {
            if (!open) setOpenId(null);
          }}
        />
      ) : null}
    </div>
  );
}

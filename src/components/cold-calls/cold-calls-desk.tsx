"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import {
  addColdCallLead,
  deleteColdCallLeads,
  setColdCallOutcome,
  updateColdCallLeadField,
} from "@/app/cold-calls/actions";
import { ChipSelect, type ChipOption } from "@/components/grid/chip";
import { Grid, type Column } from "@/components/grid/grid";
import { TextCell } from "@/components/grid/text-cell";
import { ImportDialog } from "@/components/import-dialog";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import type { listColdCallDials, listColdCallLeads } from "@/db/queries";
import {
  COLD_OUTCOMES,
  COLD_OUTCOME_LABEL,
  coldCallMetrics,
  isColdOutcome,
  normalizeOutcome,
  type ColdOutcome,
} from "@/lib/cold-calls";
import { CHIP, type Chip } from "@/lib/colors";
import { cn } from "@/lib/utils";

export type ColdCallLeadRow = Awaited<ReturnType<typeof listColdCallLeads>>[number];
export type ColdCallDialRow = Awaited<ReturnType<typeof listColdCallDials>>[number];

const TABS = [
  { id: "people", label: "People" },
  { id: "metrics", label: "Metrics" },
] as const;

export type ColdCallsTab = (typeof TABS)[number]["id"];

const OUTCOME_CHIP: Record<ColdOutcome, Chip> = {
  no_answer: CHIP.gray,
  gatekeeper: CHIP.purple,
  bad_number: CHIP.pink,
  not_interested: CHIP.red,
  call_back: CHIP.teal,
  email_requested: CHIP.amber,
  booked: CHIP.green,
  closed: CHIP.dark,
};

const OUTCOME_OPTIONS: ChipOption[] = COLD_OUTCOMES.map((value) => ({
  value,
  label: COLD_OUTCOME_LABEL[value],
  chip: OUTCOME_CHIP[value],
}));

type TextField =
  | "name"
  | "firm"
  | "phone"
  | "role"
  | "email"
  | "linkedinUrl"
  | "location"
  | "website"
  | "metaAds"
  | "notes";

export function ColdCallsDesk({
  initialTab,
  leads: serverLeads,
  dials,
  zone,
}: {
  initialTab: ColdCallsTab;
  leads: ColdCallLeadRow[];
  dials: ColdCallDialRow[];
  zone: string;
}) {
  const [tab, setTab] = useState<ColdCallsTab>(initialTab);
  const [patches, setPatches] = useState<Record<string, Partial<ColdCallLeadRow>>>({});
  const [base, setBase] = useState(serverLeads);
  const [, start] = useTransition();

  // Fresh server data replaces local optimistic edits.
  if (base !== serverLeads) {
    setBase(serverLeads);
    setPatches({});
  }

  const leads = useMemo(
    () => serverLeads.map((lead) => (patches[lead.id] ? { ...lead, ...patches[lead.id] } : lead)),
    [serverLeads, patches],
  );

  const patch = useCallback((id: string, change: Partial<ColdCallLeadRow>) => {
    setPatches((current) => ({ ...current, [id]: { ...current[id], ...change } }));
  }, []);

  const ops = useMemo(
    () => ({
      editField: (id: string, field: TextField, value: string) => {
        patch(id, { [field]: value } as Partial<ColdCallLeadRow>);
        start(() => updateColdCallLeadField(id, field, value));
      },
      setOutcome: (lead: ColdCallLeadRow, value: string) => {
        const now = new Date();
        const wasClosed = normalizeOutcome(lead.outcome) === "closed";
        if (value === "closed") {
          patch(lead.id, { outcome: "closed", bookedAt: lead.bookedAt ?? now, closedAt: lead.closedAt ?? now });
        } else if (isColdOutcome(value)) {
          patch(lead.id, {
            outcome: value,
            bookedAt: value === "booked" ? (lead.bookedAt ?? now) : lead.bookedAt,
            closedAt: null,
          });
        } else {
          patch(lead.id, { outcome: wasClosed && lead.bookedAt ? "booked" : null, closedAt: null });
        }
        start(() => setColdCallOutcome(lead.id, value));
      },
    }),
    [patch],
  );

  function go(next: ColdCallsTab) {
    setTab(next);
    const url = next === "people" ? "/cold-calls" : `/cold-calls?tab=${next}`;
    window.history.replaceState(window.history.state, "", url);
  }

  return (
    <div>
      <nav className="mb-4 grid max-w-xl grid-cols-3 gap-2" aria-label="Cold Calls">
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

      <div hidden={tab !== "people"} data-view="people">
        <ColdCallPeople leads={leads} ops={ops} />
      </div>
      <div hidden={tab !== "metrics"} data-view="metrics">
        <ColdCallMetrics leads={leads} dials={dials} zone={zone} />
      </div>
    </div>
  );
}

type Ops = {
  editField: (id: string, field: TextField, value: string) => void;
  setOutcome: (lead: ColdCallLeadRow, value: string) => void;
};

function ColdCallPeople({ leads, ops }: { leads: ColdCallLeadRow[]; ops: Ops }) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();

  const toggle = useCallback((key: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  const setMany = useCallback((keys: string[], on: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      for (const key of keys) {
        if (on) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }, []);
  const selection = useMemo(() => ({ selected, toggle, setMany }), [selected, toggle, setMany]);

  const columns = useMemo<Column<ColdCallLeadRow>[]>(() => {
    const text = (id: string, label: string, field: TextField, width: number, link = false): Column<ColdCallLeadRow> => ({
      id,
      label,
      kind: "text",
      width,
      value: (row) => String(row[field] ?? ""),
      cell: (row) => (
        <TextCell
          ariaLabel={label}
          value={String(row[field] ?? "")}
          link={link}
          onSave={(value) => ops.editField(row.id, field, value)}
        />
      ),
    });
    return [
      { ...text("name", "Name", "name", 200), sticky: true },
      text("firm", "Firm", "firm", 250),
      text("metaAds", "Meta ads", "metaAds", 230, true),
      text("phone", "Phone", "phone", 150),
      {
        id: "outcome",
        label: "Outcome",
        kind: "enum",
        width: 170,
        options: COLD_OUTCOMES.map((o) => COLD_OUTCOME_LABEL[o]),
        value: (row) => {
          const outcome = normalizeOutcome(row.outcome);
          return outcome ? COLD_OUTCOME_LABEL[outcome] : "";
        },
        cell: (row) => (
          <ChipSelect
            ariaLabel={`Outcome for ${row.name || "lead"}`}
            value={normalizeOutcome(row.outcome)}
            options={OUTCOME_OPTIONS}
            allowBlank
            repeatable
            onChange={(value) => ops.setOutcome(row, value)}
          />
        ),
      },
      text("role", "Role", "role", 170),
      text("email", "Email", "email", 250),
      text("linkedin", "LinkedIn", "linkedinUrl", 230, true),
      text("location", "Location", "location", 170),
      text("website", "Website", "website", 230, true),
      text("notes", "Notes", "notes", 340),
    ];
  }, [ops]);

  const selectedIds = [...selected].filter((id) => leads.some((lead) => lead.id === id));

  return (
    <Grid
      rows={leads}
      columns={columns}
      rowKey={(row) => row.id}
      selection={selection}
      cardFields={["outcome", "firm", "phone"]}
      empty="No cold call leads yet. Import a sheet to add them."
      toolbar={({ visible, filtered, clear }) => (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" disabled={pending} onClick={() => start(() => addColdCallLead())}>
            Add row
          </Button>
          <ImportDialog target="coldCalls" />
          {selectedIds.length > 0 && !confirm ? (
            <Button type="button" variant="outline" onClick={() => setConfirm(true)}>
              Delete {selectedIds.length}
            </Button>
          ) : null}
          {confirm && selectedIds.length > 0 ? (
            <span className="flex items-center gap-2 rounded-xl bg-deep px-3 py-1.5 text-sm">
              Delete {selectedIds.length} {selectedIds.length === 1 ? "lead" : "leads"}?
              <Button
                type="button"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await deleteColdCallLeads(selectedIds);
                    setSelected(new Set());
                    setConfirm(false);
                  })
                }
              >
                Delete
              </Button>
              <Button type="button" variant="outline" onClick={() => setConfirm(false)}>
                Cancel
              </Button>
            </span>
          ) : null}
          {filtered ? (
            <Button type="button" variant="outline" onClick={clear}>
              Clear filters
            </Button>
          ) : null}
          <span className="ml-auto text-sm text-ink/60">
            {visible.length === leads.length
              ? `${leads.length} ${leads.length === 1 ? "row" : "rows"}`
              : `${visible.length} of ${leads.length}`}
          </span>
        </div>
      )}
    />
  );
}

// ---- Metrics ----

function percent(value: number | null) {
  return value == null ? "–" : `${Math.round(value * 100)}%`;
}

function weekLabel(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}

function ColdCallMetrics({ leads, dials, zone }: { leads: ColdCallLeadRow[]; dials: ColdCallDialRow[]; zone: string }) {
  const m = useMemo(() => coldCallMetrics(leads, dials, new Date(), zone), [leads, dials, zone]);
  const calledShare = m.leadsTotal === 0 ? 0 : m.leadsDialed / m.leadsTotal;

  return (
    <div className="grid gap-5">
      <h2 className="text-lg font-semibold tracking-tight">Cold Call Metrics</h2>

      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr_1fr]">
        <Panel className="grid content-between gap-4 p-5">
          <p className="text-xs font-semibold text-ink/60">Dials</p>
          <div className="flex items-end gap-6">
            <div>
              <p className="text-5xl font-semibold tracking-[-0.05em]">{m.dialsToday}</p>
              <p className="mt-1 text-xs text-ink/60">today</p>
            </div>
            <div>
              <p className="text-2xl font-semibold tracking-[-0.04em]">{m.dialsThisWeek}</p>
              <p className="mt-1 text-xs text-ink/60">this week</p>
            </div>
            <div>
              <p className="text-2xl font-semibold tracking-[-0.04em]">{m.dialsTotal}</p>
              <p className="mt-1 text-xs text-ink/60">all time</p>
            </div>
          </div>
        </Panel>
        <Panel className="grid content-between gap-4 p-5">
          <p className="text-xs font-semibold text-ink/60">Calls booked</p>
          <p className="text-5xl font-semibold tracking-[-0.05em]">{m.booked}</p>
          <p className="text-xs text-ink/60">
            <span className="font-semibold text-ink">{m.weeks.at(-1)?.booked ?? 0}</span> this week
          </p>
        </Panel>
        <Panel className="grid content-between gap-4 p-5">
          <p className="text-xs font-semibold text-ink/60">Closed</p>
          <p className="text-5xl font-semibold tracking-[-0.05em]">{m.closed}</p>
          <p className="text-xs text-ink/60">
            <span className="font-semibold text-ink">{percent(m.closeRate)}</span> of calls booked
          </p>
        </Panel>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_1fr_1.4fr]">
        <Panel className="grid content-between gap-3 p-5">
          <p className="text-xs font-semibold text-ink/60">Dials per booking</p>
          <p className="text-4xl font-semibold tracking-[-0.05em]">
            {m.dialsPerBooking == null ? "–" : Math.round(m.dialsPerBooking * 10) / 10}
          </p>
          <p className="text-xs text-ink/60">How many dials one booked call takes</p>
        </Panel>
        <Panel className="grid content-between gap-3 p-5">
          <p className="text-xs font-semibold text-ink/60">Booking rate</p>
          <p className="text-4xl font-semibold tracking-[-0.05em]">{percent(m.bookingRate)}</p>
          <p className="text-xs text-ink/60">
            {m.booked} booked of {m.leadsDialed} leads dialed
          </p>
        </Panel>
        <Panel className="grid content-between gap-3 p-5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-xs font-semibold text-ink/60">Leads left</p>
            <p className="text-xs text-ink/60">
              {m.leadsDialed} of {m.leadsTotal} called
            </p>
          </div>
          <p className="text-4xl font-semibold tracking-[-0.05em]">{m.leadsLeft}</p>
          <div
            className="h-2 w-full rounded-full bg-deep"
            role="img"
            aria-label={`${m.leadsDialed} of ${m.leadsTotal} leads called`}
          >
            <div className="h-2 rounded-full bg-ink" style={{ width: `${Math.round(calledShare * 100)}%` }} />
          </div>
        </Panel>
      </div>

      <Panel className="grid gap-3 p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-sm font-semibold">Leads by outcome</h3>
          <p className="text-xs text-ink/60">Current outcome on each lead</p>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
          {COLD_OUTCOMES.map((o) => (
            <div key={o} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <span className={cn("h-2 w-2 rounded-full", OUTCOME_CHIP[o].dot)} />
                {COLD_OUTCOME_LABEL[o]}
              </span>
              <span className="font-semibold">{m.outcomeCounts[o]}</span>
            </div>
          ))}
        </div>
      </Panel>

      <div className="grid gap-3 lg:grid-cols-2">
        <WeeklyBars title="Dials per week" weeks={m.weeks.map((w) => ({ week: w.week, value: w.dials }))} unit="dials" />
        <WeeklyBars
          title="Calls booked per week"
          weeks={m.weeks.map((w) => ({ week: w.week, value: w.booked }))}
          unit="booked"
        />
      </div>
    </div>
  );
}

/** One series, one axis: a small weekly bar chart with a hover value on each bar. */
function WeeklyBars({ title, weeks, unit }: { title: string; weeks: { week: string; value: number }[]; unit: string }) {
  const max = Math.max(1, ...weeks.map((w) => w.value));
  const latest = weeks.at(-1);
  return (
    <Panel className="grid gap-4 p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="text-xs text-ink/60">Last 8 weeks</p>
      </div>
      <div className="grid h-40 grid-cols-8 items-end gap-[2px] border-b border-ink/15">
        {weeks.map((w) => (
          <div key={w.week} className="group relative flex h-full items-end justify-center">
            <span className="pointer-events-none absolute -top-1 hidden -translate-y-full rounded-md bg-ink px-2 py-1 text-xs whitespace-nowrap text-canvas group-hover:block">
              Week of {weekLabel(w.week)}: {w.value} {unit}
            </span>
            {w === latest && w.value > 0 ? (
              <span className="absolute mb-1 text-xs font-semibold text-ink group-hover:hidden" style={{ bottom: `${(w.value / max) * 100}%` }}>
                {w.value}
              </span>
            ) : null}
            <div
              className="w-3/5 min-w-2 rounded-t-[4px] bg-ink/80 group-hover:bg-ink"
              style={{ height: w.value === 0 ? "0" : `max(2px, ${(w.value / max) * 100}%)` }}
              aria-label={`Week of ${weekLabel(w.week)}: ${w.value} ${unit}`}
              role="img"
            />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-8 gap-[2px] text-center text-[11px] text-ink/55">
        {weeks.map((w) => (
          <span key={w.week}>{weekLabel(w.week)}</span>
        ))}
      </div>
    </Panel>
  );
}

"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { addPerson, clearPeople, deletePeople } from "@/app/outreach/actions";
import { Grid, type Column } from "@/components/grid/grid";
import { TextCell } from "@/components/grid/text-cell";
import { ImportDialog } from "@/components/import-dialog";
import { Button } from "@/components/ui/button";
import { CHANNELS, CHANNEL_LABEL, LINKEDIN_STATUSES, LINKEDIN_STATUS_LABEL, nextAction } from "@/lib/cadence";
import { formatDay } from "@/lib/dates";
import { OUTCOMES, OUTCOME_LABEL, displayOutcome } from "@/lib/outcomes";
import {
  LinkedinCell,
  LoomMadeCell,
  NameCell,
  OutcomeCell,
  PrimaryCell,
  STEP_FILTER_LABELS,
  StepCell,
  linkedinLabel,
  primaryLabel,
  stepOrder,
  stepText,
} from "./cells";
import { shortDate, timeOf, type Ops, type Person } from "./types";

function textColumn(id: string, label: string, field: keyof Person & string, ops: Ops, className: string, link = false): Column<Person> {
  return {
    id,
    label,
    kind: "text",
    value: (p) => String(p[field] ?? ""),
    className,
    cell: (p) => (
      <TextCell
        ariaLabel={label}
        value={String(p[field] ?? "")}
        link={link}
        onSave={(value) => ops.editField(p.id, field, value)}
      />
    ),
  };
}

/** "Email follow-up 1: Dec 2", "LinkedIn follow-up 1: today", "Email follow-up 2: overdue", or blank when they're not in the sequence. */
function nextStepText(p: Person, today: string, zone: string) {
  const next = nextAction(p, today, zone);
  if (!next) return "";
  const when = next.state === "overdue" ? "overdue" : next.state === "due" ? "today" : formatDay(next.dueDate);
  return `${next.label}: ${when}`;
}

export function PeopleView({
  people,
  ops,
  today,
  zone,
}: {
  people: Person[];
  ops: Ops;
  today: string;
  zone: string;
}) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [confirm, setConfirm] = useState<"delete" | "clear" | null>(null);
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

  const columns = useMemo<Column<Person>[]>(() => {
    const cols: Column<Person>[] = [
      {
        id: "name",
        label: "Name",
        kind: "text",
        sticky: true,
        className: "min-w-44 max-w-56 w-48",
        value: (p) => p.name,
        cell: (p) => <NameCell person={p} ops={ops} />,
      },
      {
        id: "list",
        label: "List",
        kind: "enum",
        className: "min-w-32",
        options: ["Email list", "LinkedIn list"],
        value: (p) => p.listTag ?? "",
        cell: (p) => <span className="block px-2 text-sm whitespace-nowrap">{p.listTag ?? ""}</span>,
      },
      textColumn("state", "State", "state", ops, "min-w-20"),
      textColumn("emailStatus", "Email verification", "emailStatus", ops, "min-w-36"),
      textColumn("emailConfidence", "Email confidence", "emailConfidence", ops, "min-w-32"),
      textColumn("source", "Source", "source", ops, "min-w-40"),
      {
        id: "added",
        label: "Date added",
        kind: "text",
        className: "min-w-28",
        value: (p) => shortDate(p.createdAt),
        sortValue: (p) => timeOf(p.createdAt),
        cell: (p) => <span className="block px-2 text-sm whitespace-nowrap">{shortDate(p.createdAt)}</span>,
      },
      {
        id: "invited",
        label: "Request sent",
        kind: "text",
        className: "min-w-28",
        value: (p) => shortDate(p.inviteSentAt),
        sortValue: (p) => timeOf(p.inviteSentAt),
        cell: (p) => <span className="block px-2 text-sm whitespace-nowrap">{shortDate(p.inviteSentAt)}</span>,
      },
      {
        id: "accepted",
        label: "Accepted",
        kind: "text",
        className: "min-w-28",
        value: (p) => shortDate(p.acceptedAt),
        sortValue: (p) => timeOf(p.acceptedAt),
        cell: (p) => <span className="block px-2 text-sm whitespace-nowrap">{shortDate(p.acceptedAt)}</span>,
      },
      {
        id: "loomDate",
        label: "Loom sent",
        kind: "text",
        className: "min-w-28",
        value: (p) => shortDate(p.loomSentAt),
        sortValue: (p) => timeOf(p.loomSentAt),
        cell: (p) => <span className="block px-2 text-sm whitespace-nowrap">{shortDate(p.loomSentAt)}</span>,
      },
      textColumn("metaAds", "Meta ads", "metaAds", ops, "min-w-48 max-w-72", true),
      {
        id: "linkedinStatus",
        label: "LinkedIn status",
        kind: "enum",
        className: "min-w-36",
        options: LINKEDIN_STATUSES.map((v) => LINKEDIN_STATUS_LABEL[v]),
        value: (p) => linkedinLabel(p),
        sortValue: (p) => LINKEDIN_STATUSES.indexOf(p.linkedinStatus),
        cell: (p) => <LinkedinCell person={p} ops={ops} />,
      },
      {
        id: "primary",
        label: "Primary",
        kind: "enum",
        className: "min-w-28",
        options: CHANNELS.map((v) => CHANNEL_LABEL[v]),
        value: (p) => primaryLabel(p),
        cell: (p) => <PrimaryCell person={p} ops={ops} />,
      },
      {
        id: "loomMade",
        label: "Loom Made",
        kind: "enum",
        className: "min-w-28",
        options: ["Loom recorded", "No Loom recorded"],
        value: (p) => (p.loomMade ? "Loom recorded" : "No Loom recorded"),
        sortValue: (p) => (p.loomMade ? 1 : 0),
        cell: (p) => <LoomMadeCell person={p} ops={ops} />,
      },
      {
        id: "step",
        label: "Follow-up",
        kind: "enum",
        className: "min-w-40",
        options: STEP_FILTER_LABELS,
        value: (p) => stepText(p),
        sortValue: (p) => stepOrder(p),
        cell: (p) => <StepCell person={p} ops={ops} />,
      },
      {
        id: "next",
        label: "Next step",
        kind: "text",
        className: "min-w-44",
        value: (p) => nextStepText(p, today, zone),
        sortValue: (p) => nextAction(p, today, zone)?.dueDate ?? "",
        cell: (p) => {
          const text = nextStepText(p, today, zone);
          const late = text.endsWith("overdue");
          return <span className={late ? "block px-2 text-sm font-semibold whitespace-nowrap text-[#a50e0e]" : "block px-2 text-sm whitespace-nowrap"}>{text}</span>;
        },
      },
      {
        id: "outcome",
        label: "Outcome",
        kind: "enum",
        className: "min-w-40",
        options: OUTCOMES.map((o) => OUTCOME_LABEL[o]),
        value: (p) => { const o = displayOutcome(p.outcome); return o ? OUTCOME_LABEL[o] : ""; },
        sortValue: (p) => { const o = displayOutcome(p.outcome); return o ? OUTCOMES.indexOf(o) : ""; },
        cell: (p) => <OutcomeCell person={p} ops={ops} />,
      },
      textColumn("role", "Role", "role", ops, "min-w-36"),
      textColumn("linkedin", "LinkedIn", "linkedinUrl", ops, "min-w-48 max-w-72", true),
      textColumn("email", "Email", "email", ops, "min-w-52"),
      textColumn("firm", "Firm", "firm", ops, "min-w-52"),
      textColumn("location", "Location", "location", ops, "min-w-40"),
      textColumn("website", "Website", "website", ops, "min-w-48 max-w-72", true),
      textColumn("phone", "Phone", "phone", ops, "min-w-36"),
      {
        id: "lastTouched",
        label: "Last touched",
        kind: "text",
        className: "min-w-28",
        value: (p) => shortDate(p.lastTouchedAt),
        sortValue: (p) => timeOf(p.lastTouchedAt),
        cell: (p) => <span className="block px-2 text-sm whitespace-nowrap text-ink/70">{shortDate(p.lastTouchedAt)}</span>,
      },
      textColumn("notes", "Notes", "notes", ops, "min-w-72"),
    ];
    return cols.map((col) => ({ ...col, width: PEOPLE_WIDTHS[col.id] }));
  }, [ops, today, zone]);

  const selectedIds = [...selected].filter((id) => people.some((p) => p.id === id));
  const selection = useMemo(() => ({ selected, toggle, setMany }), [selected, toggle, setMany]);

  function idsForm(ids: string[]) {
    const form = new FormData();
    for (const id of ids) form.append("id", id);
    return form;
  }

  return (
    <Grid
      rows={people}
      columns={columns}
      rowKey={rowKey}
      selection={selection}
      cardFields={["linkedinStatus", "primary", "loomMade", "step", "next", "firm", "phone"]}
      empty="No people yet."
      toolbar={({ visible, filtered, clear }) => (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" disabled={pending} onClick={() => start(() => addPerson())}>
            Add row
          </Button>
          <ImportDialog />
          {selectedIds.length > 0 && confirm !== "delete" ? (
            <Button type="button" variant="outline" onClick={() => setConfirm("delete")}>
              Delete {selectedIds.length}
            </Button>
          ) : null}
          {confirm === "delete" ? (
            <span className="flex items-center gap-2 rounded-xl bg-deep px-3 py-1.5 text-sm">
              Delete {selectedIds.length} people?
              <Button
                type="button"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await deletePeople(idsForm(selectedIds));
                    setSelected(new Set());
                    setConfirm(null);
                  })
                }
              >
                Delete
              </Button>
              <Button type="button" variant="outline" onClick={() => setConfirm(null)}>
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
            {visible.length === people.length ? `${people.length} ${people.length === 1 ? "row" : "rows"}` : `${visible.length} of ${people.length}`}
          </span>
          {confirm === "clear" ? (
            <span className="flex items-center gap-2 rounded-xl bg-deep px-3 py-1.5 text-sm">
              Remove every person?
              <Button type="button" disabled={pending} onClick={() => start(() => clearPeople())}>
                Clear all
              </Button>
              <Button type="button" variant="outline" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
            </span>
          ) : (
            <Button type="button" variant="ghost" className="text-ink/60" onClick={() => setConfirm("clear")}>
              Clear all
            </Button>
          )}
        </div>
      )}
    />
  );
}

const PEOPLE_WIDTHS: Record<string, number> = {
  name: 200,
  list: 130,
  state: 80,
  emailStatus: 150,
  emailConfidence: 130,
  source: 170,
  added: 110,
  invited: 120,
  accepted: 110,
  loomDate: 110,
  metaAds: 230,
  linkedinStatus: 160,
  primary: 120,
  loomMade: 120,
  step: 170,
  next: 190,
  outcome: 160,
  role: 170,
  linkedin: 230,
  email: 250,
  firm: 250,
  location: 170,
  website: 230,
  phone: 150,
  lastTouched: 130,
  notes: 340,
};

function rowKey(p: Person) {
  return p.id;
}

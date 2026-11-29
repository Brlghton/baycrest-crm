"use client";

import { useMemo } from "react";
import { ChipPill } from "@/components/grid/chip";
import { Grid, type Column } from "@/components/grid/grid";
import { TOTAL_CALLS, dueAction, upcomingAction, type DueAction } from "@/lib/cadence";
import { CHIP } from "@/lib/colors";
import { formatDay } from "@/lib/dates";
import { mailtoHref, safeWebUrl, telHref } from "@/lib/links";
import { OUTCOMES, OUTCOME_LABEL, isOutcome } from "@/lib/outcomes";
import { LoomMadeCell, NameCell, OutcomeCell, PrimaryCell, STEP_FILTER_LABELS, StepCell, primaryLabel, stepOrder, stepText } from "./cells";
import type { Ops, Person } from "./types";

type Row = { person: Person; due: DueAction };

/** Plain-English instruction for the step, plus where to do it. */
function actionFor({ person, due }: Row): { text: string; href: string | null; external: boolean } {
  if (due.kind === "call") {
    const href = telHref(person.phone);
    const n = due.callNumber ?? 1;
    const text = n >= TOTAL_CALLS ? `Call them, last try (${n} of ${TOTAL_CALLS})` : n > 1 ? `Call them + voicemail (${n} of ${TOTAL_CALLS})` : `Call them (${n} of ${TOTAL_CALLS})`;
    return { text: href ? text : `${text}, add a phone number`, href, external: false };
  }
  if (due.channel === "linkedin") {
    const href = safeWebUrl(person.linkedinUrl);
    return { text: href ? "Follow up on LinkedIn" : "Follow up on LinkedIn (add their LinkedIn)", href, external: true };
  }
  const href = mailtoHref(person.email);
  let text = "Follow up by email";
  if (due.primary === "linkedin" && due.step === "follow_up_2") text = "Email them the Loom";
  else if (due.primary === "linkedin" && due.step === "follow_up_3") text = "Email follow-up";
  else if (due.step === "follow_up_2") text = "Email follow-up 2";
  else if (due.step === "follow_up_3") text = "Email follow-up 3";
  return { text: href ? text : `${text} (add an email)`, href, external: false };
}

function ActionCell({ row }: { row: Row }) {
  const { text, href, external } = actionFor(row);
  const pill = <ChipPill label={text} chip={row.due.kind === "call" ? CHIP.green : CHIP.blue} className="font-semibold" />;
  if (!href) return <span className="flex h-8 items-center px-1.5">{pill}</span>;
  return (
    <a
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noreferrer" : undefined}
      title={external ? "Opens their LinkedIn" : undefined}
      className="flex h-8 items-center px-1.5 hover:opacity-80"
    >
      {pill}
    </a>
  );
}

export function TodayView({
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
  const { dueItems, upcomingItems } = useMemo(() => {
    const dueItems: Row[] = [];
    const upcomingItems: Row[] = [];
    for (const person of people) {
      const due = dueAction(person, today, zone);
      if (due) dueItems.push({ person, due });
      const next = upcomingAction(person, today, zone, 2);
      if (next) upcomingItems.push({ person, due: next });
    }
    dueItems.sort((a, b) => {
      if (a.due.state !== b.due.state) return a.due.state === "overdue" ? -1 : 1;
      return a.due.dueDate.localeCompare(b.due.dueDate) || a.person.name.localeCompare(b.person.name);
    });
    upcomingItems.sort((a, b) => a.due.dueDate.localeCompare(b.due.dueDate) || a.person.name.localeCompare(b.person.name));
    return { dueItems, upcomingItems };
  }, [people, today, zone]);

  const todayColumns = useMemo(() => columnsFor("today", ops), [ops]);
  const upcomingColumns = useMemo(() => columnsFor("upcoming", ops), [ops]);

  return (
    <div className="grid gap-8">
      <Grid rows={dueItems} columns={todayColumns} rowKey={rowKey} empty="Nothing due today." maxHeight="max-h-[60dvh]" />
      <div className="grid gap-2">
        <h2 className="text-lg font-semibold tracking-tight">Next 2 days</h2>
        <Grid rows={upcomingItems} columns={upcomingColumns} rowKey={rowKey} empty="Nothing in the next 2 days." maxHeight="max-h-[50dvh]" />
      </div>
    </div>
  );
}

function rowKey(row: Row) {
  return row.person.id;
}

function columnsFor(mode: "today" | "upcoming", ops: Ops): Column<Row>[] {
  const cols: Column<Row>[] = [
    {
      id: "name",
      label: "Name",
      kind: "text",
      sticky: true,
      className: "min-w-44 w-48",
      value: (r) => r.person.name,
      cell: (r) => <NameCell person={r.person} ops={ops} />,
    },
    {
      id: "action",
      label: "What to do",
      kind: "enum",
      className: "min-w-56",
      value: (r) => actionFor(r).text,
      cell: (r) => <ActionCell row={r} />,
    },
    {
      id: "due",
      label: "Due",
      kind: "enum",
      className: "min-w-24",
      value: (r) => (mode === "today" ? (r.due.state === "overdue" ? "Overdue" : "Today") : formatDay(r.due.dueDate)),
      sortValue: (r) => r.due.dueDate,
      cell: (r) => (
        <span className={r.due.state === "overdue" ? "block px-2 font-semibold text-[#a50e0e]" : "block px-2"}>
          {mode === "today" ? (r.due.state === "overdue" ? "Overdue" : "Today") : formatDay(r.due.dueDate)}
        </span>
      ),
    },
  ];
  if (mode === "today") {
    cols.push({
      id: "done",
      label: "Done",
      kind: "enum",
      className: "min-w-20",
      value: () => "",
      cell: (r) => (
        <button
          type="button"
          onClick={() => ops.completeStep(r.person.id, r.due.step)}
          className="mx-1 h-6 rounded-md bg-ink px-3 text-xs font-medium text-canvas hover:bg-ink/85"
        >
          Done
        </button>
      ),
    });
  }
  cols.push(
    {
      id: "firm",
      label: "Firm",
      kind: "text",
      className: "min-w-48",
      value: (r) => r.person.firm ?? "",
      cell: (r) => <span className="block truncate px-2">{r.person.firm}</span>,
    },
    {
      id: "primary",
      label: "Primary",
      kind: "enum",
      className: "min-w-28",
      value: (r) => primaryLabel(r.person),
      cell: (r) => <PrimaryCell person={r.person} ops={ops} />,
    },
    {
      id: "loomMade",
      label: "Loom Made",
      kind: "enum",
      className: "min-w-28",
      options: ["Loom recorded", "No Loom recorded"],
      value: (r) => (r.person.loomMade ? "Loom recorded" : "No Loom recorded"),
      sortValue: (r) => (r.person.loomMade ? 1 : 0),
      cell: (r) => <LoomMadeCell person={r.person} ops={ops} />,
    },
    {
      id: "step",
      label: "Follow-up",
      kind: "enum",
      className: "min-w-40",
      options: STEP_FILTER_LABELS,
      value: (r) => stepText(r.person),
      sortValue: (r) => stepOrder(r.person),
      cell: (r) => <StepCell person={r.person} ops={ops} />,
    },
    {
      id: "outcome",
      label: "Outcome",
      kind: "enum",
      className: "min-w-40",
      options: OUTCOMES.map((o) => OUTCOME_LABEL[o]),
      value: (r) => (isOutcome(r.person.outcome) ? OUTCOME_LABEL[r.person.outcome] : ""),
      cell: (r) => <OutcomeCell person={r.person} ops={ops} />,
    },
    {
      id: "linkedin",
      label: "LinkedIn",
      kind: "text",
      className: "min-w-24",
      value: (r) => r.person.linkedinUrl ?? "",
      cell: (r) => {
        const href = safeWebUrl(r.person.linkedinUrl);
        return href ? (
          <a href={href} target="_blank" rel="noreferrer" className="block px-2 text-xs font-medium underline">
            Open
          </a>
        ) : null;
      },
    },
    {
      id: "email",
      label: "Email",
      kind: "text",
      className: "min-w-52",
      value: (r) => r.person.email ?? "",
      cell: (r) => {
        const href = mailtoHref(r.person.email);
        return href ? (
          <a href={href} className="block truncate px-2 underline">
            {r.person.email}
          </a>
        ) : null;
      },
    },
    {
      id: "phone",
      label: "Phone",
      kind: "text",
      className: "min-w-36",
      value: (r) => r.person.phone ?? "",
      cell: (r) => {
        const href = telHref(r.person.phone);
        return href ? (
          <a href={href} className="block px-2 underline">
            {r.person.phone}
          </a>
        ) : null;
      },
    },
  );
  return cols.map((col) => ({ ...col, width: TODAY_WIDTHS[col.id] }));
}

const TODAY_WIDTHS: Record<string, number> = {
  name: 200,
  firm: 240,
  action: 290,
  due: 110,
  done: 90,
  primary: 120,
  loomMade: 120,
  step: 170,
  outcome: 160,
  linkedin: 100,
  email: 250,
  phone: 150,
};

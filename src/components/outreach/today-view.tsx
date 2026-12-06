"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { checkRepliesNow, createFollowUpDraft } from "@/app/outreach/actions";
import { ChipPill } from "@/components/grid/chip";
import { Grid, type Column } from "@/components/grid/grid";
import { DEAD_LEAD, PATHWAYS, PLANS, labelForType, dueAction, nextAction, pathwayOf, primaryOf, stepKeysFor, stepLabel, upcomingAction, type DueAction } from "@/lib/cadence";
import { CHIP, OUTCOME_CHIP, stepChipFor } from "@/lib/colors";
import { formatDay } from "@/lib/dates";
import { mailtoHref, safeWebUrl } from "@/lib/links";
import { OUTCOMES, OUTCOME_LABEL, displayOutcome, hasReplied } from "@/lib/outcomes";
import { EMAIL_FOLLOW_UP_TOUCHPOINT } from "@/lib/queues";
import { NameCell, TypeTag, typeText, OutcomeCell, PrimaryCell, STEP_FILTER_LABELS, StepCell, primaryLabel, stepOrder, stepText } from "./cells";
import { SendLoomNowSection } from "./queues-view";
import type { Ops, Person } from "./types";

type Row = { person: Person; due: DueAction };

type Drafting = { busyId: string | null; run: (row: Row) => void };

/** Email pathway touchpoints on days 2, 5, 9 and 12 get a one click Gmail draft. */
function canDraft({ person, due }: Row) {
  return due.kind !== "close" && due.step in EMAIL_FOLLOW_UP_TOUCHPOINT && pathwayOf(person) === "email" && !!mailtoHref(person.email);
}

/** Plain-English instruction for the step, plus where to do it. */
function actionFor({ person, due: raw }: Row): { text: string; href: string | null; external: boolean } {
  const due = { ...raw, action: labelForType(raw.action, person.outreachType) };
  if (due.kind === "close") return { text: due.action, href: null, external: false };
  if (due.channel === "linkedin") {
    const href = safeWebUrl(person.linkedinUrl);
    return { text: href ? due.action : `${due.action} (add their LinkedIn)`, href, external: true };
  }
  const href = mailtoHref(person.email);
  return { text: href ? due.action : `${due.action} (add an email)`, href, external: false };
}

function ActionCell({ row }: { row: Row }) {
  const { text, href, external } = actionFor(row);
  const pill = (
    <ChipPill label={text} chip={row.due.kind === "close" ? CHIP.gray : row.due.channel === "linkedin" ? CHIP.blue : CHIP.purple} className="font-semibold" />
  );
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

  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  // Gmail reply check whenever Follow-up loads (the server skips it if it ran in the last 2 minutes).
  useEffect(() => {
    let live = true;
    checkRepliesNow()
      .then((result) => {
        if (live && result.replied > 0) router.refresh();
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [router]);

  const runDraft = useCallback(async (row: Row) => {
    setBusyId(row.person.id);
    setNotice("");
    try {
      const result = await createFollowUpDraft(row.person.id, row.due.step);
      const who = row.person.name || "this person";
      setNotice(result.ok ? `Draft created for ${who}${result.note ? ` (${result.note})` : ""}. Check Gmail Drafts.` : `${who}: ${result.error}`);
    } catch {
      setNotice("Something went wrong. Nothing was changed.");
    }
    setBusyId(null);
  }, []);
  const drafting = useMemo<Drafting>(() => ({ busyId, run: (row) => void runDraft(row) }), [busyId, runDraft]);

  const todayColumns = useMemo(() => columnsFor("today", ops, drafting), [ops, drafting]);
  const upcomingColumns = useMemo(() => columnsFor("upcoming", ops, drafting), [ops, drafting]);

  return (
    <div className="grid gap-8">
      <SendLoomNowSection people={people} ops={ops} />
      {notice ? <p className="text-sm font-medium">{notice}</p> : null}
      <Grid rows={dueItems} columns={todayColumns} rowKey={rowKey} empty="Nothing due today." maxHeight="max-h-[60dvh]" />
      <div className="grid gap-2">
        <h2 className="text-lg font-semibold tracking-tight">Next 2 days</h2>
        <Grid rows={upcomingItems} columns={upcomingColumns} rowKey={rowKey} empty="Nothing in the next 2 days." maxHeight="max-h-[50dvh]" />
        <PipelineStatus people={people} today={today} zone={zone} />
      </div>
    </div>
  );
}

function rowKey(row: Row) {
  return row.person.id;
}

function columnsFor(mode: "today" | "upcoming", ops: Ops, drafting: Drafting): Column<Row>[] {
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
      id: "type",
      label: "Type",
      kind: "enum",
      className: "min-w-28",
      options: ["Interview", "Pitch"],
      value: (r) => typeText(r.person.outreachType),
      cell: (r) => <TypeTag type={r.person.outreachType} />,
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
      id: "draft",
      label: "Gmail",
      kind: "enum",
      className: "min-w-36",
      value: (r) => (canDraft(r) ? (r.person.gmailThreadId ? "Draft reply" : "Draft (new email)") : ""),
      cell: (r) =>
        canDraft(r) ? (
          <button
            type="button"
            disabled={drafting.busyId !== null}
            onClick={() => drafting.run(r)}
            title={r.person.gmailThreadId ? undefined : "No Gmail thread on file, so this saves a new email"}
            className="mx-1 h-6 rounded-md bg-ink px-3 text-xs font-medium whitespace-nowrap text-canvas hover:bg-ink/85 disabled:opacity-60"
          >
            {drafting.busyId === r.person.id ? "Saving" : r.person.gmailThreadId ? "Draft reply" : "Draft (new email)"}
          </button>
        ) : null,
    });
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
      value: (r) => { const o = displayOutcome(r.person.outcome); return o ? OUTCOME_LABEL[o] : ""; },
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
  );
  return cols.map((col) => ({ ...col, width: TODAY_WIDTHS[col.id] }));
}

const TODAY_WIDTHS: Record<string, number> = {
  type: 110,
  draft: 150,
  name: 200,
  firm: 240,
  action: 290,
  due: 110,
  done: 90,
  primary: 120,
  step: 170,
  outcome: 160,
  linkedin: 100,
  email: 250,
};

/** Dropdown: everyone in a follow-up sequence, where they are, and when the next step is due. Filterable. */
function PipelineStatus({ people, today, zone }: { people: Person[]; today: string; zone: string }) {
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("");
  const [outcome, setOutcome] = useState("");
  const [primary, setPrimary] = useState("");

  const all = useMemo(() => {
    return people
      .filter((p) => p.step)
      .map((p) => {
        const next = nextAction(p, today, zone);
        const replied = hasReplied(p.outcome);
        const ended = p.step === DEAD_LEAD || replied || p.outcome === "closed";
        const pathway = pathwayOf(p);
        const stageText = replied ? "Replied" : stepLabel(p.step, pathway);
        return { person: p, next, ended, replied, pathway, stageText, order: next ? next.dueDate : "9999" };
      })
      .sort((a, b) => Number(a.ended) - Number(b.ended) || a.order.localeCompare(b.order) || a.person.name.localeCompare(b.person.name));
  }, [people, today, zone]);

  const stages = useMemo(() => {
    const labels = new Set<string>();
    for (const pathway of PATHWAYS) for (const key of stepKeysFor(pathway)) labels.add(stepLabel(key, pathway));
    return ["Replied", ...labels];
  }, []);

  const q = search.trim().toLowerCase();
  const rows = all.filter((r) => {
    if (q && !`${r.person.name} ${r.person.firm ?? ""}`.toLowerCase().includes(q)) return false;
    if (stage) {
      // Replied people are filtered under Replied, and under the stage they replied on.
      if (stage === "Replied" ? !r.replied : stepLabel(r.person.step, r.pathway) !== stage) return false;
    }
    if (outcome) {
      const o = displayOutcome(r.person.outcome);
      if (outcome === "none" ? o != null : o !== outcome) return false;
    }
    if (primary && primaryOf(r.person) !== primary) return false;
    return true;
  });

  const field = "h-8 rounded-md border border-[#c7c9cc] bg-white px-2 text-sm text-black";
  return (
    <details className="group rounded-xl border border-[#c7c9cc] bg-white">
      <summary className="cursor-pointer select-none px-3 py-2 text-sm font-semibold text-black">
        Pipeline status ({rows.length}
        {rows.length === all.length ? "" : ` of ${all.length}`} {all.length === 1 ? "person" : "people"})
      </summary>
      <div className="flex flex-wrap items-center gap-2 border-t border-[#e2e3e5] px-3 py-2">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name or firm"
          aria-label="Search name or firm"
          className={`${field} w-52`}
        />
        <select value={stage} onChange={(e) => setStage(e.target.value)} aria-label="Filter by stage" className={field}>
          <option value="">All stages</option>
          {stages.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select value={outcome} onChange={(e) => setOutcome(e.target.value)} aria-label="Filter by outcome" className={field}>
          <option value="">All outcomes</option>
          <option value="none">No outcome yet</option>
          {OUTCOMES.map((o) => (
            <option key={o} value={o}>
              {OUTCOME_LABEL[o]}
            </option>
          ))}
        </select>
        <select value={primary} onChange={(e) => setPrimary(e.target.value)} aria-label="Filter by primary channel" className={field}>
          <option value="">All channels</option>
          <option value="linkedin">LinkedIn primary</option>
          <option value="email">Email primary</option>
        </select>
        {search || stage || outcome || primary ? (
          <button
            type="button"
            className="h-8 rounded-md px-2 text-sm font-medium text-black underline"
            onClick={() => {
              setSearch("");
              setStage("");
              setOutcome("");
              setPrimary("");
            }}
          >
            Clear
          </button>
        ) : null}
      </div>
      <div className="overflow-x-auto border-t border-[#e2e3e5]">
        <table className="w-full min-w-[40rem] text-left text-sm text-black">
          <thead>
            <tr className="bg-[#f1f3f4] text-[13px] font-bold">
              {["Name", "Firm", "Where they are", "Next due", "Outcome"].map((h) => (
                <th key={h} className="px-3 py-2">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td className="px-3 py-3" colSpan={5}>
                  {all.length === 0 ? "Nobody is in a follow-up sequence yet." : "Nobody matches those filters."}
                </td>
              </tr>
            ) : (
              rows.map(({ person, next, ended, replied, pathway }) => {
                const o = displayOutcome(person.outcome);
                const channel = PLANS[pathway].find((s) => s.key === person.step)?.channel;
                return (
                  <tr key={person.id} className="border-t border-[#e2e3e5]">
                    <td className="px-3 py-1.5 font-medium">{person.name}</td>
                    <td className="px-3 py-1.5">{person.firm ?? ""}</td>
                    <td className="px-3 py-1.5">
                      <ChipPill label={labelForType(stepLabel(person.step, pathway), person.outreachType)} chip={stepChipFor(person.step ?? "", channel)} />
                      {replied ? <span className="ml-2 text-xs font-semibold">Replied, follow-ups stopped</span> : null}
                    </td>
                    <td className="px-3 py-1.5">
                      {next
                        ? next.state === "overdue"
                          ? `Overdue (was ${formatDay(next.dueDate)})`
                          : next.state === "due"
                            ? "Today"
                            : formatDay(next.dueDate)
                        : ended
                          ? "None"
                          : ""}
                    </td>
                    <td className="px-3 py-1.5">{o ? <ChipPill label={OUTCOME_LABEL[o]} chip={OUTCOME_CHIP[o]} /> : null}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </details>
  );
}

"use client";

import { useMemo, useState, useTransition } from "react";
import { updateProspectField } from "@/app/outreach/actions";
import { addFlowPerson, setLinkedinFlow, undoFlow } from "@/app/outreach/flow-actions";
import { ImportDialog } from "@/components/import-dialog";
import { Button } from "@/components/ui/button";
import {
  LI_ACTIONS,
  isWeekend,
  todayBatch,
  compareOutreachRows,
  countByDay,
  liPressed,
  linkedinStamp,
  matchesLiFilter,
  matchesQuery,
  mergeTemplate,
  type FlowTemplates,
  type LiAction,
  type LiFilter,
} from "@/lib/flow";
import { safeWebUrl } from "@/lib/links";
import { ActionBtn, FilterChips, GoalLine, InlineField, NOTE_LIMIT, TemplateBox, useCopy, usePatchedPeople, useTemplates } from "./flow-bits";
import type { Person } from "./types";

const FILTERS: { id: LiFilter; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "queue", label: "Queue" },
  { id: "follow", label: "Waiting" },
  { id: "done", label: "Done" },
  { id: "all", label: "All" },
];

const ACTION_LABEL: Record<LiAction, string> = {
  connect_note: "With note",
  connect_plain: "No note",
  accepted: "Accepted",
  interview_asked: "Asked",
  replied: "Replied",
  booked: "Booked",
  skipped: "Skip",
};

const PAGE = 40;

export function LinkedinDesk({
  people: serverPeople,
  templates: initialTemplates,
  today,
  zone,
}: {
  people: Person[];
  templates: FlowTemplates;
  today: string;
  zone: string;
}) {
  const { people, patch } = usePatchedPeople(serverPeople);
  const { templates, edit, save } = useTemplates(initialTemplates);
  const { copied, copy } = useCopy();
  const [, start] = useTransition();
  const [filter, setFilter] = useState<LiFilter>("today");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const filterKey = `${filter}|${query}`;
  const [seenKey, setSeenKey] = useState(filterKey);
  if (seenKey !== filterKey) {
    setSeenKey(filterKey);
    setLimit(PAGE);
  }

  const progress = useMemo(() => countByDay(people.map((person) => person.liConnectSentAt), today, zone), [people, today, zone]);
  const rows = useMemo(() => {
    if (filter === "today") return todayBatch(people, "linkedin", today, zone).filter((person) => matchesQuery(person, query));
    return people
      .filter((person) => matchesLiFilter(person.liFlow, filter) && matchesQuery(person, query))
      .sort((a, b) => compareOutreachRows(a, b, "linkedin"));
  }, [people, filter, query, today, zone]);
  const visible = rows.slice(0, limit);

  function saveField(id: string, field: "name" | "firm" | "linkedinUrl", value: string) {
    patch(id, { [field]: value });
    start(() => updateProspectField(id, field, value));
  }

  function mark(person: Person, action: LiAction) {
    const now = new Date();
    if (action === "connect_note" || action === "connect_plain") {
      patch(person.id, {
        liFlow: "connect_sent",
        liConnectNote: action === "connect_note",
        liConnectSentAt: person.liConnectSentAt ?? now,
      });
    } else if (action === "accepted") {
      patch(person.id, { liFlow: "accepted", liAcceptedAt: person.liAcceptedAt ?? now });
    } else if (action === "interview_asked") {
      patch(person.id, { liFlow: "interview_asked", liInterviewAskedAt: person.liInterviewAskedAt ?? now });
    } else if (action === "replied") {
      patch(person.id, { liFlow: "replied", liRepliedAt: person.liRepliedAt ?? now });
    } else if (action === "booked") {
      patch(person.id, { liFlow: "booked", liBookedAt: person.liBookedAt ?? now });
    } else {
      patch(person.id, { liFlow: "skipped", liSkippedAt: person.liSkippedAt ?? now });
    }
    start(() => setLinkedinFlow(person.id, action));
  }

  function undo(person: Person) {
    patch(person.id, { liFlow: null, liConnectNote: null, liConnectSentAt: null, liSkippedAt: null });
    start(() => undoFlow(person.id, "linkedin"));
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="text-xl font-semibold tracking-tight">LinkedIn</h1>
          <GoalLine todayCount={progress.todayCount} weekCount={progress.weekCount} days={progress.days} today={today} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" className="h-9" onClick={() => start(() => addFlowPerson())}>
            Add
          </Button>
          <ImportDialog />
        </div>
      </div>

      <div className="grid gap-2 lg:grid-cols-2">
        <TemplateBox
          label="Connection note (optional)"
          value={templates.liNote}
          rows={2}
          count={{ current: templates.liNote.length, max: NOTE_LIMIT }}
          onChange={(value) => edit("liNote", value)}
          onBlur={() => save()}
        />
        <TemplateBox
          label="Interview ask (after they accept)"
          value={templates.liDm}
          rows={5}
          onChange={(value) => edit("liDm", value)}
          onBlur={() => save()}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <FilterChips value={filter} options={FILTERS} onChange={setFilter} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search"
          aria-label="Search"
          className="h-8 w-full max-w-xs rounded-lg border border-ink/15 bg-card px-2 text-sm outline-none focus:border-ink sm:w-56"
        />
        <span className="text-xs text-ink/50">{rows.length}</span>
      </div>

      {visible.length === 0 ? (
        <p className="text-sm text-ink/60">{filter === "today" && isWeekend(today) ? "Weekend. The next 20 show up Monday." : "Nothing in this list."}</p>
      ) : null}
      <ul className="grid gap-2">
        {visible.map((person) => {
          const note = mergeTemplate(templates.liNote, person);
          const ask = mergeTemplate(templates.liDm, person);
          const href = safeWebUrl(person.linkedinUrl);
          const stamp = linkedinStamp(person, zone);
          const meta = [person.role, stamp].filter(Boolean).join(" · ");
          return (
            <li key={person.id} className="rounded-xl border border-ink/10 bg-card px-2 py-2">
              <div className="grid items-start gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_auto]">
                <div className="grid gap-1">
                  <InlineField
                    value={person.name}
                    ariaLabel={`Name for ${person.name || "new person"}`}
                    placeholder="Name"
                    onSave={(value) => saveField(person.id, "name", value)}
                  />
                  <InlineField
                    value={person.firm ?? ""}
                    ariaLabel={`Firm for ${person.name || "new person"}`}
                    placeholder="Firm"
                    onSave={(value) => saveField(person.id, "firm", value)}
                  />
                  {meta ? <p className="truncate px-0.5 text-xs text-ink/55">{meta}</p> : null}
                </div>
                <div className="flex items-start gap-1">
                  <InlineField
                    value={person.linkedinUrl ?? ""}
                    ariaLabel={`LinkedIn URL for ${person.name || "new person"}`}
                    placeholder="LinkedIn URL"
                    onSave={(value) => saveField(person.id, "linkedinUrl", value)}
                  />
                  {href ? (
                    <a href={href} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center px-1 text-xs font-medium underline">
                      Open
                    </a>
                  ) : null}
                </div>
                {filter === "today" ? (
                  <div className="flex flex-wrap items-center gap-1">
                    {person.liFlow ? (
                      <>
                        <span className="px-1 text-xs font-medium text-ink/70">{person.liFlow === "connect_sent" ? "Sent" : "Done"}</span>
                        {person.liFlow === "connect_sent" ? (
                          <ActionBtn ariaLabel={`Undo for ${person.name || "new person"}`} onClick={() => undo(person)}>
                            Undo
                          </ActionBtn>
                        ) : null}
                      </>
                    ) : (
                      <>
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() => mark(person, "connect_plain")}
                            aria-label={`Connect with ${person.name || "new person"}`}
                            className="inline-flex h-9 items-center rounded-lg bg-ink px-4 text-sm font-medium text-canvas"
                          >
                            Connect
                          </a>
                        ) : null}
                        <ActionBtn ariaLabel={`Skip ${person.name || "new person"}`} onClick={() => mark(person, "skipped")}>
                          Skip
                        </ActionBtn>
                      </>
                    )}
                  </div>
                ) : (
                <div className="flex flex-wrap gap-1">
                  <ActionBtn
                    ariaLabel={`Copy connection note for ${person.name || "new person"}`}
                    warn={note.length > NOTE_LIMIT}
                    onClick={() => void copy(`${person.id}:note`, note)}
                  >
                    {copied === `${person.id}:note` ? "Copied" : note.length > NOTE_LIMIT ? `${note.length}/${NOTE_LIMIT}` : "Copy note"}
                  </ActionBtn>
                  <ActionBtn ariaLabel={`Copy interview ask for ${person.name || "new person"}`} onClick={() => void copy(`${person.id}:ask`, ask)}>
                    {copied === `${person.id}:ask` ? "Copied" : "Copy ask"}
                  </ActionBtn>
                  {LI_ACTIONS.map((action) => (
                    <ActionBtn
                      key={action}
                      pressed={liPressed(person.liFlow, person.liConnectNote, action)}
                      ariaLabel={`${ACTION_LABEL[action]} for ${person.name || "new person"}`}
                      onClick={() => {
                        if (action === "connect_note") void copy(`${person.id}:note`, note);
                        mark(person, action);
                      }}
                    >
                      {ACTION_LABEL[action]}
                    </ActionBtn>
                  ))}
                </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {rows.length > limit ? (
        <Button type="button" variant="outline" className="h-9 w-fit" onClick={() => setLimit((current) => current + PAGE)}>
          More
        </Button>
      ) : null}
    </div>
  );
}

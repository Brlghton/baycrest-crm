"use client";

import { useMemo, useState, useTransition } from "react";
import { updateProspectField } from "@/app/outreach/actions";
import { addFlowPerson, setEmailFlow, undoFlow } from "@/app/outreach/flow-actions";
import { ImportDialog } from "@/components/import-dialog";
import { Button } from "@/components/ui/button";
import {
  EMAIL_ACTIONS,
  EMAIL_DAILY_GOAL,
  isWeekend,
  todayBatch,
  compareOutreachRows,
  countByDay,
  emailPressed,
  emailStamp,
  gmailComposeHref,
  matchesEmailFilter,
  matchesQuery,
  mergeTemplate,
  type EmailAction,
  type EmailFilter,
  type FlowTemplates,
} from "@/lib/flow";
import { mailtoHref } from "@/lib/links";
import { ActionBtn, FilterChips, InlineField, TemplateBox, useCopy, usePatchedPeople, useTemplates } from "./flow-bits";
import type { Person } from "./types";

const FILTERS: { id: EmailFilter; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "queue", label: "Queue" },
  { id: "needs_email", label: "Needs email" },
  { id: "sent", label: "Sent" },
  { id: "replied", label: "Replied" },
  { id: "booked", label: "Booked" },
  { id: "passed", label: "Not interested" },
  { id: "all", label: "All" },
];

const ACTION_LABEL: Record<EmailAction, string> = {
  sent: "Mark sent",
  replied: "Replied",
  booked: "Booked",
  not_interested: "Not interested",
  skipped: "Skip",
};

const PAGE = 40;

export function EmailDesk({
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
  const [filter, setFilter] = useState<EmailFilter>("today");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const filterKey = `${filter}|${query}`;
  const [seenKey, setSeenKey] = useState(filterKey);
  if (seenKey !== filterKey) {
    setSeenKey(filterKey);
    setLimit(PAGE);
  }

  const progress = useMemo(() => countByDay(people.map((person) => person.emailSentAt), today, zone), [people, today, zone]);
  const rows = useMemo(() => {
    if (filter === "today") return todayBatch(people, "email", today, zone).filter((person) => matchesQuery(person, query));
    return people
      .filter((person) => matchesEmailFilter(person, filter) && matchesQuery(person, query))
      .sort((a, b) => compareOutreachRows(a, b, "email"));
  }, [people, filter, query, today, zone]);
  const visible = rows.slice(0, limit);

  function saveField(id: string, field: "name" | "firm" | "email", value: string) {
    patch(id, { [field]: value });
    start(() => updateProspectField(id, field, value));
  }

  function mark(person: Person, action: EmailAction) {
    const now = new Date();
    if (action === "sent") patch(person.id, { emailFlow: "sent", emailSentAt: person.emailSentAt ?? now });
    else if (action === "replied") patch(person.id, { emailFlow: "replied", emailRepliedAt: person.emailRepliedAt ?? now });
    else if (action === "booked") patch(person.id, { emailFlow: "booked", emailBookedAt: person.emailBookedAt ?? now });
    else patch(person.id, { emailFlow: action, emailPassedAt: person.emailPassedAt ?? now });
    start(() => setEmailFlow(person.id, action));
  }

  function undo(person: Person) {
    patch(person.id, { emailFlow: null, emailSentAt: null, emailPassedAt: null });
    start(() => undoFlow(person.id, "email"));
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="text-xl font-semibold tracking-tight">Email</h1>
          <p className="text-sm">
            <span className="font-semibold">{progress.todayCount}/{EMAIL_DAILY_GOAL} today</span>
            <span className="text-ink/70"> · {progress.weekCount} this week</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" className="h-9" onClick={() => start(() => addFlowPerson())}>
            Add
          </Button>
          <ImportDialog />
        </div>
      </div>

      <div className="grid gap-2">
        <label className="grid gap-1">
          <span className="text-xs font-medium text-ink/60">
            Subject <span className="font-normal">{`{firstName} {firm}`}</span>
          </span>
          <input
            value={templates.emailSubject}
            aria-label="Subject"
            onChange={(event) => edit("emailSubject", event.target.value)}
            onBlur={() => save()}
            className="h-8 w-full rounded-lg border border-ink/15 bg-card px-2 text-sm outline-none focus:border-ink"
          />
        </label>
        <TemplateBox
          label="Body"
          value={templates.emailBody}
          rows={11}
          onChange={(value) => edit("emailBody", value)}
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
          const subject = mergeTemplate(templates.emailSubject, person);
          const body = mergeTemplate(templates.emailBody, person);
          const email = person.email?.trim() ?? "";
          const valid = Boolean(mailtoHref(email));
          const gmail = valid ? gmailComposeHref(email, subject, body) : null;
          const stamp = emailStamp(person, zone);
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
                <InlineField
                  value={person.email ?? ""}
                  ariaLabel={`Email for ${person.name || "new person"}`}
                  placeholder="Email"
                  onSave={(value) => saveField(person.id, "email", value)}
                />
                {filter === "today" ? (
                  <div className="flex flex-wrap items-center gap-1">
                    {person.emailFlow && person.emailFlow !== "pending" ? (
                      <>
                        <span className="px-1 text-xs font-medium text-ink/70">{person.emailFlow === "sent" ? "Sent" : "Done"}</span>
                        {person.emailFlow === "sent" ? (
                          <ActionBtn ariaLabel={`Undo for ${person.name || "new person"}`} onClick={() => undo(person)}>
                            Undo
                          </ActionBtn>
                        ) : null}
                      </>
                    ) : (
                      <>
                        {gmail ? (
                          <a
                            href={gmail}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Write email to ${person.name || "new person"}`}
                            className="inline-flex h-9 items-center rounded-lg bg-ink px-4 text-sm font-medium text-canvas"
                          >
                            Write email
                          </a>
                        ) : null}
                        <ActionBtn ariaLabel={`Mark sent for ${person.name || "new person"}`} onClick={() => mark(person, "sent")}>
                          Mark sent
                        </ActionBtn>
                        <ActionBtn ariaLabel={`Skip ${person.name || "new person"}`} onClick={() => mark(person, "skipped")}>
                          Skip
                        </ActionBtn>
                      </>
                    )}
                  </div>
                ) : (
                <div className="flex flex-wrap gap-1">
                  <ActionBtn href={gmail} disabled={!gmail} ariaLabel={`Open Gmail for ${person.name || "new person"}`}>
                    Open in Gmail
                  </ActionBtn>
                  <ActionBtn
                    disabled={!email}
                    ariaLabel={`Copy email for ${person.name || "new person"}`}
                    onClick={() => void copy(`${person.id}:email`, email)}
                  >
                    {copied === `${person.id}:email` ? "Copied" : "Copy email"}
                  </ActionBtn>
                  <ActionBtn ariaLabel={`Copy body for ${person.name || "new person"}`} onClick={() => void copy(`${person.id}:body`, body)}>
                    {copied === `${person.id}:body` ? "Copied" : "Copy body"}
                  </ActionBtn>
                  {EMAIL_ACTIONS.map((action) => (
                    <ActionBtn
                      key={action}
                      pressed={emailPressed(person.emailFlow, action)}
                      ariaLabel={`${ACTION_LABEL[action]} for ${person.name || "new person"}`}
                      onClick={() => mark(person, action)}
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

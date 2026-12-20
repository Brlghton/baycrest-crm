"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Search, Undo2 } from "lucide-react";
import { updateProspectField } from "@/app/outreach/actions";
import { addFlowPerson, markFollowedUp, setLinkedinFlow, undoFlow, undoLast } from "@/app/outreach/flow-actions";
import { ChipSelect, type ChipOption } from "@/components/grid/chip";
import { ImportDialog } from "@/components/import-dialog";
import { AutoTextarea } from "@/components/ui/auto-textarea";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { CHIP } from "@/lib/colors";
import {
  LI_DAILY_GOAL,
  NOTE_LIMIT,
  compareOutreachRows,
  countByDay,
  METRICS,
  inMetric,
  isWeekend,
  liFollowUpsDue,
  matchesQuery,
  mergeTemplate,
  todayBatch,
  type LiAction,
  type FlowTemplates,
  type MetricKey,
} from "@/lib/flow";
import { safeWebUrl } from "@/lib/links";
import { liRewind } from "@/lib/undo";
import { cn } from "@/lib/utils";
import { useCopy, usePatchedPeople, useTemplates } from "./flow-bits";
import type { Person } from "./types";

type View = "today" | "all" | `${"week" | "total"}:${MetricKey}`;

const LI_STATUS: ChipOption[] = [
  { value: "connect_sent", label: "Request sent", chip: CHIP.blue },
  { value: "accepted", label: "Accepted", chip: CHIP.purple },
  { value: "interview_asked", label: "Messaged", chip: CHIP.amber },
  { value: "replied", label: "Positive reply", chip: CHIP.teal },
  { value: "booked", label: "Booked", chip: CHIP.green },
  { value: "not_interested", label: "Negative reply", chip: CHIP.red },
  { value: "skipped", label: "Skipped", chip: CHIP.gray },
];

const TOTAL_LABEL: Partial<Record<MetricKey, string>> = {
  sent: "Total invites sent",
  messaged: "Total messages sent",
  replies: "Total replies",
  positive: "Total positive replies",
  booked: "Total calls booked",
};
const bigChip = "h-7 px-3 text-[15px] !text-ink";

const PAGE = 40;
const primary = "inline-flex h-10 cursor-pointer items-center rounded-full bg-ink px-4 text-[15px] font-medium whitespace-nowrap text-canvas hover:bg-ink/85";
const secondary = "inline-flex h-10 cursor-pointer items-center rounded-full bg-deep px-4 text-[15px] font-medium whitespace-nowrap text-ink hover:brightness-95";
const quiet = "inline-flex h-10 cursor-pointer items-center px-2 text-[15px] font-medium text-ink hover:underline";
const COLUMNS = "md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_170px_270px]";

export function ChannelDesk({
  people: serverPeople,
  templates: initialTemplates,
  today,
  zone,
  undo,
}: {
  people: Person[];
  templates: FlowTemplates;
  today: string;
  zone: string;
  /** What the Undo button would take back, if anything. */
  undo?: string;
}) {
  const { people, patch } = usePatchedPeople(serverPeople);
  const { templates, edit, save } = useTemplates(initialTemplates);
  const { copied, copy } = useCopy();
  const [busy, start] = useTransition();
  const [view, setView] = useState<View>("today");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [editing, setEditing] = useState<Person | "new" | null>(null);

  const flowOf = (p: Person) => p.liFlow ?? null;
  const progress = countByDay(people.map((p) => p.liConnectSentAt), today, zone);
  const metrics = METRICS;
  const value = (key: MetricKey, scope: "week" | "total") => people.filter((p) => inMetric(p, key, scope, today, zone)).length;
  const colors: Record<MetricKey, string> = { sent: "bg-[#eff1e0]", messaged: "bg-white", replies: "bg-[#e3eef6]", positive: "bg-[#ebe9fc]", booked: "bg-[#fbeae6]" };

  const cardList = useRef<HTMLDivElement>(null);
  useEffect(() => {
    cardList.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [view]);

  const rows = useMemo(() => {
    const found = (p: Person) => matchesQuery(p, query);
    if (view === "today") return todayBatch(people, today, zone).filter(found);
    const keep = (p: Person) => {
      if (view === "all") return true;
      const [scope, key] = view.split(":") as ["week" | "total", MetricKey];
      return inMetric(p, key, scope, today, zone);
    };
    return people.filter((p) => keep(p) && found(p)).sort((a, b) => compareOutreachRows(a, b));
  }, [people, view, query, today, zone]);

  const due = liFollowUpsDue(people, today, zone);
  // Everyone who accepted stays here until they are messaged, however long ago that was.
  const toMessage = people.filter((p) => p.liFlow === "accepted").sort((a, b) => compareOutreachRows(a, b));
  // Today's list leaves them out so nobody shows twice.
  const listed = view === "today" ? rows.filter((p) => p.liFlow !== "accepted") : rows;

  function followedUp(person: Person) {
    patch(person.id, { liFollowedUpAt: new Date() });
    start(() => markFollowedUp(person.id));
  }

  function followUpActions(person: Person) {
    const href = safeWebUrl(person.linkedinUrl);
    const key = `${person.id}:followUp`;
    return (
      <>
        <button type="button" className={secondary} onClick={() => void copy(key, mergeTemplate(templates.liFollowUp, person))}>
          {copied === key ? "Copied" : "Copy follow up"}
        </button>
        {href ? <a href={href} target="_blank" rel="noreferrer" className={quiet}>Profile</a> : null}
        <button type="button" aria-label={`Followed up with ${person.name}`} className={primary} onClick={() => followedUp(person)}>Sent</button>
      </>
    );
  }

  function table(list: Person[], cell: (person: Person) => React.ReactNode) {
    return (
      <div className="rounded-[25px] bg-white">
        <div className={cn("hidden gap-4 border-b border-ink/10 px-6 py-3 text-center text-sm font-semibold text-ink md:grid", COLUMNS)}>
          <span>Name</span>
          <span>Firm</span>
          <span>Status</span>
          <span />
        </div>
        <ul className="divide-y divide-ink/10">
          {list.map((person) => (
            <li key={person.id} className={cn("grid items-center gap-2 px-4 py-4 text-center text-ink sm:px-6 md:gap-4", COLUMNS)}>
              <button type="button" onClick={() => setEditing(person)} title="Edit" className="min-w-0 cursor-pointer text-center">
                <p className="truncate text-[17px] font-semibold tracking-tight hover:underline">{person.name || "No name"}</p>
                <p className="truncate text-[15px]">{person.role}</p>
              </button>
              <div className="min-w-0">
                <p className="truncate text-base">{person.firm}</p>
              </div>
              <div className="mx-auto w-fit">
                <ChipSelect ariaLabel={`Status for ${person.name}`} value={flowOf(person)} options={LI_STATUS} allowBlank button blankLabel="Not sent" chipClassName={bigChip} onChange={(value) => setStatus(person, value)} />
              </div>
              <div className="flex items-center justify-center gap-1.5">{cell(person)}</div>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  function show(next: View) {
    setView(next);
    setQuery("");
    setLimit(PAGE);
  }

  // A tapped card shows only its own list, right under the cards.
  const [scope, metric] = view.includes(":") ? (view.split(":") as ["week" | "total", MetricKey]) : [null, null];
  const cardTitle = !metric ? null : scope === "total" ? TOTAL_LABEL[metric] : `${metrics.find((item) => item.key === metric)?.label} this week`;

  /** A blank status clears it and puts the person back in line. */
  function setStatus(person: Person, value: string) {
    const now = new Date();
    if (!value) {
      patch(person.id, { liFlow: null, liConnectSentAt: null });
      start(() => undoFlow(person.id));
      return;
    }
    const action = (value === "connect_sent" ? "connect_plain" : value) as LiAction;
    const stamp: Partial<Person> = { liFlow: value as Person["liFlow"], ...liRewind(action) };
    if (value === "connect_sent") stamp.liConnectSentAt = person.liConnectSentAt ?? now;
    if (value === "replied") stamp.liRepliedAt = person.liRepliedAt ?? now;
    if (value === "interview_asked") stamp.liInterviewAskedAt = person.liInterviewAskedAt ?? now;
    if (value === "booked") stamp.liBookedAt = person.liBookedAt ?? now;
    patch(person.id, stamp);
    start(() => setLinkedinFlow(person.id, action));
  }

  function actions(person: Person) {
    const flow = flowOf(person);
    const who = person.name || "new person";
    const href = safeWebUrl(person.linkedinUrl);
    const note = mergeTemplate(templates.liNote, person);
    const message = mergeTemplate(templates.liDm, person);
    if (!flow) {
      return (
        <>
          <button type="button" className={quiet} onClick={() => setStatus(person, "skipped")}>Skip</button>
          <button type="button" className={secondary} onClick={() => void copy(`${person.id}:note`, note)}>
            {copied === `${person.id}:note` ? "Copied" : "Copy note"}
          </button>
          {href ? (
            <a href={href} target="_blank" rel="noreferrer" aria-label={`Connect with ${who}`} className={primary} onClick={() => setStatus(person, "connect_sent")}>
              Connect
            </a>
          ) : null}
        </>
      );
    }
    return (
      <>
        {flow === "accepted" ? (
          <button type="button" className={secondary} onClick={() => void copy(`${person.id}:message`, message)}>
            {copied === `${person.id}:message` ? "Copied" : "Copy message"}
          </button>
        ) : null}
        {href ? <a href={href} target="_blank" rel="noreferrer" className={quiet}>Profile</a> : null}
        {flow === "accepted" ? (
          <button type="button" aria-label={`Messaged ${who}`} className={primary} onClick={() => setStatus(person, "interview_asked")}>Sent</button>
        ) : null}
      </>
    );
  }

  return (
    <div className="mx-auto max-w-[1030px]">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[34px] font-[550] tracking-[-0.055em] sm:text-[38px]">LinkedIn</h1>
        <div className="flex flex-wrap items-center gap-2">
          {undo ? (
            <Button type="button" variant="outline" disabled={busy} title={`Undo: ${undo}`} onClick={() => start(() => undoLast())}>
              <Undo2 /> Undo last action
            </Button>
          ) : null}
          <Button type="button" variant="outline" onClick={() => setEditing("new")}>Add person</Button>
          <div><ImportDialog /></div>
        </div>
      </div>

      {undo ? <p className="-mt-3 mb-4 text-right text-sm text-ink/55">Last action: {undo}</p> : null}

      <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-5">
        {metrics.map(({ key, label }) => (
          <div
            key={key}
            className="grid grid-cols-2 gap-2 sm:grid-cols-1"
          >
            <button
              type="button"
              aria-pressed={view === `week:${key}`}
              onClick={() => show(view === `week:${key}` ? "today" : `week:${key}`)}
              className={cn("flex cursor-pointer flex-col justify-between gap-3 rounded-[22px] p-4 text-left tracking-tight transition hover:brightness-95 aria-pressed:!bg-ink aria-pressed:text-white sm:gap-6 sm:rounded-[25px] sm:p-6", colors[key])}
            >
              <span className="text-sm font-medium sm:text-base">{label} this week</span>
              <span className="text-[36px] leading-none font-[450] tracking-[-0.065em] sm:text-[54px]">
                {value(key, "week")}
                {key === "sent" ? <span className="text-xl tracking-tight sm:text-2xl"> / {LI_DAILY_GOAL * 5}</span> : null}
              </span>
            </button>
            <button
              type="button"
              aria-pressed={view === `total:${key}`}
              onClick={() => show(view === `total:${key}` ? "today" : `total:${key}`)}
              className="flex cursor-pointer flex-col justify-between gap-2 rounded-2xl bg-white px-4 py-4 text-left text-ink transition hover:brightness-95 aria-pressed:bg-ink aria-pressed:text-white"
            >
              <span className="text-[15px] font-medium">{TOTAL_LABEL[key]}</span>
              <span className="text-3xl font-semibold tabular-nums">{value(key, "total")}</span>
            </button>
          </div>
        ))}
      </div>

      <div className="mb-6 grid grid-cols-5 gap-2 rounded-[25px] bg-white p-4 sm:px-6">
        {progress.days.map((day) => (
          <div key={day.iso} className="grid gap-1.5">
            <div className="flex items-baseline justify-between gap-1">
              <span className={cn("text-sm", day.iso === today ? "font-semibold" : "text-ink/55")}>{day.label}</span>
              <span className="text-sm font-semibold tabular-nums">{day.count}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-deep">
              <div className="h-full rounded-full bg-ink" style={{ width: `${Math.min(100, (day.count / LI_DAILY_GOAL) * 100)}%` }} />
            </div>
          </div>
        ))}
      </div>

      {cardTitle ? (
        <div ref={cardList} className="mb-3 flex scroll-mt-4 items-center justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight text-ink">{cardTitle}: {rows.length}</h2>
          <Button type="button" variant="outline" onClick={() => show("today")}>Back</Button>
        </div>
      ) : (
        <>
        <section className="mb-6 rounded-[25px] bg-white p-4 sm:p-6">
          <h2 className="mb-4 text-lg font-semibold tracking-tight">LinkedIn messages</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Note">
              <AutoTextarea spellCheck={false} maxLength={NOTE_LIMIT} value={templates.liNote} onChange={(e) => edit("liNote", e.target.value)} onBlur={() => save()} className={box} />
            </Field>
            <Field label="Message">
              <AutoTextarea spellCheck={false} value={templates.liDm} onChange={(e) => edit("liDm", e.target.value)} onBlur={() => save()} className={box} />
            </Field>
            <Field label="Follow up (2 days later)">
              <AutoTextarea spellCheck={false} value={templates.liFollowUp} onChange={(e) => edit("liFollowUp", e.target.value)} onBlur={() => save()} className={box} />
            </Field>
          </div>
        </section>

        {toMessage.length ? (
          <section className="mb-6">
            <h2 className="mb-3 text-lg font-semibold tracking-tight text-ink">Needs a message: {toMessage.length}</h2>
            {table(toMessage, actions)}
          </section>
        ) : null}

        {due.length ? (
          <section className="mb-6">
            <h2 className="mb-3 text-lg font-semibold tracking-tight text-ink">Follow up today: {due.length}</h2>
            {table(due, followUpActions)}
          </section>
        ) : null}

        <div className="mb-4 flex items-center gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-ink/10 bg-white px-4 focus-within:border-ink/50">
            <Search size={17} className="text-ink/55" />
            <input type="search" aria-label="Search people" placeholder="Search name, firm or email" value={query} onChange={(e) => setQuery(e.target.value)} className="h-12 min-w-0 flex-1 text-base outline-none sm:text-sm" />
          </label>
          <button type="button" aria-pressed={view === "all"} onClick={() => show(view === "all" ? "today" : "all")} className="h-12 cursor-pointer rounded-full bg-deep px-5 text-sm font-medium aria-pressed:bg-ink aria-pressed:text-white">
            Everyone
          </button>
        </div>

        </>
      )}

      {listed.length === 0 ? (
        <p className="rounded-[25px] bg-white p-10 text-center text-sm text-ink/60">
          {view === "today" && isWeekend(today) ? "Weekend. The next 20 show up Monday." : "Nobody here yet."}
        </p>
      ) : (
        table(listed.slice(0, limit), actions)
      )}
      {listed.length > limit ? (
        <Button type="button" variant="outline" className="mt-3" onClick={() => setLimit((n) => n + PAGE)}>More</Button>
      ) : null}

      <PersonDialog
        person={editing}
        onClose={() => setEditing(null)}
        onSave={(values) => {
          const target = editing;
          setEditing(null);
          if (target === "new") {
            start(() => addFlowPerson(values));
          } else if (target) {
            patch(target.id, values);
            start(async () => {
              for (const [field, value] of Object.entries(values)) await updateProspectField(target.id, field, value);
            });
          }
        }}
      />
    </div>
  );
}

const box = "w-full rounded-2xl border border-ink/10 bg-canvas p-3 text-base leading-6 outline-none focus:border-ink sm:text-sm";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="grid content-start gap-1.5">
      <span className="flex justify-between text-sm font-semibold">
        {label}
        {hint ? <span className="font-normal text-ink/45">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

function PersonDialog({
  person,
  onClose,
  onSave,
}: {
  person: Person | "new" | null;
  onClose: () => void;
  onSave: (values: Record<string, string>) => void;
}) {
  const existing = person && person !== "new" ? person : null;
  return (
    <Dialog open={person !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold tracking-tight">{existing ? "Edit person" : "Add person"}</DialogTitle>
        </DialogHeader>
        <form
          key={existing?.id ?? "new"}
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            onSave({ name: String(data.get("name")), firm: String(data.get("firm")), linkedinUrl: String(data.get("linkedinUrl")) });
          }}
        >
          <Field label="Name"><Input name="name" required defaultValue={existing?.name ?? ""} /></Field>
          <Field label="Firm"><Input name="firm" defaultValue={existing?.firm ?? ""} /></Field>
          <Field label="LinkedIn URL">
            <Input name="linkedinUrl" defaultValue={existing?.linkedinUrl ?? ""} />
          </Field>
          <Button type="submit">Save</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

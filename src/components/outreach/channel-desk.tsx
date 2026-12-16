"use client";

import { useMemo, useState, useTransition } from "react";
import { Search } from "lucide-react";
import { updateProspectField } from "@/app/outreach/actions";
import { addFlowPerson, setEmailFlow, setLinkedinFlow, undoFlow } from "@/app/outreach/flow-actions";
import { ChipPill, ChipSelect, type ChipOption } from "@/components/grid/chip";
import { ImportDialog } from "@/components/import-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { CHIP } from "@/lib/colors";
import {
  EMAIL_DAILY_GOAL,
  LI_DAILY_GOAL,
  NOTE_LIMIT,
  compareOutreachRows,
  countByDay,
  gmailComposeHref,
  isPositive,
  isWeekend,
  isoInZone,
  matchesQuery,
  mergeTemplate,
  positiveRate,
  todayBatch,
  wasMessaged,
  weekMonday,
  type EmailAction,
  type FlowTemplates,
  type LiAction,
} from "@/lib/flow";
import { mailtoHref, safeWebUrl } from "@/lib/links";
import { cn } from "@/lib/utils";
import { useCopy, usePatchedPeople, useTemplates } from "./flow-bits";
import { ComposeDialog, type Compose } from "./compose-dialog";
import { SendPanel, type SendState } from "./send-panel";
import type { Person } from "./types";

type Channel = "linkedin" | "email";
type View = "today" | "week" | "messaged" | "answer" | "positive" | "booked" | "all";

const LI_STATUS: ChipOption[] = [
  { value: "connect_sent", label: "Request sent", chip: CHIP.blue },
  { value: "accepted", label: "Accepted", chip: CHIP.purple },
  { value: "interview_asked", label: "Asked", chip: CHIP.amber },
  { value: "replied", label: "Replied", chip: CHIP.teal },
  { value: "booked", label: "Booked", chip: CHIP.green },
  { value: "not_interested", label: "Not interested", chip: CHIP.red },
  { value: "skipped", label: "Skipped", chip: CHIP.gray },
];

const EMAIL_STATUS: ChipOption[] = [
  { value: "sent", label: "Sent", chip: CHIP.blue },
  { value: "replied", label: "Replied", chip: CHIP.teal },
  { value: "booked", label: "Booked", chip: CHIP.green },
  { value: "not_interested", label: "Not interested", chip: CHIP.red },
  { value: "skipped", label: "Skipped", chip: CHIP.gray },
];

const PAGE = 40;
const primary = "inline-flex h-10 cursor-pointer items-center rounded-full bg-ink px-4 text-sm font-medium whitespace-nowrap text-canvas hover:bg-ink/85";
const secondary = "inline-flex h-10 cursor-pointer items-center rounded-full bg-deep px-4 text-sm font-medium whitespace-nowrap text-ink hover:brightness-95";
const quiet = "inline-flex h-10 cursor-pointer items-center px-2 text-sm text-ink/55 hover:text-ink";
const COLUMNS = "md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_150px_250px]";

export function ChannelDesk({
  channel,
  people: serverPeople,
  templates: initialTemplates,
  today,
  zone,
  send,
}: {
  channel: Channel;
  people: Person[];
  templates: FlowTemplates;
  today: string;
  zone: string;
  send?: SendState;
}) {
  const li = channel === "linkedin";
  const goal = li ? LI_DAILY_GOAL : EMAIL_DAILY_GOAL;
  const statuses = li ? LI_STATUS : EMAIL_STATUS;
  const { people, patch } = usePatchedPeople(serverPeople);
  const { templates, edit, save } = useTemplates(initialTemplates);
  const { copied, copy } = useCopy();
  const [, start] = useTransition();
  const [view, setView] = useState<View>("today");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [editing, setEditing] = useState<Person | "new" | null>(null);
  const [composing, setComposing] = useState<Compose | null>(null);

  const flowOf = (p: Person) => (li ? p.liFlow : p.emailFlow === "pending" ? null : p.emailFlow) ?? null;
  const sentAt = (p: Person) => (li ? p.liConnectSentAt : p.emailSentAt);
  const inWeek = (p: Person) => {
    const day = isoInZone(sentAt(p), zone);
    return !!day && day >= weekMonday(today);
  };
  const isBooked = (p: Person) => flowOf(p) === "booked";

  const progress = countByDay(people.map(sentAt), today, zone);
  const rate = positiveRate(people, channel);
  const dmsThisWeek = countByDay(people.map((p) => p.liInterviewAskedAt), today, zone).weekCount;
  const tiles: { id: View; label: string; value: string | number; of?: string; color: string }[] = [
    { id: "week", label: "Sent this week", value: progress.weekCount, of: `/ ${goal * 5}`, color: "bg-[#eff1e0]" },
    ...(li ? [{ id: "messaged" as const, label: "Direct messages this week", value: dmsThisWeek, color: "bg-white" }] : []),
    ...(li ? [] : [{ id: "answer" as const, label: "Replies to answer", value: people.filter((p) => p.emailFlow === "replied").length, color: "bg-white" }]),
    { id: "positive", label: "Positive reply rate", value: `${rate.percent}%`, of: `${rate.positive} of ${rate.of}`, color: "bg-[#ebe9fc]" },
    { id: "booked", label: "Calls booked", value: people.filter(isBooked).length, color: "bg-[#fbeae6]" },
  ];

  const rows = useMemo(() => {
    const found = (p: Person) => matchesQuery(p, query);
    if (view === "today") return todayBatch(people, channel, today, zone).filter(found);
    const keep = (p: Person) => {
      if (view === "all") return true;
      if (view === "booked") return (li ? p.liFlow : p.emailFlow) === "booked";
      if (view === "messaged") return wasMessaged(p);
      if (view === "answer") return p.emailFlow === "replied";
      if (view === "positive") return isPositive(p, channel);
      const day = isoInZone(li ? p.liConnectSentAt : p.emailSentAt, zone);
      return !!day && day >= weekMonday(today);
    };
    return people.filter((p) => keep(p) && found(p)).sort((a, b) => compareOutreachRows(a, b, channel));
  }, [people, view, query, channel, li, today, zone]);

  function show(next: View) {
    setView(next);
    setLimit(PAGE);
  }

  /** A blank status clears it and puts the person back in line. */
  function setStatus(person: Person, value: string) {
    const now = new Date();
    if (!value) {
      patch(person.id, li ? { liFlow: null, liConnectSentAt: null } : { emailFlow: null, emailSentAt: null });
      start(() => undoFlow(person.id, channel));
      return;
    }
    if (li) {
      const action = (value === "connect_sent" ? "connect_plain" : value) as LiAction;
      const stamp: Partial<Person> = { liFlow: value as Person["liFlow"] };
      if (value === "connect_sent") stamp.liConnectSentAt = person.liConnectSentAt ?? now;
      if (value === "interview_asked") stamp.liInterviewAskedAt = person.liInterviewAskedAt ?? now;
      if (value === "booked") stamp.liBookedAt = person.liBookedAt ?? now;
      patch(person.id, stamp);
      start(() => setLinkedinFlow(person.id, action));
    } else {
      patch(person.id, { emailFlow: value as Person["emailFlow"], ...(value === "sent" ? { emailSentAt: person.emailSentAt ?? now } : {}) });
      start(() => setEmailFlow(person.id, value as EmailAction));
    }
  }

  function actions(person: Person) {
    const flow = flowOf(person);
    const who = person.name || "new person";
    if (li) {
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
          {href ? <a href={href} target="_blank" rel="noreferrer" className={quiet}>Profile</a> : null}
          {flow === "accepted" ? (
            <button type="button" className={primary} onClick={() => void copy(`${person.id}:message`, message)}>
              {copied === `${person.id}:message` ? "Copied" : "Copy message"}
            </button>
          ) : null}
        </>
      );
    }
    const email = person.email?.trim() ?? "";
    const gmail = mailtoHref(email) ? gmailComposeHref(email, mergeTemplate(templates.emailSubject, person), mergeTemplate(templates.emailBody, person)) : null;
    if (flow) return gmail ? <a href={gmail} target="_blank" rel="noreferrer" className={quiet}>Email again</a> : null;
    return (
      <>
        <button type="button" className={quiet} onClick={() => setStatus(person, "skipped")}>Skip</button>
        {gmail ? (
          <button
            type="button"
            aria-label={`Send email to ${who}`}
            className={primary}
            onClick={() => setComposing({ id: person.id, name: person.name, to: email, subject: mergeTemplate(templates.emailSubject, person), body: mergeTemplate(templates.emailBody, person) })}
          >
            Send email
          </button>
        ) : null}
      </>
    );
  }

  return (
    <div className="mx-auto max-w-[1030px]">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[34px] font-[550] tracking-[-0.055em] sm:text-[38px]">{li ? "LinkedIn" : "Email"}</h1>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => setEditing("new")}>Add person</Button>
          <div><ImportDialog /></div>
        </div>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3.5">
        {tiles.map((tile) => (
          <button
            key={tile.id}
            type="button"
            aria-pressed={view === tile.id}
            onClick={() => show(view === tile.id ? "today" : tile.id)}
            className={cn("flex cursor-pointer flex-col justify-between gap-3 rounded-[22px] p-4 text-left tracking-tight transition hover:brightness-95 aria-pressed:!bg-ink aria-pressed:text-white sm:gap-6 sm:rounded-[25px] sm:p-6", tile.color)}
          >
            <span className="text-sm font-medium sm:text-base">{tile.label}</span>
            <span className="text-[36px] leading-none font-[450] tracking-[-0.065em] sm:text-[54px]">
              {tile.value}
              {tile.of ? <span className="text-xl tracking-tight opacity-45 sm:text-2xl"> {tile.of}</span> : null}
            </span>
          </button>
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
              <div className="h-full rounded-full bg-ink" style={{ width: `${Math.min(100, (day.count / goal) * 100)}%` }} />
            </div>
          </div>
        ))}
      </div>

      <section className="mb-6 rounded-[25px] bg-white p-4 sm:p-6">
        <h2 className="mb-4 text-lg font-semibold tracking-tight">{li ? "LinkedIn messages" : "Email message"}</h2>
        {li ? (
          <div className="grid gap-4 md:grid-cols-[1fr_1.4fr]">
            <Field label="Note" hint={`${templates.liNote.length}/${NOTE_LIMIT}`}>
              <textarea rows={6} value={templates.liNote} onChange={(e) => edit("liNote", e.target.value)} onBlur={() => save()} className={box} />
            </Field>
            <Field label="Message">
              <textarea rows={6} value={templates.liDm} onChange={(e) => edit("liDm", e.target.value)} onBlur={() => save()} className={box} />
            </Field>
          </div>
        ) : (
          <div className="grid gap-4">
            <Field label="Subject">
              <input value={templates.emailSubject} onChange={(e) => edit("emailSubject", e.target.value)} onBlur={() => save()} className={box} />
            </Field>
            <Field label="Message">
              <textarea rows={12} value={templates.emailBody} onChange={(e) => edit("emailBody", e.target.value)} onBlur={() => save()} className={box} />
            </Field>
          </div>
        )}
      </section>

      {send ? <SendPanel state={send} /> : null}

      <div className="mb-4 flex items-center gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-ink/10 bg-white px-4 focus-within:border-ink/50">
          <Search size={17} className="text-ink/55" />
          <input type="search" aria-label="Search people" placeholder="Search name, firm or email" value={query} onChange={(e) => setQuery(e.target.value)} className="h-12 min-w-0 flex-1 text-base outline-none sm:text-sm" />
        </label>
        <button type="button" aria-pressed={view === "all"} onClick={() => show(view === "all" ? "today" : "all")} className="h-12 cursor-pointer rounded-full bg-deep px-5 text-sm font-medium aria-pressed:bg-ink aria-pressed:text-white">
          Everyone
        </button>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-[25px] bg-white p-10 text-center text-sm text-ink/60">
          {view === "today" && isWeekend(today) ? "Weekend. The next 20 show up Monday." : "Nobody here yet."}
        </p>
      ) : (
        <div className="rounded-[25px] bg-white">
          <div className={cn("hidden gap-4 border-b border-ink/10 px-6 py-3 text-xs font-medium text-ink/50 md:grid", COLUMNS)}>
            <span>Name</span>
            <span>{li ? "Firm" : "Firm and email"}</span>
            <span>Status</span>
            <span />
          </div>
          <ul className="divide-y divide-ink/10">
            {rows.slice(0, limit).map((person) => (
              <li key={person.id} className={cn("grid items-center gap-2 px-4 py-4 sm:px-6 md:gap-4", COLUMNS)}>
                <button type="button" onClick={() => setEditing(person)} title="Edit" className="min-w-0 cursor-pointer text-left">
                  <p className="truncate font-semibold tracking-tight hover:underline">{person.name || "No name"}</p>
                  <p className="truncate text-sm text-ink/55">{person.role}</p>
                </button>
                <div className="min-w-0">
                  <p className="truncate text-sm">{person.firm}</p>
                  {li ? null : <p className="truncate text-sm text-ink/55">{person.email}</p>}
                </div>
                <div className="w-[150px]">
                  {flowOf(person) ? (
                    <ChipSelect ariaLabel={`Status for ${person.name}`} value={flowOf(person)} options={statuses} allowBlank onChange={(value) => setStatus(person, value)} />
                  ) : (
                    <ChipPill label="Not sent" chip={CHIP.gray} />
                  )}
                </div>
                <div className="flex items-center gap-1.5 md:justify-end">{actions(person)}</div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {rows.length > limit ? (
        <Button type="button" variant="outline" className="mt-3" onClick={() => setLimit((n) => n + PAGE)}>More</Button>
      ) : null}

      <ComposeDialog draft={composing} onClose={() => setComposing(null)} />

      <PersonDialog
        channel={channel}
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
  channel,
  person,
  onClose,
  onSave,
}: {
  channel: Channel;
  person: Person | "new" | null;
  onClose: () => void;
  onSave: (values: Record<string, string>) => void;
}) {
  const existing = person && person !== "new" ? person : null;
  const contact = channel === "linkedin" ? "linkedinUrl" : "email";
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
            onSave({ name: String(data.get("name")), firm: String(data.get("firm")), [contact]: String(data.get(contact)) });
          }}
        >
          <Field label="Name"><Input name="name" required defaultValue={existing?.name ?? ""} /></Field>
          <Field label="Firm"><Input name="firm" defaultValue={existing?.firm ?? ""} /></Field>
          <Field label={channel === "linkedin" ? "LinkedIn URL" : "Email"}>
            <Input name={contact} defaultValue={existing?.[contact] ?? ""} />
          </Field>
          <Button type="submit">Save</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

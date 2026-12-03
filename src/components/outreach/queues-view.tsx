"use client";

import { useMemo, useState } from "react";
import { Grid, type Column } from "@/components/grid/grid";
import { formatDay } from "@/lib/dates";
import { mailtoHref, safeWebUrl } from "@/lib/links";
import { hasReplied } from "@/lib/outcomes";
import { isRejected, isUnsure } from "@/lib/verify-flags";
import { NameCell } from "./cells";
import type { Ops, Person } from "./types";

/** How many connection requests to send in a day. */
export const DAILY_REQUESTS = 25;
const SHOWN = 25;

export function isEmailQueue(p: Person) {
  return p.listTag === "Email list" && !p.step && !hasReplied(p.outcome) && !!mailtoHref(p.email);
}

export function isLinkedinQueue(p: Person) {
  return p.listTag === "LinkedIn list" && !isRejected(p) && p.linkedinStatus === "not_connected" && !p.step && !hasReplied(p.outcome) && !!safeWebUrl(p.linkedinUrl);
}

export function isWaitingForAccept(p: Person) {
  return p.listTag === "LinkedIn list" && p.linkedinStatus === "invite_sent" && !p.step && !hasReplied(p.outcome);
}

/** Connected, with no Loom sent yet: the Loom goes out now. */
export function needsLoomNow(p: Person) {
  return p.linkedinStatus === "connected" && !p.step && !hasReplied(p.outcome);
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  if (!text) return null;
  return (
    <button
      type="button"
      aria-label={`Copy ${label}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        } catch {
          // Clipboard blocked: the text is still selectable in the cell.
        }
      }}
      className="h-6 shrink-0 rounded-md border border-ink/15 bg-card px-2 text-xs font-medium text-ink hover:bg-deep"
    >
      {done ? "Copied" : "Copy"}
    </button>
  );
}

export function ActionButton({ label, onClick, ariaLabel }: { label: string; onClick: () => void; ariaLabel: string }) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onClick={onClick}
      className="mx-1 h-6 rounded-md bg-ink px-3 text-xs font-medium whitespace-nowrap text-canvas hover:bg-ink/85"
    >
      {label}
    </button>
  );
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? "";
}

function sameDay(a: Date | string | null | undefined, today: string, zone: string) {
  if (!a) return false;
  const d = a instanceof Date ? a : new Date(a);
  if (Number.isNaN(d.getTime())) return false;
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d) === today;
}

function daysSince(value: Date | string | null | undefined) {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "1 day ago" : `${days} days ago`;
}

function textCol(id: string, label: string, get: (p: Person) => string, className: string): Column<Person> {
  return { id, label, kind: "text", className, value: get, cell: (p) => <span className="block truncate px-2">{get(p)}</span> };
}

function Summary({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-ink/70">{children}</p>;
}

export function EmailQueueView({ people, ops }: { people: Person[]; ops: Ops }) {
  const [all, setAll] = useState(false);
  const queue = useMemo(() => people.filter(isEmailQueue), [people]);
  const listed = useMemo(() => people.filter((p) => p.listTag === "Email list"), [people]);
  const sent = listed.filter((p) => p.step).length;
  const rows = all ? queue : queue.slice(0, SHOWN);

  const columns = useMemo<Column<Person>[]>(
    () => [
      { id: "name", label: "Name", kind: "text", sticky: true, className: "min-w-44 w-48", value: (p) => p.name, cell: (p) => <NameCell person={p} ops={ops} /> },
      textCol("firm", "Firm", (p) => p.firm ?? "", "min-w-48"),
      textCol("role", "Role", (p) => p.role ?? "", "min-w-36"),
      {
        id: "email",
        label: "Email",
        kind: "text",
        className: "min-w-72",
        value: (p) => p.email ?? "",
        cell: (p) => (
          <span className="flex items-center gap-2 px-2">
            <a href={mailtoHref(p.email) ?? undefined} className="truncate select-all">
              {p.email}
            </a>
            <CopyButton text={p.email ?? ""} label="email" />
          </span>
        ),
      },
      {
        id: "greeting",
        label: "First name",
        kind: "text",
        className: "min-w-32",
        value: (p) => firstName(p.name),
        cell: (p) => (
          <span className="flex items-center gap-2 px-2">
            <span className="truncate">{firstName(p.name)}</span>
            <CopyButton text={firstName(p.name)} label="first name" />
          </span>
        ),
      },
      {
        id: "website",
        label: "Website",
        kind: "text",
        className: "min-w-44",
        value: (p) => p.website ?? "",
        cell: (p) => {
          const href = safeWebUrl(p.website);
          return href ? (
            <a href={href} target="_blank" rel="noreferrer" className="block truncate px-2 underline-offset-2 hover:underline">
              {p.website}
            </a>
          ) : (
            <span className="block px-2" />
          );
        },
      },
      {
        id: "done",
        label: "Loom sent",
        kind: "enum",
        className: "min-w-28",
        value: () => "",
        cell: (p) => <ActionButton label="Mark Loom sent" ariaLabel={`Mark Loom sent to ${p.name}`} onClick={() => ops.setStep(p.id, "loom_sent")} />,
      },
    ],
    [ops],
  );

  return (
    <div className="grid gap-3">
      <Summary>
        {queue.length} left in the Email list queue. {sent} Looms sent from this list. Send each Loom by hand from your own mailbox, then press Mark Loom sent. Follow-ups then show up in Today.
      </Summary>
      <Grid rows={rows} columns={columns} rowKey={(p) => p.id} empty="Nobody left in the Email list queue." maxHeight="max-h-[70dvh]" />
      {queue.length > SHOWN ? (
        <button type="button" onClick={() => setAll((v) => !v)} className="justify-self-start text-sm underline underline-offset-2">
          {all ? `Show the first ${SHOWN}` : `Show all ${queue.length}`}
        </button>
      ) : null}
    </div>
  );
}

export function LinkedinQueueView({ people, ops, today, zone }: { people: Person[]; ops: Ops; today: string; zone: string }) {
  const queue = useMemo(() => people.filter(isLinkedinQueue).slice(0, SHOWN), [people]);
  const total = useMemo(() => people.filter(isLinkedinQueue).length, [people]);
  const waiting = useMemo(
    () =>
      people
        .filter(isWaitingForAccept)
        .sort((a, b) => new Date(a.inviteSentAt ?? 0).getTime() - new Date(b.inviteSentAt ?? 0).getTime()),
    [people],
  );
  const requestedToday = people.filter((p) => p.listTag === "LinkedIn list" && sameDay(p.inviteSentAt, today, zone)).length;
  const accepted = people.filter((p) => p.listTag === "LinkedIn list" && p.acceptedAt).length;

  const sendColumns = useMemo<Column<Person>[]>(
    () => [
      { id: "name", label: "Name", kind: "text", sticky: true, className: "min-w-44 w-48", value: (p) => p.name, cell: (p) => <NameCell person={p} ops={ops} /> },
      textCol("firm", "Firm", (p) => p.firm ?? "", "min-w-48"),
      textCol("role", "Role", (p) => p.role ?? "", "min-w-36"),
      {
        id: "check",
        label: "Check",
        kind: "text",
        className: "min-w-24",
        value: (p) => (isUnsure(p) ? "Unsure" : ""),
        cell: (p) => (isUnsure(p) ? <span title={p.notes ?? ""} className="block px-2 text-xs font-medium text-amber-700">Unsure</span> : <span className="block px-2" />),
      },
      {
        id: "linkedin",
        label: "LinkedIn",
        kind: "text",
        className: "min-w-40",
        value: (p) => p.linkedinUrl ?? "",
        cell: (p) => (
          <a href={safeWebUrl(p.linkedinUrl) ?? undefined} target="_blank" rel="noreferrer" className="block px-2 font-medium underline underline-offset-2">
            Open profile
          </a>
        ),
      },
      {
        id: "requested",
        label: "Requested",
        kind: "enum",
        className: "min-w-28",
        value: () => "",
        cell: (p) => <ActionButton label="Requested" ariaLabel={`Mark connection request sent to ${p.name}`} onClick={() => ops.setLinkedin(p.id, "invite_sent")} />,
      },
    ],
    [ops],
  );

  const waitingColumns = useMemo<Column<Person>[]>(
    () => [
      { id: "name", label: "Name", kind: "text", sticky: true, className: "min-w-44 w-48", value: (p) => p.name, cell: (p) => <NameCell person={p} ops={ops} /> },
      textCol("firm", "Firm", (p) => p.firm ?? "", "min-w-48"),
      textCol("sent", "Request sent", (p) => (p.inviteSentAt ? `${formatDay(new Date(p.inviteSentAt).toISOString().slice(0, 10))}, ${daysSince(p.inviteSentAt)}` : ""), "min-w-44"),
      {
        id: "linkedin",
        label: "LinkedIn",
        kind: "text",
        className: "min-w-36",
        value: (p) => p.linkedinUrl ?? "",
        cell: (p) => (
          <a href={safeWebUrl(p.linkedinUrl) ?? undefined} target="_blank" rel="noreferrer" className="block px-2 font-medium underline underline-offset-2">
            Open profile
          </a>
        ),
      },
      {
        id: "accepted",
        label: "Accepted",
        kind: "enum",
        className: "min-w-28",
        value: () => "",
        cell: (p) => <ActionButton label="Accepted" ariaLabel={`Mark ${p.name} accepted`} onClick={() => ops.setLinkedin(p.id, "connected")} />,
      },
    ],
    [ops],
  );

  return (
    <div className="grid gap-8">
      <div className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Send connection requests</h2>
        <Summary>
          {requestedToday} of {DAILY_REQUESTS} requested today. {total} left in the LinkedIn list queue. Open each profile, send the request, then press Requested.
        </Summary>
        <Grid rows={queue} columns={sendColumns} rowKey={(p) => p.id} empty="Nobody left in the LinkedIn list queue." maxHeight="max-h-[55dvh]" />
      </div>
      <div className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Waiting to accept</h2>
        <Summary>
          {waiting.length} waiting. {accepted} accepted so far. When someone accepts, press Accepted and they move to the top of Today to get their Loom.
        </Summary>
        <Grid rows={waiting} columns={waitingColumns} rowKey={(p) => p.id} empty="Nobody is waiting on a request." maxHeight="max-h-[50dvh]" />
      </div>
    </div>
  );
}

/** Today, top section: people who accepted and are waiting for their Loom. */
export function SendLoomNowSection({ people, ops }: { people: Person[]; ops: Ops }) {
  const rows = useMemo(
    () =>
      people
        .filter(needsLoomNow)
        .sort((a, b) => new Date(a.acceptedAt ?? 0).getTime() - new Date(b.acceptedAt ?? 0).getTime()),
    [people],
  );
  const columns = useMemo<Column<Person>[]>(
    () => [
      { id: "name", label: "Name", kind: "text", sticky: true, className: "min-w-44 w-48", value: (p) => p.name, cell: (p) => <NameCell person={p} ops={ops} /> },
      textCol("firm", "Firm", (p) => p.firm ?? "", "min-w-48"),
      textCol("accepted", "Accepted", (p) => (p.acceptedAt ? daysSince(p.acceptedAt) : ""), "min-w-32"),
      {
        id: "linkedin",
        label: "LinkedIn",
        kind: "text",
        className: "min-w-40",
        value: (p) => p.linkedinUrl ?? "",
        cell: (p) => (
          <a href={safeWebUrl(p.linkedinUrl) ?? undefined} target="_blank" rel="noreferrer" className="block px-2 font-medium underline underline-offset-2">
            Message on LinkedIn
          </a>
        ),
      },
      {
        id: "done",
        label: "Loom sent",
        kind: "enum",
        className: "min-w-28",
        value: () => "",
        cell: (p) => <ActionButton label="Mark Loom sent" ariaLabel={`Mark Loom sent to ${p.name}`} onClick={() => ops.setStep(p.id, "loom_sent")} />,
      },
    ],
    [ops],
  );
  if (rows.length === 0) return null;
  return (
    <div className="grid gap-2">
      <h2 className="text-lg font-semibold tracking-tight">Connected: send Loom now ({rows.length})</h2>
      <Grid rows={rows} columns={columns} rowKey={(p) => p.id} empty="" maxHeight="max-h-[40dvh]" />
    </div>
  );
}

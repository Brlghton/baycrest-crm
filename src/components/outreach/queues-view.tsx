"use client";

import { useMemo, useState } from "react";
import { sendLoomDraft } from "@/app/outreach/actions";
import { TextCell } from "@/components/grid/text-cell";
import { Grid, type Column } from "@/components/grid/grid";
import { mailtoHref, safeWebUrl } from "@/lib/links";
import { isEmailQueue, isLinkedinQueue, isOriginalProspect, metaAdsHref, metaAdsLabel, needsLoomNow } from "@/lib/queues";
import { isUnsure } from "@/lib/verify-flags";
import { NameCell } from "./cells";
import type { Ops, Person } from "./types";

/** How many connection requests to send in a day. */
export const DAILY_REQUESTS = 25;
const SHOWN = 25;

export { isEmailQueue, isLinkedinQueue, needsLoomNow };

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

function textCol(id: string, label: string, get: (p: Person) => string, className: string): Column<Person> {
  return { id, label, kind: "text", className, value: get, cell: (p) => <span className="block truncate px-2">{get(p)}</span> };
}

export function EmailQueueView({ people, ops, gmail, gmailNotice }: { people: Person[]; ops: Ops; gmail: string; gmailNotice: string }) {
  const [all, setAll] = useState(false);
  const [confirming, setConfirming] = useState<Person | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(gmailNotice);
  const queue = useMemo(() => {
    const rows = people.filter(isEmailQueue);
    return rows.sort((a, b) => Number(isOriginalProspect(b)) - Number(isOriginalProspect(a)) || a.name.localeCompare(b.name));
  }, [people]);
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
        id: "metaAds",
        label: "Meta ads",
        kind: "text",
        className: "min-w-28",
        value: (p) => metaAdsHref(p) ?? metaAdsLabel(p),
        cell: (p) => {
          const href = metaAdsHref(p);
          const label = metaAdsLabel(p);
          return href ? (
            <a href={href} target="_blank" rel="noreferrer" className="block px-2 font-medium underline underline-offset-2">
              View ads
            </a>
          ) : (
            <span className="block px-2">{label}</span>
          );
        },
      },
      {
        id: "linkedinInvite",
        label: "LinkedIn invite",
        kind: "enum",
        className: "min-w-32",
        options: ["Yes", "No"],
        value: (p) => (p.linkedinInvite ? "Yes" : "No"),
        cell: (p) => (
          <label className="flex h-8 items-center px-2">
            <input
              type="checkbox"
              className="size-4"
              checked={p.linkedinInvite}
              aria-label={`Connected with ${p.name} on LinkedIn`}
              onChange={(event) => ops.setLinkedinInvite(p.id, event.target.checked)}
            />
          </label>
        ),
      },
      {
        id: "loomUrl",
        label: "Loom video",
        kind: "text",
        className: "min-w-64",
        value: (p) => p.loomUrl ?? "",
        cell: (p) => <TextCell ariaLabel={`Loom link for ${p.name}`} value={p.loomUrl ?? ""} link onSave={(value) => ops.editField(p.id, "loomUrl", value)} />,
      },
      {
        id: "callTime",
        label: "Call time",
        kind: "text",
        className: "min-w-44",
        value: (p) => p.callTime ?? "",
        cell: (p) => <TextCell ariaLabel={`Call time for ${p.name}`} value={p.callTime ?? ""} onSave={(value) => ops.editField(p.id, "callTime", value)} />,
      },
      {
        id: "done",
        label: "Loom",
        kind: "enum",
        className: "min-w-36",
        value: (p) => (p.loomDraftAt ? "Draft created" : ""),
        cell: (p) =>
          p.loomDraftAt ? (
            <span className="block px-2 text-sm font-medium">Draft created</span>
          ) : safeWebUrl(p.loomUrl) ? (
            <ActionButton label="Send a Loom" ariaLabel={`Send a Loom to ${p.name}`} onClick={() => { setError(""); setConfirming(p); }} />
          ) : (
            <button type="button" disabled title="Paste the Loom link first" className="mx-1 h-6 rounded-md bg-ink/20 px-3 text-xs font-medium whitespace-nowrap text-ink/50">
              Send a Loom
            </button>
          ),
      },
    ],
    [ops],
  );

  return (
    <div className="grid gap-3">
      {gmail !== "connected" || notice ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {gmail !== "connected" ? (
            gmail === "no_client" ? (
              <span className="font-medium text-amber-700">Gmail drafts are not set up yet: the Google OAuth client is missing.</span>
            ) : (
              <a href="/api/gmail/connect" className="h-8 rounded-md bg-ink px-3 text-sm leading-8 font-medium text-canvas">
                Connect Gmail
              </a>
            )
          ) : null}
          {notice ? <span className="font-medium">{notice}</span> : null}
        </div>
      ) : null}
      {confirming ? (
        <div role="dialog" aria-modal="true" aria-label="Confirm Send a Loom" className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div className="grid w-full max-w-sm gap-4 rounded-2xl bg-card p-5 shadow-xl">
            {!(confirming.callTime ?? "").trim() ? (
              <>
                <p className="text-base font-semibold">Add a call time for {confirming.name || "this person"} first, for example Tuesday at 3 pm.</p>
                <div className="flex justify-end">
                  <button type="button" onClick={() => setConfirming(null)} className="h-10 rounded-lg bg-ink px-4 text-sm font-medium text-canvas">
                    OK
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-base font-semibold">Save a Loom email draft for {confirming.name || "this person"}?</p>
                <p className="text-sm text-ink/70">It goes to your Gmail Drafts. Nothing is sent. They move to Follow-up.</p>
                {error ? <p className="text-sm font-medium text-[#a50e0e]">{error}</p> : null}
                <div className="flex justify-end gap-2">
                  <button type="button" disabled={busy} onClick={() => setConfirming(null)} className="h-10 rounded-lg border border-ink/15 px-4 text-sm font-medium">
                    Cancel
                  </button>
                  <button
                    type="button"
                    autoFocus
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setError("");
                      try {
                        const result = await sendLoomDraft(confirming.id);
                        if (result.ok) {
                          setNotice(`Draft created for ${confirming.name || "this person"}. Check Gmail Drafts.`);
                          setConfirming(null);
                        } else {
                          setError(result.error);
                        }
                      } catch {
                        setError("Something went wrong. Nothing was changed.");
                      }
                      setBusy(false);
                    }}
                    className="h-10 rounded-lg bg-ink px-4 text-sm font-medium text-canvas disabled:opacity-60"
                  >
                    {busy ? "Saving" : "Yes"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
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

  return (
    <div className="grid gap-3">
      <div className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Send connection requests</h2>
        <Grid rows={queue} columns={sendColumns} rowKey={(p) => p.id} empty="Nobody left in the LinkedIn list queue." maxHeight="max-h-[55dvh]" />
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

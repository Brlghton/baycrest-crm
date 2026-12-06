"use client";

import { useMemo, useState } from "react";
import { sendInterviewDraft, sendLoomDraft, setEmailBatchSizes } from "@/app/outreach/actions";
import { TextCell } from "@/components/grid/text-cell";
import { Grid, type Column } from "@/components/grid/grid";
import { mailtoHref, safeWebUrl } from "@/lib/links";
import { buildLinkedinText, firstNameOf, isOutreachType } from "@/lib/outreach-templates";
import { isEmailQueue, isLinkedinQueue, metaAdsHref, metaAdsLabel, needsLoomNow, sortEmailQueue } from "@/lib/queues";
import { NameCell, TypeTag, typeText } from "./cells";
import type { Ops, Person } from "./types";

export { isEmailQueue, isLinkedinQueue, needsLoomNow };

function CopyButton({ text, label, caption = "Copy" }: { text: string; label: string; caption?: string }) {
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
      {done ? "Copied" : caption}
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

const firstName = firstNameOf;

function typeCol(): Column<Person> {
  return { id: "type", label: "Type", kind: "enum", className: "min-w-28", options: ["Interview", "Pitch"], value: (p) => typeText(p.outreachType), cell: (p) => <TypeTag type={p.outreachType} /> };
}

function linkedinCopy(p: Person, kind: "note" | "message") {
  if (!isOutreachType(p.outreachType)) return "";
  return buildLinkedinText(p.outreachType, kind, { firstName: firstNameOf(p.name), firm: p.firm ?? "", loomUrl: p.loomUrl });
}

function copyCol(kind: "note" | "message"): Column<Person> {
  return {
    id: "copy",
    label: "Message",
    kind: "text",
    className: "min-w-32",
    value: (p) => linkedinCopy(p, kind),
    cell: (p) => (
      <span className="flex h-8 items-center px-1.5">
        <CopyButton text={linkedinCopy(p, kind)} label={`message for ${p.name}`} caption="Copy message" />
      </span>
    ),
  };
}

const disabledButton = "mx-1 h-6 rounded-md bg-ink/20 px-3 text-xs font-medium whitespace-nowrap text-ink/50";

function BatchSize({ label, value, onSave }: { label: string; value: number; onSave: (n: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setDraft(String(value));
  }
  return (
    <label className="flex items-center gap-2 text-sm">
      {label}
      <input
        type="number"
        min={0}
        max={500}
        inputMode="numeric"
        value={draft}
        aria-label={label}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          const n = Math.round(Number(draft));
          if (Number.isFinite(n) && n >= 0 && n !== value) onSave(Math.min(n, 500));
          else setDraft(String(value));
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") (event.target as HTMLInputElement).blur();
        }}
        className="h-8 w-16 rounded-md border border-ink/15 bg-card px-2 text-sm"
      />
    </label>
  );
}

function textCol(id: string, label: string, get: (p: Person) => string, className: string): Column<Person> {
  return { id, label, kind: "text", className, value: get, cell: (p) => <span className="block truncate px-2">{get(p)}</span> };
}

export function EmailQueueView({
  people,
  ops,
  gmail,
  gmailNotice,
  batch,
}: {
  people: Person[];
  ops: Ops;
  gmail: string;
  gmailNotice: string;
  batch: { pitch: number; interview: number };
}) {
  const [confirming, setConfirming] = useState<Person | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(gmailNotice);
  const [sizes, setSizes] = useState(batch);
  const [seenBatch, setSeenBatch] = useState(batch);
  if (seenBatch !== batch) {
    setSeenBatch(batch);
    setSizes(batch);
  }
  // Today's batch: tagged people still waiting, in the ads first order.
  const rows = useMemo(() => sortEmailQueue(people.filter((p) => isEmailQueue(p) && isOutreachType(p.outreachType))), [people]);

  const saveSizes = (next: { pitch: number; interview: number }) => {
    setSizes(next);
    void setEmailBatchSizes(next.pitch, next.interview).catch(() => setSizes(batch));
  };

  const columns = useMemo<Column<Person>[]>(
    () => [
      { id: "name", label: "Name", kind: "text", sticky: true, className: "min-w-44 w-48", value: (p) => p.name, cell: (p) => <NameCell person={p} ops={ops} /> },
      typeCol(),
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
        cell: (p) =>
          p.outreachType === "pitch" ? (
            <TextCell ariaLabel={`Loom link for ${p.name}`} value={p.loomUrl ?? ""} link onSave={(value) => ops.editField(p.id, "loomUrl", value)} />
          ) : (
            <span className="block px-2" />
          ),
      },
      {
        id: "callTime",
        label: "Call time",
        kind: "text",
        className: "min-w-44",
        value: (p) => p.callTime ?? "",
        cell: (p) =>
          p.outreachType === "pitch" ? (
            <TextCell ariaLabel={`Call time for ${p.name}`} value={p.callTime ?? ""} onSave={(value) => ops.editField(p.id, "callTime", value)} />
          ) : (
            <span className="block px-2" />
          ),
      },
      {
        id: "done",
        label: "Send",
        kind: "enum",
        className: "min-w-40",
        value: (p) => (p.loomDraftAt ? "Draft created" : ""),
        cell: (p) => {
          if (p.loomDraftAt) return <span className="block px-2 text-sm font-medium">Draft created</span>;
          const open = () => {
            setError("");
            setConfirming(p);
          };
          if (p.outreachType === "interview") return <ActionButton label="Send interview ask" ariaLabel={`Send interview ask to ${p.name}`} onClick={open} />;
          return safeWebUrl(p.loomUrl) ? (
            <ActionButton label="Send a Loom" ariaLabel={`Send a Loom to ${p.name}`} onClick={open} />
          ) : (
            <button type="button" disabled title="Paste the Loom link first" className={disabledButton}>
              Send a Loom
            </button>
          );
        },
      },
    ],
    [ops],
  );

  const needsCallTime = confirming?.outreachType === "pitch" && !(confirming.callTime ?? "").trim();

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <BatchSize label="Pitch per day" value={sizes.pitch} onSave={(n) => saveSizes({ ...sizes, pitch: n })} />
        <BatchSize label="Interview per day" value={sizes.interview} onSave={(n) => saveSizes({ ...sizes, interview: n })} />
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
      {confirming ? (
        <div role="dialog" aria-modal="true" aria-label="Confirm draft" className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div className="grid w-full max-w-sm gap-4 rounded-2xl bg-card p-5 shadow-xl">
            {needsCallTime ? (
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
                <p className="text-base font-semibold">
                  Save {confirming.outreachType === "interview" ? "an interview ask" : "a Loom email"} draft for {confirming.name || "this person"}?
                </p>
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
                        const result = confirming.outreachType === "interview" ? await sendInterviewDraft(confirming.id) : await sendLoomDraft(confirming.id);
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
      <Grid rows={rows} columns={columns} rowKey={(p) => p.id} empty="Nobody in today's batch." maxHeight="max-h-[70dvh]" />
    </div>
  );
}

export function LinkedinQueueView({ people, ops }: { people: Person[]; ops: Ops; today?: string; zone?: string }) {
  const queue = useMemo(() => sortEmailQueue(people.filter((p) => isLinkedinQueue(p) && isOutreachType(p.outreachType))), [people]);

  const sendColumns = useMemo<Column<Person>[]>(
    () => [
      { id: "name", label: "Name", kind: "text", sticky: true, className: "min-w-44 w-48", value: (p) => p.name, cell: (p) => <NameCell person={p} ops={ops} /> },
      typeCol(),
      textCol("firm", "Firm", (p) => p.firm ?? "", "min-w-48"),
      textCol("role", "Role", (p) => p.role ?? "", "min-w-36"),
      {
        id: "linkedin",
        label: "LinkedIn",
        kind: "text",
        className: "min-w-32",
        value: (p) => p.linkedinUrl ?? "",
        cell: (p) => (
          <a href={safeWebUrl(p.linkedinUrl) ?? undefined} target="_blank" rel="noreferrer" className="block px-2 font-medium underline underline-offset-2">
            Open profile
          </a>
        ),
      },
      copyCol("note"),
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

  return <Grid rows={queue} columns={sendColumns} rowKey={(p) => p.id} empty="Nobody in today's batch." maxHeight="max-h-[70dvh]" />;
}

/** Follow-up, top section: LinkedIn people who accepted and are waiting for their first message. */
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
      typeCol(),
      textCol("firm", "Firm", (p) => p.firm ?? "", "min-w-48"),
      {
        id: "linkedin",
        label: "LinkedIn",
        kind: "text",
        className: "min-w-32",
        value: (p) => p.linkedinUrl ?? "",
        cell: (p) => (
          <a href={safeWebUrl(p.linkedinUrl) ?? undefined} target="_blank" rel="noreferrer" className="block px-2 font-medium underline underline-offset-2">
            Open profile
          </a>
        ),
      },
      copyCol("message"),
      {
        id: "done",
        label: "Sent",
        kind: "enum",
        className: "min-w-28",
        value: () => "",
        cell: (p) =>
          p.outreachType === "interview" ? (
            <ActionButton label="Mark sent" ariaLabel={`Mark interview ask sent to ${p.name}`} onClick={() => ops.setStep(p.id, "loom_sent")} />
          ) : (
            <ActionButton label="Mark Loom sent" ariaLabel={`Mark Loom sent to ${p.name}`} onClick={() => ops.setStep(p.id, "loom_sent")} />
          ),
      },
    ],
    [ops],
  );
  if (rows.length === 0) return null;
  return (
    <div className="grid gap-2">
      <h2 className="text-lg font-semibold tracking-tight">Connected ({rows.length})</h2>
      <Grid rows={rows} columns={columns} rowKey={(p) => p.id} empty="" maxHeight="max-h-[40dvh]" />
    </div>
  );
}

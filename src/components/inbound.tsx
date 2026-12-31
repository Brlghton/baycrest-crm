"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, Search, Trash2 } from "lucide-react";
import { removeInquiry, saveInquiryNotes } from "@/app/inquiries/actions";
import { InboundReport } from "./inbound-report";
import { appointment, InboundActivity, useLocalTime } from "./inbound-activity";
import { nextCall, queue, reached, report, type Period, type Activity } from "@/lib/inbound-metrics";
import { logCall } from "@/app/inquiries/log";
import { results, type Result } from "@/lib/triage";
import { INQUIRY_STATUS_LABEL, type InquiryStatus } from "@/lib/inquiries";
import { mailtoHref, telHref, safeWebUrl } from "@/lib/links";

type Lead = Activity & {
  id: string;
  name: string | null;
  firm: string | null;
  phone: string | null;
  email: string | null;
  source: string | null;
  caseDetails: string | null;
  notes: string;
  status: InquiryStatus;
  when: string;
  booking: string;
  answers: { label: string; value: string }[];
};

function LeadRow({ lead, now, zone }: { lead: Lead; now: number; zone: string }) {
  const next = nextCall(lead, now);
  const pending = lead.calls.find(
    (c) => c.result === "booked" && (!c.attendance || c.attendance === "scheduled"),
  );
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, choose] = useState<Result | "">("");
  const dialog = useRef<HTMLDialogElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  async function confirmDelete() {
    if (busy || deleting) return;
    setDeleting(true);
    setDeleteError("");
    try {
      const outcome = await removeInquiry(lead.id);
      if (outcome.ok) dialog.current?.close();
      else if (outcome.reason === "contract")
        setDeleteError("This lead has a linked contract or draft. It can’t be deleted.");
      else setDeleteError("This lead is unavailable. Refresh Inbound and try again.");
    } catch {
      setDeleteError("Couldn’t confirm deletion. Refresh Inbound before trying again.");
    } finally {
      setDeleting(false);
    }
  }
  const latest = lead.calls[0];
  const tel = telHref(lead.phone);
  const skyline = lead.source === "Skyline";
  const field = (key: string) => lead.answers.find((a) => a.label === "Skyline · " + key)?.value;
  const office = skyline ? field("Firm Phone") : undefined;
  const officeHref = telHref(office);
  const wants = skyline ? field("Wants") : undefined;
  const email = mailtoHref(lead.email);
  async function save(change: () => Promise<{ ok: boolean }>) {
    setBusy(true);
    setMessage("Saving…");
    try {
      if (!(await change()).ok) throw new Error();
      setMessage("Saved");
    } catch {
      setMessage("Couldn’t save. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <li className="px-4 py-1 sm:px-5">
      <details id={"lead-" + lead.id} className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold tracking-tight">
              {lead.name || lead.firm || lead.email || lead.phone || "Unnamed lead"}
            </p>
            <p className="truncate text-sm text-ink/60">
              {[lead.name && lead.firm, skyline ? "Email" : lead.source, lead.when]
                .filter(Boolean)
                .join(", ")}
            </p>
            {next && (
              <p className="ib-good">
                {next === lead.discovery ? "Discovery" : "Closing"} {appointment(next, zone)}
              </p>
            )}
            {!next && pending && <p className="ib-bad">Record closing call outcome</p>}
            {lead.signed && <p className="ib-good">Contract signed</p>}
            {skyline && <p className="mt-1 truncate text-sm">{wants || lead.caseDetails}</p>}
          </div>
          <span className="hidden max-w-[35%] truncate text-sm text-ink/70 md:inline">
            {lead.email || lead.phone}
          </span>
          <span data-status={lead.status} className="rounded-md bg-deep px-2.5 py-1 text-xs font-medium">
            {latest && lead.status !== "booked"
              ? results[latest.result][0]
              : INQUIRY_STATUS_LABEL[lead.status]}
          </span>
          <ChevronDown size={16} className="group-open:rotate-180" />
        </summary>
        <div className="grid gap-4 pb-5 text-sm [overflow-wrap:anywhere] sm:grid-cols-2 sm:gap-8">
          <div className="grid min-w-0 content-start gap-3">
            {lead.email &&
              (email ? (
                <a className="underline" href={email}>
                  {lead.email}
                </a>
              ) : (
                lead.email
              ))}
            {lead.phone && lead.phone !== office && (
              <p>
                {skyline && (field("Phone Source") || "Phone") + " "}
                {tel ? (
                  <a className="underline" href={tel}>
                    {lead.phone}
                  </a>
                ) : (
                  lead.phone
                )}
              </p>
            )}
            {office && (
              <p>
                Firm line{field("Firm Phone Source") && " (" + field("Firm Phone Source") + ")"}{" "}
                {officeHref ? (
                  <a className="underline" href={officeHref}>
                    {office}
                  </a>
                ) : (
                  office
                )}
              </p>
            )}
            {lead.booking && <p>Intro call {lead.booking}</p>}
            {lead.caseDetails && (
              <div className="rounded-lg bg-canvas p-4">
                {lead.source === "Skyline" && (
                  <p className="mb-2 font-medium text-[#087653]">Positive reply</p>
                )}
                <p className="whitespace-pre-wrap">{lead.caseDetails}</p>
              </div>
            )}
            {lead.answers
              .filter(
                (a) =>
                  !skyline ||
                  !(
                    a.label === "Skyline · Firm Phone" ||
                    (office && a.label === "Skyline · Firm Phone Source") ||
                    (lead.phone && a.label === "Skyline · Phone Source")
                  ),
              )
              .map(({ label, value }, index) => (
                <div key={index}>
                  <p className="text-ink/60">{label.replace(/^Skyline · /, "")}</p>
                  {label === "Skyline · Website" && safeWebUrl(value) ? (
                    <a className="underline" href={safeWebUrl(value)!} target="_blank" rel="noreferrer">
                      {value}
                    </a>
                  ) : /^https?:\/\/[^\s]+$/i.test(value) ? (
                    <a className="underline" href={value} target="_blank" rel="noreferrer">
                      {value}
                    </a>
                  ) : (
                    <span className="whitespace-pre-wrap">{value}</span>
                  )}
                </div>
              ))}
            {lead.status === "booked" && (
              <Link
                href={"/contracts/" + lead.id}
                prefetch={false}
                className="w-fit rounded-full bg-ink px-4 py-3 text-white"
              >
                Open contract
              </Link>
            )}
          </div>
          <div className="grid min-w-0 content-start gap-3">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!result || busy) return;
                const fields = new FormData(event.currentTarget);
                const triage = fields.get("triage") === "yes";
                const closing = result === "booked" ? Date.parse(String(fields.get("closing"))) : null;
                const attempt = crypto.randomUUID();
                void save(async () => {
                  const response = await logCall(lead.id, result, attempt, triage, closing);
                  if (response.ok) choose("");
                  return response;
                });
              }}
            >
              <label>
                Triage call
                <select
                  required
                  disabled={busy}
                  value={result}
                  onChange={(e) => choose(e.target.value as Result | "")}
                  className="mt-1 block w-full rounded-xl border bg-canvas p-3 text-base"
                >
                  <option value="">Choose a result</option>
                  {(Object.keys(results) as Result[]).map((key) => (
                    <option key={key} value={key}>
                      {results[key][0]}
                    </option>
                  ))}
                </select>
              </label>
              {result && reached(result) && (
                <label className="ib-field" key={result}>
                  Did you complete triage?
                  <select name="triage" required defaultValue="">
                    <option value="">Choose one</option>
                    <option value="yes">Yes, finished qualification</option>
                    <option value="no">No, only made contact</option>
                  </select>
                </label>
              )}
              {result === "booked" && (
                <label className="ib-field">
                  Closing call ({zone})
                  <input name="closing" type="datetime-local" required />
                </label>
              )}
              <button
                disabled={busy || !result}
                className="mt-3 cursor-pointer rounded-full bg-ink px-4 py-3 text-white disabled:opacity-40"
              >
                Log call
              </button>
              {result === "booked" && (
                <p className="mt-2">
                  Log an already scheduled meeting. This does not send a calendar invite.
                </p>
              )}
              <div className="my-3 rounded-2xl bg-canvas p-4">
                <p className="font-semibold">Notify Lucas (preview only)</p>
                {(result || latest) && (
                  <p className="my-2">
                    {[
                      lead.name,
                      lead.firm,
                      results[result || latest.result][0],
                      results[result || latest.result][1],
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                )}
                <p className="text-xs">Slack is off. Nothing will be sent or queued.</p>
              </div>
            </form>
            <InboundActivity now={now} lead={lead} busy={busy} save={save} zone={zone} />
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const notes = String(new FormData(event.currentTarget).get("notes") ?? "");
                void save(() => saveInquiryNotes(lead.id, notes));
              }}
            >
              <label>
                Notes
                <textarea
                  name="notes"
                  maxLength={20000}
                  defaultValue={lead.notes}
                  rows={3}
                  className="mt-1 block w-full rounded-xl border p-3 text-base"
                  onChange={() => setMessage("")}
                />
              </label>
              <button disabled={busy} className="mt-2 cursor-pointer rounded-full bg-deep px-4 py-3">
                Save notes
              </button>
            </form>
            <span role="status">{message}</span>
            <button
              type="button"
              disabled={busy || deleting}
              className="flex w-fit cursor-pointer items-center gap-2 px-2 py-3 text-red-800 hover:bg-red-50 disabled:opacity-50"
              onClick={() => {
                setDeleteError("");
                dialog.current?.showModal();
              }}
            >
              <Trash2 size={16} /> Delete lead
            </button>
            <dialog
              ref={dialog}
              aria-labelledby={`delete-${lead.id}`}
              aria-describedby={`warning-${lead.id}`}
              onCancel={(event) => {
                if (deleting) event.preventDefault();
              }}
              className="fixed m-auto w-[min(420px,92vw)] rounded-xl border bg-white p-6 text-ink shadow-xl backdrop:bg-black/40"
            >
              <h2 id={`delete-${lead.id}`} className="text-xl font-semibold">
                Delete {lead.name || lead.firm || lead.email || lead.phone || "this lead"}?
              </h2>
              <p className="mt-1 text-sm text-ink/70">
                {[lead.firm, lead.email || lead.phone, lead.when].filter(Boolean).join(", ")}
              </p>
              <p id={`warning-${lead.id}`} className="mt-4">
                This permanently removes the lead, notes, call history and stored texts from the CRM. It won’t
                cancel external meetings. This can’t be undone.
              </p>
              {deleteError && (
                <p role="alert" className="mt-3 text-red-800">
                  {deleteError}
                </p>
              )}
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => dialog.current?.close()}
                  className="cursor-pointer border px-4 py-3"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting || !!deleteError}
                  onClick={confirmDelete}
                  className="cursor-pointer bg-red-800 px-4 py-3 text-white disabled:opacity-50"
                >
                  {deleting ? "Deleting…" : "Delete lead"}
                </button>
              </div>
            </dialog>
          </div>
        </div>
      </details>
    </li>
  );
}

const tabs = ["All leads", "Needs attention", "Follow-up required", "Upcoming calls"] as const;
const sourceName = (lead: Lead) => lead.source?.trim() || "Other";
export function Inbound({
  items,
  now: serverTime,
  timeZone,
}: {
  items: Lead[];
  timeZone: string;
  now: number;
}) {
  const router = useRouter();
  const zone = useLocalTime();
  const [clock, tick] = useState(serverTime);
  const now = Math.max(serverTime, clock);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) tick(Date.now());
      if (!document.hidden && !document.querySelector("main li > details[open]")) router.refresh();
    }, 60000);
    return () => clearInterval(timer);
  }, [router]);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<(typeof tabs)[number]>("All leads");
  const [period, setPeriod] = useState<Period>("Monthly");
  const [source, setSource] = useState("");
  const pool = useMemo(() => items.filter((l) => !source || sourceName(l) === source), [items, source]);
  const data = useMemo(() => report(pool, period, now, timeZone), [pool, period, now, timeZone]);
  const sources = Array.from(new Set([...items.map(sourceName), source].filter(Boolean))).sort();
  const visible = pool.filter(
    (l) =>
      (active === "All leads" || queue(l, now) === active) &&
      [l.name, l.firm, l.phone, l.email, l.source, l.caseDetails, ...l.answers.map((a) => a.value)]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  if (active === "Upcoming calls") visible.sort((a, b) => nextCall(a, now)! - nextCall(b, now)!);
  else if (active !== "All leads") visible.sort((a, b) => a.created - b.created);
  return (
    <div className="desk-directory ib-desk">
      <div className="ib-heading">
        <h1 className="desk-title">Inbound</h1>
        <select aria-label="Lead source" value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">All sources</option>
          {sources.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <div className="ib-period" role="group" aria-label="Lead arrival period">
          {(["Weekly", "Monthly"] as const).map((d) => (
            <button type="button" key={d} aria-pressed={d === period} onClick={() => setPeriod(d)}>
              {d}
            </button>
          ))}
        </div>
      </div>
      <InboundReport
        onLead={(id) => {
          setQuery("");
          setActive("All leads");
          requestAnimationFrame(() => {
            const row = document.getElementById("lead-" + id) as HTMLDetailsElement | null;
            if (!row) return;
            row.open = true;
            row.querySelector("summary")?.focus({ preventScroll: true });
            row.scrollIntoView({ block: "start" });
          });
        }}
        data={data}
        skyline={source.toLowerCase() === "skyline"}
      />
      <div className="ib-leads">
        <div className="ib-line">
          <h2>Leads</h2>
          <span>{source || "All sources"} across all dates</span>
        </div>
        <div className="ib-tabs">
          {tabs.map((tab) => (
            <button key={tab} type="button" aria-pressed={active === tab} onClick={() => setActive(tab)}>
              {tab}{" "}
              <b>{tab === "All leads" ? pool.length : pool.filter((l) => queue(l, now) === tab).length}</b>
            </button>
          ))}
        </div>
        <label className="desk-search">
          <Search size={17} />
          <input
            type="search"
            aria-label="Search leads"
            placeholder="Search name, firm, email or phone"
            className="h-10 min-w-0 flex-1 text-base outline-none sm:text-sm"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      {visible.length ? (
        <ul className="desk-register">
          {visible.map((lead) => (
            <LeadRow key={lead.id} lead={lead} now={now} zone={zone} />
          ))}
        </ul>
      ) : (
        <p className="desk-empty">
          {items.length ? "No matching leads." : "New positive replies will appear here."}
          {!!items.length && (
            <button
              className="ml-2 cursor-pointer underline"
              onClick={() => {
                setSource("");
                setQuery("");
                setActive("All leads");
              }}
            >
              Show all leads
            </button>
          )}
        </p>
      )}
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, Trash2 } from "lucide-react";
import { removeInquiry, saveInquiryNotes } from "@/app/inquiries/actions";
import { DeskOverview } from "@/components/desk-overview";
import { logCall } from "@/app/inquiries/log";
import { results, type Result } from "@/lib/triage";
import { INQUIRY_STATUS_LABEL, type InquiryStatus } from "@/lib/inquiries";
import { mailtoHref, telHref, safeWebUrl } from "@/lib/links";

type Lead = {
  id: string;
  name: string | null;
  firm: string | null;
  phone: string | null;
  email: string | null;
  source: string | null;
  caseDetails: string | null;
  notes: string;
  status: InquiryStatus;
  calls: { result: Result; when: string }[];
  when: string;
  booking: string;
  answers: { label: string; value: string }[];
};

function LeadRow({ lead }: { lead: Lead }) {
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
      else if (outcome.reason === "contract") setDeleteError("This lead has a linked contract or draft. It can’t be deleted.");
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
  const field = (key: string) => lead.answers.find(a => a.label === "Skyline · " + key)?.value;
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
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold tracking-tight">{lead.name || lead.firm || lead.email || lead.phone || "Unnamed lead"}</p>
            <p className="truncate text-sm text-ink/60">{[lead.name && lead.firm, skyline ? "Email" : lead.source, lead.when].filter(Boolean).join(" · ")}</p>
            {skyline && <p className="mt-1 truncate text-sm">{wants || lead.caseDetails}</p>}
          </div>
          <span className="hidden max-w-[35%] truncate text-sm text-ink/70 md:inline">{lead.email || lead.phone}</span>
          <span data-status={lead.status} className="rounded-md bg-deep px-2.5 py-1 text-xs font-medium">
            {latest && lead.status !== "booked" ? results[latest.result][0] : INQUIRY_STATUS_LABEL[lead.status]}
          </span>
          <ChevronDown size={16} className="group-open:rotate-180" />
        </summary>
        <div className="grid gap-4 pb-5 text-sm [overflow-wrap:anywhere] sm:grid-cols-2 sm:gap-8">
          <div className="grid min-w-0 content-start gap-3">
            {lead.email && (email ? <a className="underline" href={email}>{lead.email}</a> : lead.email)}
            {lead.phone && lead.phone !== office && <p>{skyline && (field("Phone Source") || "Phone") + " · "}{tel ? <a className="underline" href={tel}>{lead.phone}</a> : lead.phone}</p>}
            {office && <p>Firm line{field("Firm Phone Source") && " (" + field("Firm Phone Source") + ")"} · {officeHref ? <a className="underline" href={officeHref}>{office}</a> : office}</p>}
            {lead.booking && <p>Intro call · {lead.booking}</p>}
            {lead.caseDetails && <div className="rounded-lg bg-canvas p-4">
              {lead.source === "Skyline" && <p className="mb-2 font-medium text-[#087653]">Positive reply</p>}
              <p className="whitespace-pre-wrap">{lead.caseDetails}</p>
            </div>}
            {lead.answers.filter(a => !skyline ||
              !(a.label === "Skyline · Firm Phone" || (office && a.label === "Skyline · Firm Phone Source") ||
                (lead.phone && a.label === "Skyline · Phone Source"))).map(({ label, value }, index) => (
              <div key={index}><p className="text-ink/60">{label.replace(/^Skyline · /, "")}</p>
                {label === "Skyline · Website" && safeWebUrl(value)
                  ? <a className="underline" href={safeWebUrl(value)!} target="_blank" rel="noreferrer">{value}</a>
                  : /^https?:\/\/[^\s]+$/i.test(value)
                  ? <a className="underline" href={value} target="_blank" rel="noreferrer">{value}</a>
                  : <span className="whitespace-pre-wrap">{value}</span>}</div>
            ))}
            {lead.status === "booked" && <Link href={"/contracts/" + lead.id} prefetch={false} className="w-fit rounded-full bg-ink px-4 py-3 text-white">Open contract</Link>}
          </div>
          <div className="grid min-w-0 content-start gap-3">
            <form onSubmit={event => {
              event.preventDefault();
              if (!result || busy) return;
              const attempt = crypto.randomUUID();
              void save(async () => {
                const response = await logCall(lead.id, result, attempt);
                if (response.ok) choose("");
                return response;
              });
            }}>
              <label>Triage call
                <select required disabled={busy} value={result} onChange={e => choose(e.target.value as Result | "")}
                  className="mt-1 block w-full rounded-xl border bg-canvas p-3 text-base">
                  <option value="">Choose a result</option>
                  {(Object.keys(results) as Result[]).map(key => <option key={key} value={key}>{results[key][0]}</option>)}
                </select>
              </label>
              <button disabled={busy || !result} className="mt-3 cursor-pointer rounded-full bg-ink px-4 py-3 text-white disabled:opacity-40">Log call</button>
              {result === "booked" && <p className="mt-2">Log an already scheduled meeting. This does not send a calendar invite.</p>}
              <div className="my-3 rounded-2xl bg-canvas p-4">
                <p className="font-semibold">Notify Lucas · Preview only</p>
                {(result || latest) && <p className="my-2">{[lead.name, lead.firm, results[result || latest.result][0], results[result || latest.result][1]].filter(Boolean).join(" · ")}</p>}
                <p className="text-xs">Slack is off. Nothing will be sent or queued.</p>
              </div>
            </form>
            {latest && <details><summary className="cursor-pointer">Call history ({lead.calls.length})</summary>
              {lead.calls.map((call, index) => <p key={index} className="py-1">{results[call.result][0]} · {call.when}</p>)}
            </details>}
            <form onSubmit={event => {
              event.preventDefault();
              const notes = String(new FormData(event.currentTarget).get("notes") ?? "");
              void save(() => saveInquiryNotes(lead.id, notes));
            }}>
              <label>Notes
                <textarea name="notes" maxLength={20000} defaultValue={lead.notes} rows={3} className="mt-1 block w-full rounded-xl border p-3 text-base" onChange={() => setMessage("")} />
              </label>
              <button disabled={busy} className="mt-2 cursor-pointer rounded-full bg-deep px-4 py-3">Save notes</button>
            </form>
            <span role="status">{message}</span>
            <button type="button" disabled={busy || deleting} className="flex w-fit cursor-pointer items-center gap-2 px-2 py-3 text-red-800 hover:bg-red-50 disabled:opacity-50"
              onClick={() => { setDeleteError(""); dialog.current?.showModal(); }}>
              <Trash2 size={16} /> Delete lead
            </button>
            <dialog ref={dialog} aria-labelledby={`delete-${lead.id}`} aria-describedby={`warning-${lead.id}`}
              onCancel={event => { if (deleting) event.preventDefault(); }}
              className="fixed m-auto w-[min(420px,92vw)] rounded-xl border bg-white p-6 text-ink shadow-xl backdrop:bg-black/40">
              <h2 id={`delete-${lead.id}`} className="text-xl font-semibold">Delete {lead.name || lead.firm || lead.email || lead.phone || "this lead"}?</h2>
              <p className="mt-1 text-sm text-ink/70">{[lead.firm, lead.email || lead.phone, lead.when].filter(Boolean).join(" · ")}</p>
              <p id={`warning-${lead.id}`} className="mt-4">This permanently removes the lead, notes, call history and stored texts from the CRM. It won’t cancel external meetings. This can’t be undone.</p>
              {deleteError && <p role="alert" className="mt-3 text-red-800">{deleteError}</p>}
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button type="button" disabled={deleting} onClick={() => dialog.current?.close()} className="cursor-pointer border px-4 py-3">Cancel</button>
                <button type="button" disabled={deleting || !!deleteError} onClick={confirmDelete} className="cursor-pointer bg-red-800 px-4 py-3 text-white disabled:opacity-50">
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

export function Inbound({ items }: { items: Lead[] }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden && !document.querySelector("main details[open]")) router.refresh();
    }, 60000);
    return () => clearInterval(timer);
  }, [router]);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const statuses = [null, "new", "contacted", "booked"] as const;
  const filters = statuses.map(status => ({
    label: status === "new" ? "Needs attention" : status === "booked" ? "Closing calls" : status ? INQUIRY_STATUS_LABEL[status] : "All leads",
    count: status ? items.filter(i => i.status === status).length : items.length,
  }));
  const visible = items.filter(i => (!active || i.status === statuses[active]) &&
    [i.name, i.firm, i.phone, i.email, i.source, i.caseDetails, ...i.answers.map(a => a.value)].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="desk-directory">
      <DeskOverview title="Inbound" filters={filters} active={active} onFilter={setActive} query={query} onSearch={setQuery} />
      {visible.length ? (
        <ul className="desk-register">
          {visible.map(lead => <LeadRow key={lead.id} lead={lead} />)}
        </ul>
      ) : <p className="desk-empty">{items.length ? "No matching leads." : "New positive replies will appear here."}</p>}
    </div>
  );
}


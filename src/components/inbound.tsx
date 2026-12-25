"use client";

import { getSkylineKey } from "@/app/inquiries/skyline";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import Link from "next/link";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { saveInquiryNotes } from "@/app/inquiries/actions";
import { DeskOverview } from "@/components/desk-overview";
import { logCall } from "@/app/inquiries/log";
import { results, type Result } from "@/lib/triage";
import { INQUIRY_STATUS_LABEL, type InquiryStatus } from "@/lib/inquiries";
import { mailtoHref, telHref } from "@/lib/links";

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
  const latest = lead.calls[0];
  const tel = telHref(lead.phone);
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
    <li className="px-4 py-2 sm:px-6">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold tracking-tight">{lead.name || lead.firm || lead.email || lead.phone || "Unnamed lead"}</p>
            <p className="truncate text-sm text-ink/60">{[lead.name && lead.firm, lead.source, lead.when].filter(Boolean).join(" · ")}</p>
            {lead.source === "Skyline" && <p className="mt-1 truncate text-sm">{lead.caseDetails}</p>}
          </div>
          <span className="hidden max-w-[35%] truncate text-sm text-ink/70 md:inline">{lead.email || lead.phone}</span>
          <span data-status={lead.status} className="rounded-full bg-deep px-3 py-1 text-xs font-medium data-[status=new]:bg-[#eff1e0] data-[status=contacted]:bg-[#ebe9fc] data-[status=booked]:bg-[#d8efdd]">
            {latest && lead.status !== "booked" ? results[latest.result][0] : INQUIRY_STATUS_LABEL[lead.status]}
          </span>
          <ChevronDown size={16} className="group-open:rotate-180" />
        </summary>
        <div className="grid gap-4 pb-5 text-sm break-words sm:grid-cols-2 sm:gap-8">
          <div className="grid min-w-0 content-start gap-3">
            {lead.email && (email ? <a className="underline" href={email}>{lead.email}</a> : lead.email)}
            {lead.phone && (tel ? <a className="underline" href={tel}>{lead.phone}</a> : lead.phone)}
            {lead.booking && <p>Intro call · {lead.booking}</p>}
            {lead.caseDetails && <div className="rounded-lg bg-canvas p-4">
              {lead.source === "Skyline" && <p className="mb-2 font-medium text-[#087653]">Positive reply</p>}
              <p className="whitespace-pre-wrap">{lead.caseDetails}</p>
            </div>}
            {lead.answers.map(({ label, value }, index) => (
              <div key={index}><p className="text-ink/60">{label.replace(/^Skyline · /, "")}</p>
                {/^https?:\/\/[^\s]+$/i.test(value)
                  ? <a className="underline" href={value} target="_blank" rel="noreferrer">{value}</a>
                  : <span className="whitespace-pre-wrap">{value}</span>}</div>
            ))}
            {lead.status === "booked" && <Link href={"/contracts/" + lead.id} prefetch={false} className="w-fit rounded-full bg-ink px-4 py-3 text-white">Open contract</Link>}
          </div>
          <div className="grid content-start gap-3">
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
          </div>
        </div>
      </details>
    </li>
  );
}

export function Inbound({ items }: { items: Lead[] }) {
  const [onlySkyline, setOnlySkyline] = useState(false);
  const [copy, setCopy] = useState("Copy intake key");
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden && !document.querySelector("main details[open]")) router.refresh();
    }, 60000);
    return () => clearInterval(timer);
  }, [router]);
  const pool = onlySkyline ? items.filter(i => i.source === "Skyline") : items;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const statuses = [null, "new", "contacted", "booked"] as const;
  const filters = statuses.map(status => ({
    label: status === "new" ? "Needs attention" : status === "booked" ? "Closing calls" : status ? INQUIRY_STATUS_LABEL[status] : "All leads",
    count: status ? pool.filter(i => i.status === status).length : pool.length,
  }));
  const visible = pool.filter(i => (!active || i.status === statuses[active]) &&
    [i.name, i.firm, i.phone, i.email, i.source, i.caseDetails, ...i.answers.map(a => a.value)].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="mx-auto max-w-[1030px]">
      <DeskOverview title="Inbound" filters={filters} active={active} onFilter={setActive} query={query} onSearch={setQuery} />
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3 text-sm">
        <label className="flex items-center gap-2 py-2">
          <input type="checkbox" className="size-4 accent-[#087653]" checked={onlySkyline} onChange={e => setOnlySkyline(e.target.checked)} />
          Skyline replies only
        </label>
        <details className="max-w-full rounded-lg border bg-white px-3 py-2">
          <summary className="cursor-pointer">Connect n8n</summary>
          <div className="grid max-w-md gap-3 py-3">
            <p>On the positive reply branch, add an HTTP Request node. Choose POST and send JSON to</p>
            <code className="break-all">https://baycrest-crm.vercel.app/api/skyline</code>
            <p>Use Header Auth with the name <code>x-skyline-key</code>. Save the key in n8n credentials.</p>
            <button type="button" className="w-fit cursor-pointer bg-ink px-3 py-2 text-white" onClick={async () => {
              try {
                const key = await getSkylineKey();
                if (!key) return setCopy("Intake key unavailable");
                await navigator.clipboard.writeText(key);
                setCopy("Key copied");
              } catch { setCopy("Copy failed. Try again"); }
            }}>{copy}</button>
            <p>Send the Skyline sheet fields plus event = positive_reply and event_id = the reply message ID. Include Email and Full Reply.</p>
            <p>Test with the header x-validate-only set to true. Remove that header to save leads.</p>
          </div>
        </details>
      </div>
      {visible.length ? (
        <ul className="divide-y divide-ink/10 rounded-[25px] bg-white">
          {visible.map(lead => <LeadRow key={lead.id} lead={lead} />)}
        </ul>
      ) : <p className="rounded-[25px] bg-white p-10 text-center text-sm text-ink/60">{items.length ? "No matching leads." : "New positive replies will appear here."}</p>}
    </div>
  );
}


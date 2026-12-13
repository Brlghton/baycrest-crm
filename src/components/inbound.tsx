"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { saveInquiryNotes, setInquiryStatus } from "@/app/inquiries/actions";
import { DeskOverview } from "@/components/desk-overview";
import { INQUIRY_STATUSES, INQUIRY_STATUS_LABEL, type InquiryStatus } from "@/lib/inquiries";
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
  when: string;
  booking: string;
  answers: { label: string; value: string }[];
};

function LeadRow({ lead }: { lead: Lead }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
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
          </div>
          <span className="hidden max-w-[35%] truncate text-sm text-ink/70 md:inline">{lead.email || lead.phone}</span>
          <span data-status={lead.status} className="rounded-full bg-deep px-3 py-1 text-xs font-medium data-[status=new]:bg-[#eff1e0] data-[status=contacted]:bg-[#ebe9fc] data-[status=booked]:bg-[#d8efdd]">
            {INQUIRY_STATUS_LABEL[lead.status]}
          </span>
          <ChevronDown size={16} className="group-open:rotate-180" />
        </summary>
        <div className="grid gap-4 pb-5 text-sm break-words sm:grid-cols-2 sm:gap-8">
          <div className="grid min-w-0 content-start gap-3">
            {lead.email && (email ? <a className="underline" href={email}>{lead.email}</a> : lead.email)}
            {lead.phone && (tel ? <a className="underline" href={tel}>{lead.phone}</a> : lead.phone)}
            {lead.booking && <p>Booked for {lead.booking}</p>}
            {lead.caseDetails && <p className="whitespace-pre-wrap">{lead.caseDetails}</p>}
            {lead.answers.map(({ label, value }, index) => (
              <div key={index}><p className="text-ink/60">{label}</p>{value}</div>
            ))}
            <Link href={"/contracts/" + lead.id} prefetch={false} className="w-fit rounded-full bg-ink px-4 py-3 text-white">Open contract</Link>
          </div>
          <div className="grid content-start gap-3">
            <label>Status
              <select className="mt-1 block w-full rounded-xl border bg-canvas p-3 text-base" disabled={busy} value={lead.status}
                onChange={e => {
                  const status = e.target.value;
                  void save(() => setInquiryStatus(lead.id, status));
                }}>
                {INQUIRY_STATUSES.map(s => <option key={s} value={s}>{INQUIRY_STATUS_LABEL[s]}</option>)}
              </select>
            </label>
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
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const statuses = [null, "new", "contacted", "booked"] as const;
  const filters = statuses.map(status => ({
    label: status ? INQUIRY_STATUS_LABEL[status] : "All leads",
    count: status ? items.filter(i => i.status === status).length : items.length,
  }));
  const visible = items.filter(i => (!active || i.status === statuses[active]) &&
    [i.name, i.firm, i.phone, i.email, i.source].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="mx-auto max-w-[1030px]">
      <DeskOverview title="Inbound" filters={filters} active={active} onFilter={setActive} query={query} onSearch={setQuery} />
      {visible.length ? (
        <ul className="divide-y divide-ink/10 rounded-[25px] bg-white">
          {visible.map(lead => <LeadRow key={lead.id} lead={lead} />)}
        </ul>
      ) : <p className="rounded-[25px] bg-white p-10 text-center text-sm text-ink/60">{items.length ? "No matching leads." : "New inquiries will appear here."}</p>}
    </div>
  );
}

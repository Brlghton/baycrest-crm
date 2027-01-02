"use client";

import { useRouter } from "next/navigation";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { LinkProgress } from "./link-progress";
import { CalendarDays, ChevronRight, Clock, Mail, Phone, Search, Trash2, X } from "lucide-react";
import { removeInquiry, saveInquiryNotes } from "@/app/inquiries/actions";
import { InboundReport } from "./inbound-report";
import { appointment, InboundActivity, CallEditor, useLocalTime } from "./inbound-activity";

function localInput(t: number) {
  const d = new Date(t);
  return new Date(t - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
import {
  inactive,
  nextCall,
  queue,
  reached,
  report,
  type Period,
  type Activity,
} from "@/lib/inbound-metrics";
import { logCall } from "@/app/inquiries/log";
import { callOptions, results, type Result } from "@/lib/triage";
import { NotifyLucas } from "./notify-lucas";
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
  prospectZone: string;
  answers: { label: string; value: string }[];
};

function fieldValue(lead: Lead, key: string) {
  return lead.answers.find((a) => a.label === "Skyline · " + key)?.value;
}
function stateLabel(l: Lead, now: number) {
  if (l.signed) return "Signed";
  const latest = l.calls[0];
  if (l.status === "not_a_fit") return latest ? results[latest.result][0] : "Closed";
  if (latest?.closingResult && inactive(l)) return latest.closingResult;
  if (nextCall(l, now)) return "Booked";
  if (latest?.result === "booked") {
    if (latest.attendance === "attended") return latest.closingResult || "Attended";
    if (latest.attendance === "no_show") return "No-show";
    if (latest.attendance === "cancelled") return "Cancelled";
    if (latest.attendance === "rescheduled") return "Rescheduling";
    return "Outcome due";
  }
  if (latest?.triage) return "Triaged";
  if (latest) return results[latest.result][0];
  if (l.response) return "Contact attempted";
  if (l.discovery) return "Outcome due";
  return INQUIRY_STATUS_LABEL[l.status];
}
const firmFields = [
  "City",
  "State",
  "Website",
  "LinkedIn URL",
  "Attorneys",
  "Practice Areas",
  "About the Firm",
];
const campaignFields = [
  "Campaign",
  "Sender Account",
  "Reply Time",
  "Email Step",
  "Subject",
  "Slack Thread",
  "Initial Email",
];
const primaryFields = ["Phone Source", "Firm Phone", "Firm Phone Source", "Title", "Wants", "Next Step"];
function formatReplyTime(value: string, zone: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const day = date.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: zone });
  const time = date.toLocaleTimeString("en-US", { timeStyle: "short", timeZone: zone });
  return day + " at " + time;
}

function Facts({ answers }: { answers: Lead["answers"] }) {
  return (
    <dl>
      {answers.map(({ label, value }) => {
        const url = label === "Website" || /^https?:\/\//i.test(value) ? safeWebUrl(value) : null;
        return (
          <div className={value.length > 45 || label === "Initial Email" || label === "Reply Time" ? "wide" : ""} key={label}>
            <dt>
              {label === "Sender Account"
                ? "Sending inbox"
                : label === "Initial Email"
                  ? "Original email"
                  : label}
            </dt>
            <dd>
              {url ? (
                <a href={url} target="_blank" rel="noreferrer">
                  {value}
                </a>
              ) : (
                value
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
function leadName(lead: Lead) {
  return lead.name || lead.firm || lead.email || lead.phone || "Unnamed lead";
}

function scheduledClosing(lead: Lead) {
  return lead.calls.find(c => c.result === "booked" && (!c.attendance || c.attendance === "scheduled"));
}

const LeadRow = memo(function LeadRow({ lead, now, zone, open }: {
  open: (id: string) => void; lead: Lead; now: number; zone: string;
}) {
  const next = inactive(lead) ? null : nextCall(lead, now);
  const overdue = !inactive(lead) && !next && scheduledClosing(lead);
  const status = stateLabel(lead, now);
  const latest = lead.calls[0];
  const summary = latest?.recap || latest?.callNotes || fieldValue(lead, "Wants") || lead.caseDetails;
  const label = next === lead.discovery ? "Discovery" : "Closing";
  return (
    <li>
      <button className="ib-open" type="button" aria-haspopup="dialog" onClick={() => open(lead.id)}>
        <span className="ib-row-title">
          <strong>{leadName(lead)}</strong>
          <span data-status={lead.status} className="ib-state">{status}</span>
          <ChevronRight size={17} aria-hidden="true" />
        </span>
        {lead.name && lead.firm && lead.name !== lead.firm && <span className="ib-firm">{lead.firm}</span>}
        {summary && <span className="ib-summary">{summary}</span>}
        <span className="ib-row-action">
          {next ? (
            <><CalendarDays size={15} />{label} call {appointment(next, zone)}</>
          ) : overdue ? (
            <><Clock size={15} />Record closing outcome</>
          ) : latest ? (
            <><Phone size={14} />Last call {latest.calledAt ? appointment(latest.calledAt, zone) : latest.when}</>
          ) : (
            <><Clock size={15} />Received {lead.when}</>
          )}
          {lead.source && <span>{lead.source}</span>}
        </span>
      </button>
    </li>
  );
});

function Profile({ lead, now, zone, slackReady, close }: { lead: Lead; now: number; zone: string; slackReady: boolean; close: () => void }) {
  const panel = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = panel.current!;
    el.showModal();
    return () => {
      el.close();
    };
  }, []);
  const pending = scheduledClosing(lead);
  const name = leadName(lead);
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
      if (outcome.ok) {
        dialog.current?.close();
        close();
      } else if (outcome.reason === "draft")
        setDeleteError("Remove the draft from Contracts first, then delete this lead.");
      else if (outcome.reason === "contract")
        setDeleteError("This lead has contract or payment activity. Its records are protected.");
      else setDeleteError("This lead is unavailable. Refresh Inbound and try again.");
    } catch {
      setDeleteError("Couldn’t confirm deletion. Refresh Inbound before trying again.");
    } finally {
      setDeleting(false);
    }
  }
  const latest = lead.calls[0];
  const [loggedCall, setLoggedCall] = useState<string | null>(null);
  const notifyCall = loggedCall ? lead.calls.find((c) => c.id === loggedCall) : latest;
  const tel = telHref(lead.phone);
  const skyline = lead.source === "Skyline";
  const field = (key: string) => fieldValue(lead, key);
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

  const all = lead.answers.map((a) => ({ ...a, label: a.label.replace(/^Skyline · /, "") }));
  const group = (keys: string[]) => keys.flatMap((k) => all.filter((a) => a.label === k));
  const firm = skyline ? group(firmFields) : [];
  const campaign = skyline
    ? group(campaignFields).map((answer) =>
        answer.label === "Reply Time" ? { ...answer, value: formatReplyTime(answer.value, zone) } : answer,
      )
    : [];
  const extra = skyline
    ? all.filter((a) => ![...primaryFields, ...firmFields, ...campaignFields].includes(a.label))
    : all;
  const direct = tel && tel === officeHref ? null : lead.phone;
  const next = inactive(lead) ? null : nextCall(lead, now);
  const logForm = (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!result || busy) return;
        const fields = new FormData(event.currentTarget);
        const triage = fields.get("triage") === "yes";
        const closing = result === "booked" ? Date.parse(String(fields.get("closing"))) : null;
        const attempt = crypto.randomUUID();
        const called = String(fields.get("called") ?? "");
        const details = {
          receptionist: String(fields.get("receptionist") ?? ""),
          notes: String(fields.get("callNotes") ?? ""),
          recap: String(fields.get("recap") ?? ""),
          calledAt: called && Number.isFinite(Date.parse(called)) ? Date.parse(called) : null,
        };
        void save(async () => {
          const response = await logCall(lead.id, result, attempt, triage, closing, details);
          if (response.ok) {
            choose("");
            setLoggedCall(attempt);
          }
          return response;
        });
      }}
    >
      <label>
        Call outcome
        <select
          required
          disabled={busy}
          value={result}
          onChange={(e) => choose(e.target.value as Result | "")}
          className="mt-1 block w-full rounded-xl border bg-canvas p-3 text-base"
        >
          <option value="">Select outcome</option>
          {callOptions.map((key) => (
            <option key={key} value={key}>
              {results[key][0]}
            </option>
          ))}
        </select>
      </label>
      {result && reached(result) && (
        <label className="ib-field" key={result}>
          Did you complete triage?
          <select name="triage" required defaultValue={result === "booked" ? "yes" : ""}>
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
      {(result === "missed" || result === "reception" || result === "undecided") && (
        <label className="ib-field" key={result + "called"}>
          Called ({zone})
          <input name="called" type="datetime-local" defaultValue={localInput(now)} />
        </label>
      )}
      {result === "reception" && (
        <>
          <label className="ib-field">
            Receptionist name (optional)
            <input name="receptionist" maxLength={200} />
          </label>
          <label className="ib-field">
            Notes (optional)
            <input name="callNotes" maxLength={2000} />
          </label>
        </>
      )}
      {result === "undecided" && (
        <label className="ib-field">
          Recap (optional)
          <textarea name="recap" maxLength={2000} rows={2} className="mt-1 block w-full rounded-xl border p-3 text-base" />
        </label>
      )}
      <button
        disabled={busy || !result}
        className="mt-3 cursor-pointer rounded-full bg-ink px-4 py-3 text-white disabled:opacity-40"
      >
        Log call
      </button>
      {result === "booked" && (
        <p className="mt-2">Log an already scheduled meeting. This does not send a calendar invite.</p>
      )}
    </form>
  );
  return (
    <dialog
      className="ib-profile"
      aria-labelledby="profileHeading"
      ref={panel}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2 id="profileHeading">Lead profile</h2>
        <span role="status">{message}</span>
        <button aria-label="Close lead profile" onClick={close}>
          <X size={18} />
        </button>
      </header>
      <article>
        <section className="ib-identity">
          <div className="ib-title-line">
            <h3>{name}</h3>
            <span className="ib-state" data-status={lead.status}>{stateLabel(lead, now)}</span>
          </div>
          {lead.name && lead.firm && lead.name !== lead.firm && <p className="ib-firm">{lead.firm}</p>}
          <small>{[field("Title"), [field("City"), field("State")].filter(Boolean).join(", ")].filter(Boolean).join(" — ")}</small>
          {(direct || office || lead.email) && (
            <div className="contacts">
              {direct && (tel ? (
                <a href={tel}><Phone size={16} /><span>{direct}</span><b>Call direct</b></a>
              ) : <span>{direct}</span>)}
              {office && (officeHref ? (
                <a href={officeHref}><Phone size={16} /><span>{office}</span><b>Call firm</b></a>
              ) : <span>{office}</span>)}
              {lead.email && (email ? (
                <a href={email}><Mail size={16} /><span>{lead.email}</span><b>Email</b></a>
              ) : <span>{lead.email}</span>)}
            </div>
          )}
        </section>
        <section className="callControls">
          {next && (
            <div className="ib-appointment">
              <CalendarDays size={19} />
              <div>
                <h4>{next === lead.discovery ? "Discovery call" : "Closing call"}</h4>
                <p>{appointment(next, zone)}</p>
              </div>
            </div>
          )}
          {pending && (
            <details key={pending.id} open={!pending.closing || pending.closing <= now}>
              <summary>{pending.closing && pending.closing > now ? "Edit closing call or record outcome" : "Record closing outcome"}</summary>
              <CallEditor lead={lead} call={pending} key={pending.id + zone}
                busy={busy} save={save} zone={zone} now={now} />
            </details>
          )}
          {(lead.status === "booked" || lead.signed || pending) && (
            <Link className="openContract" href={"/contracts/" + lead.id} prefetch={false}>
              <LinkProgress />{lead.signed ? "View signed contract" : "Open contract"} <ChevronRight size={17} />
            </Link>
          )}
          {!lead.signed &&
            (pending || lead.status === "not_a_fit" || latest?.attendance === "attended" ? (
              <details>
                <summary>Log another call</summary>
                {logForm}
              </details>
            ) : (
              logForm
            ))}
          <InboundActivity now={now} lead={lead} busy={busy} save={save} zone={zone} editing={pending?.id} />
        </section>
        {(lead.caseDetails || wants || field("Next Step")) && (
          <section className="ib-response">
            <h4>{skyline ? "Latest reply" : "Inquiry"}</h4>
            {wants && wants !== lead.caseDetails && <strong>{wants}</strong>}
            {lead.caseDetails && <p>{lead.caseDetails}</p>}
            {field("Next Step") && <p><b>Next step</b> {field("Next Step")}</p>}
          </section>
        )}
        <section>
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
                rows={2}
                className="mt-1 block w-full rounded-xl border p-3 text-base"
                onChange={() => setMessage("")}
              />
            </label>
            <button disabled={busy} className="mt-2 cursor-pointer rounded-full bg-deep px-4 py-3">
              Save notes
            </button>
          </form>
        </section>
        {skyline && notifyCall && (
          <NotifyLucas
            key={notifyCall.id + (notifyCall.notice?.status ?? "")}
            lead={lead}
            call={notifyCall}
            slackReady={slackReady}
            zone={zone}
          />
        )}
        {(firm.length > 0 || extra.length > 0) && (
          <details>
            <summary>{skyline ? "Firm information" : "Lead information"}</summary>
            <Facts answers={[...firm, ...extra]} />
          </details>
        )}
        {skyline && campaign.length > 0 && (
          <details>
            <summary>Campaign and original email</summary>
            <Facts answers={campaign} />
          </details>
        )}
        <small className="ib-received">{lead.source && lead.source + " — "}Received {lead.when}</small>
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
            This permanently deletes the lead, notes, calls, texts and any unused draft you removed from
            Contracts. External meetings stay scheduled. This can’t be undone.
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
      </article>
    </dialog>
  );
}
const tabs = ["All", "New", "In progress", "Upcoming calls"] as const;
const sourceName = (lead: Lead) => lead.source?.trim() || "Other";
export function Inbound({
  items,
  now: serverTime,
  timeZone,
  slackReady,
}: {
  items: Lead[];
  timeZone: string;
  now: number;
  slackReady: boolean;
}) {
  const router = useRouter();
  const zone = useLocalTime();
  const [clock, tick] = useState(serverTime);
  const now = Math.max(serverTime, clock);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) return;
      if (!document.querySelector("main .ib-profile[open]")) router.refresh();
      else tick(Date.now());
    }, 60000);
    return () => clearInterval(timer);
  }, [router]);
  const [selected, setSelected] = useState<string | null>(null);
  const profile = selected ? items.find((l) => l.id === selected) : null;
  const [period, setPeriod] = useState<Period>("Weekly");
  const [source, setSource] = useState("");
  const pool = useMemo(() => items.filter((l) => !source || sourceName(l) === source), [items, source]);
  const data = useMemo(() => report(pool, period, now, timeZone), [pool, period, now, timeZone]);
  const sources = useMemo(() => Array.from(new Set([...items.map(sourceName), source].filter(Boolean))).sort(), [items, source]);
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
      {profile && (
        <Profile key={profile.id} lead={profile} now={now} zone={zone} slackReady={slackReady} close={() => setSelected(null)} />
      )}
      <InboundReport onLead={setSelected} data={data} skyline={source.toLowerCase() === "skyline"} />
      <LeadList pool={pool} now={now} zone={zone} open={setSelected}
        resetSource={setSource} hasLeads={!!items.length} />
    </div>
  );
}

const LeadList = memo(function LeadList({ pool, now, zone, open, resetSource, hasLeads }: {
  pool: Lead[]; now: number; zone: string; open: (id: string) => void;
  resetSource: (source: string) => void; hasLeads: boolean;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<(typeof tabs)[number]>("All");
  const queues = useMemo(() => {
    const groups: Record<(typeof tabs)[number], Lead[]> = {
      All: pool, New: [], "In progress": [], "Upcoming calls": [],
    };
    for (const lead of pool) {
      const group = queue(lead, now);
      if (group) groups[group].push(lead);
    }
    groups.New.reverse();
    groups["In progress"].reverse();
    groups["Upcoming calls"].sort((a, b) => nextCall(a, now)! - nextCall(b, now)!);
    return groups;
  }, [pool, now]);
  const needle = query.trim().toLowerCase();
  const visible = needle ? queues[active].filter(l =>
    [l.name, l.firm, l.phone, l.email, l.source, l.caseDetails, ...l.answers.map(a => a.value)]
      .join(" ").toLowerCase().includes(needle)
  ) : queues[active];
  return (
    <>
      <div className="ib-leads">
        <div className="ib-line">
          <h2>Leads</h2>
        </div>
        <div className="ib-tabs">
          {tabs.map((tab) => (
            <button key={tab} type="button" aria-pressed={active === tab} onClick={() => setActive(tab)}>
              {tab}{" "}
              <b>{queues[tab].length}</b>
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
            <LeadRow open={open} key={lead.id} lead={lead} now={now} zone={zone} />
          ))}
        </ul>
      ) : (
        <p className="desk-empty">
          {hasLeads ? "No matching leads." : "New positive replies will appear here."}
          {hasLeads && (
            <button
              className="ml-2 cursor-pointer underline"
              onClick={() => {
                resetSource("");
                setQuery("");
                setActive("All");
              }}
            >
              Show all leads
            </button>
          )}
        </p>
      )}
    </>
  );
});

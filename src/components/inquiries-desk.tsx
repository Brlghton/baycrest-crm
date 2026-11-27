"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import {
  clearNeedsBrighton,
  loadInquiryTexts,
  removeInquiries,
  removeInquiry,
  saveInquiryNotes,
  setInquiryStatus,
  stopInquiryTexts,
} from "@/app/inquiries/actions";
import { ChipPill, ChipSelect, type ChipOption } from "@/components/grid/chip";
import { Grid, type Column } from "@/components/grid/grid";
import { TextCell } from "@/components/grid/text-cell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { Inquiry, SmsMessage } from "@/db/schema";
import { CHIP, INQUIRY_STATUS_CHIP } from "@/lib/colors";
import { SMS_STATE_LABEL } from "@/lib/intake/types";
import { formatWhen } from "@/lib/dates";
import { INQUIRY_STATUSES, INQUIRY_STATUS_LABEL } from "@/lib/inquiries";
import { mailtoHref, telHref } from "@/lib/links";
import { displayValue, leadTitle } from "@/lib/text";

const STATUS_OPTIONS: ChipOption[] = INQUIRY_STATUSES.map((value) => ({
  value,
  label: INQUIRY_STATUS_LABEL[value],
  chip: INQUIRY_STATUS_CHIP[value],
}));

function questionLabel(key: string) {
  const text = key.replaceAll("_", " ").replaceAll("-", " ").replace(/\s+/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Meta lead metadata, not questions on the form. */
const META_KEY = /^(ad|adset|ad_set|campaign|form|page)_?(id|name)$|^(platform|is_organic|lead_id|leadgen_id|id|inbox_url|partner_name|retailer_item_id|vehicle)$/i;

/** jsonb does not keep key order, so use the Meta field_data order when the raw payload has it. */
function orderedKeys(row: Inquiry) {
  const answers = row.formAnswers ?? {};
  const keys = Object.keys(answers);
  const raw = (Array.isArray(row.rawPayload) ? row.rawPayload[0] : row.rawPayload) as Record<string, unknown> | null;
  const fieldData = raw && Array.isArray(raw.field_data) ? (raw.field_data as { name?: unknown }[]) : [];
  const order = fieldData.map((item) => (typeof item?.name === "string" ? item.name : "")).filter((key) => key in answers);
  return [...new Set([...order, ...keys])].filter((key) => !META_KEY.test(key));
}

function answer(row: Inquiry, key: string) {
  return displayValue((row.formAnswers ?? {})[key]);
}

export function InquiriesDesk({ inquiries: serverRows, zone }: { inquiries: Inquiry[]; zone: string }) {
  const [patches, setPatches] = useState<Record<string, Partial<Inquiry>>>({});
  const [base, setBase] = useState(serverRows);
  const [openId, setOpenId] = useState<string | null>(null);
  const [, start] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, startDelete] = useTransition();
  const toggle = useCallback((key: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  const setMany = useCallback((keys: string[], on: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      for (const key of keys) {
        if (on) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }, []);
  const selection = useMemo(() => ({ selected, toggle, setMany }), [selected, toggle, setMany]);
  if (base !== serverRows) {
    setBase(serverRows);
    setPatches({});
  }
  const rows = useMemo(
    () => serverRows.map((r) => (patches[r.id] ? { ...r, ...patches[r.id] } : r)),
    [serverRows, patches],
  );
  const patch = useCallback((id: string, change: Partial<Inquiry>) => {
    setPatches((current) => ({ ...current, [id]: { ...current[id], ...change } }));
  }, []);

  const questionKeys = useMemo(() => {
    const keys: string[] = [];
    const seen = new Set<string>();
    for (const row of [...serverRows].reverse()) {
      for (const key of orderedKeys(row)) {
        if (!seen.has(key)) {
          seen.add(key);
          keys.push(key);
        }
      }
    }
    return keys;
  }, [serverRows]);
  const hasFirm = useMemo(() => serverRows.some((r) => r.firm), [serverRows]);
  const hasCase = useMemo(() => serverRows.some((r) => r.caseDetails), [serverRows]);

  const columns = useMemo<Column<Inquiry>[]>(() => {
    const cols: Column<Inquiry>[] = [
      {
        id: "name",
        label: "Name",
        kind: "text",
        sticky: true,
        className: "min-w-44 w-48",
        value: (r) => r.name ?? "",
        cell: (r) => (
          <button
            type="button"
            onClick={() => setOpenId(r.id)}
            className="h-8 w-full truncate px-2 text-left font-bold text-black underline-offset-4 hover:underline"
          >
            {leadTitle(r)}
          </button>
        ),
      },
      {
        id: "date",
        label: "Date",
        kind: "text",
        className: "min-w-36",
        value: (r) => formatWhen(r.createdAt, zone),
        sortValue: (r) => new Date(r.createdAt).getTime(),
        cell: (r) => <span className="block px-2 whitespace-nowrap text-ink/75">{formatWhen(r.createdAt, zone)}</span>,
      },
      {
        id: "phone",
        label: "Phone",
        kind: "text",
        className: "min-w-36",
        value: (r) => r.phone ?? "",
        cell: (r) => {
          const href = telHref(r.phone);
          return href ? (
            <a href={href} className="block px-2 whitespace-nowrap underline">
              {r.phone}
            </a>
          ) : null;
        },
      },
      {
        id: "email",
        label: "Email",
        kind: "text",
        className: "min-w-52",
        value: (r) => r.email ?? "",
        cell: (r) => {
          const href = mailtoHref(r.email);
          return href ? (
            <a href={href} className="block truncate px-2 underline">
              {r.email}
            </a>
          ) : null;
        },
      },
      {
        id: "status",
        label: "Status",
        kind: "enum",
        className: "min-w-36",
        options: INQUIRY_STATUSES.map((s) => INQUIRY_STATUS_LABEL[s]),
        value: (r) => INQUIRY_STATUS_LABEL[r.status] ?? r.status,
        sortValue: (r) => INQUIRY_STATUSES.indexOf(r.status),
        cell: (r) => (
          <ChipSelect
            ariaLabel={`Status for ${leadTitle(r)}`}
            value={r.status}
            options={STATUS_OPTIONS}
            onChange={(value) => {
              patch(r.id, { status: value as Inquiry["status"] });
              start(async () => void (await setInquiryStatus(r.id, value)));
            }}
          />
        ),
      },
      {
        id: "texts",
        label: "Texts",
        kind: "enum",
        className: "min-w-32",
        options: [...Object.values(SMS_STATE_LABEL), "Needs you"],
        value: (r) => (r.smsNeedsBrighton ? "Needs you" : SMS_STATE_LABEL[r.smsState] ?? r.smsState),
        cell: (r) => (
          <span className="block px-2" title={r.smsNote ?? undefined}>
            <ChipPill
              label={r.smsNeedsBrighton ? "Needs you" : SMS_STATE_LABEL[r.smsState] ?? r.smsState}
              chip={r.smsNeedsBrighton ? CHIP.red : SMS_CHIP[r.smsState] ?? CHIP.gray}
            />
          </span>
        ),
      },
    ];
    if (hasFirm) {
      cols.push({
        id: "firm",
        label: "Firm",
        kind: "text",
        className: "min-w-44",
        value: (r) => r.firm ?? "",
        cell: (r) => <span className="block truncate px-2">{r.firm}</span>,
      });
    }
    if (hasCase) {
      cols.push({
        id: "case",
        label: "Case",
        kind: "text",
        className: "min-w-56 max-w-96",
        value: (r) => r.caseDetails ?? "",
        cell: (r) => (
          <span className="block truncate px-2" title={r.caseDetails ?? undefined}>
            {r.caseDetails}
          </span>
        ),
      });
    }
    for (const key of questionKeys) {
      cols.push({
        id: `q:${key}`,
        label: questionLabel(key),
        kind: "enum",
        className: "min-w-40 max-w-80",
        value: (r) => answer(r, key),
        cell: (r) => (
          <span className="block truncate px-2" title={answer(r, key) || undefined}>
            {answer(r, key)}
          </span>
        ),
      });
    }
    cols.push({
      id: "notes",
      label: "Notes",
      kind: "text",
      className: "min-w-72",
      value: (r) => r.notes,
      cell: (r) => (
        <TextCell
          ariaLabel="Notes"
          value={r.notes}
          onSave={(value) => {
            patch(r.id, { notes: value });
            start(async () => void (await saveInquiryNotes(r.id, value)));
          }}
        />
      ),
    });
    return cols.map((col) => ({ ...col, width: INQUIRY_WIDTHS[col.id] ?? 200 }));
  }, [questionKeys, hasFirm, hasCase, zone, patch]);

  const open = openId ? rows.find((r) => r.id === openId) ?? null : null;
  const selectedIds = [...selected].filter((id) => rows.some((r) => r.id === id));

  return (
    <>
      <Grid
        rows={rows}
        columns={columns}
        rowKey={rowKey}
        selection={selection}
        cardFields={INQUIRY_CARD_FIELDS}
        empty="No inquiries yet."
        toolbar={({ visible, filtered, clear }) => (
          <div className="flex min-h-9 flex-wrap items-center gap-2">
            {selectedIds.length > 0 && !confirmDelete ? (
              <Button type="button" variant="outline" onClick={() => setConfirmDelete(true)}>
                Delete {selectedIds.length}
              </Button>
            ) : null}
            {confirmDelete && selectedIds.length > 0 ? (
              <span className="flex items-center gap-2 rounded-xl bg-deep px-3 py-1.5 text-sm">
                Delete {selectedIds.length} {selectedIds.length === 1 ? "inquiry" : "inquiries"}?
                <Button
                  type="button"
                  disabled={deleting}
                  onClick={() =>
                    startDelete(async () => {
                      await removeInquiries(selectedIds);
                      setSelected(new Set());
                      setConfirmDelete(false);
                    })
                  }
                >
                  Delete
                </Button>
                <Button type="button" variant="outline" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </Button>
              </span>
            ) : null}
            {filtered ? (
              <Button type="button" variant="outline" onClick={clear}>
                Clear filters
              </Button>
            ) : null}
            <span className="ml-auto text-sm text-ink/60">
              {visible.length === rows.length ? `${rows.length} ${rows.length === 1 ? "row" : "rows"}` : `${visible.length} of ${rows.length}`}
            </span>
          </div>
        )}
      />
      {open ? (
        <InquiryDialog
          key={open.id}
          inquiry={open}
          zone={zone}
          onClose={() => setOpenId(null)}
          onNotes={(notes) => {
            patch(open.id, { notes });
            start(async () => void (await saveInquiryNotes(open.id, notes)));
          }}
          onStatus={(status) => {
            patch(open.id, { status: status as Inquiry["status"] });
            start(async () => void (await setInquiryStatus(open.id, status)));
          }}
          onDelete={() => {
            setOpenId(null);
            start(async () => void (await removeInquiry(open.id)));
          }}
        />
      ) : null}
    </>
  );
}

const SMS_CHIP: Record<string, (typeof CHIP)[keyof typeof CHIP]> = {
  pending: CHIP.amber,
  sending: CHIP.amber,
  first_sent: CHIP.blue,
  follow_up_sent: CHIP.purple,
  handoff: CHIP.green,
  done: CHIP.gray,
  opted_out: CHIP.dark,
  skipped: CHIP.gray,
  error: CHIP.red,
};

/** What each inquiry card shows on a phone, under the name. */
const INQUIRY_CARD_FIELDS = ["status", "date", "phone", "firm"];

const INQUIRY_WIDTHS: Record<string, number> = {
  texts: 140,
  date: 150,
  name: 200,
  phone: 150,
  email: 240,
  status: 150,
  firm: 220,
  case: 280,
  notes: 320,
};

function rowKey(r: Inquiry) {
  return r.id;
}

function InquiryDialog({
  inquiry,
  zone,
  onClose,
  onNotes,
  onStatus,
  onDelete,
}: {
  inquiry: Inquiry;
  zone: string;
  onClose: () => void;
  onNotes: (notes: string) => void;
  onStatus: (status: string) => void;
  onDelete: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const email = mailtoHref(inquiry.email);
  const phone = telHref(inquiry.phone);
  const answers = Object.entries(inquiry.formAnswers ?? {}).filter(([key]) => !META_KEY.test(key));
  return (
    <Dialog open onOpenChange={(value) => (!value ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-2xl" showCloseButton>
        <DialogHeader>
          <DialogTitle>{leadTitle(inquiry)}</DialogTitle>
          <p className="text-sm text-ink/60">{formatWhen(inquiry.createdAt, zone)}</p>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {phone ? (
            <a className="font-medium underline" href={phone}>
              {inquiry.phone}
            </a>
          ) : null}
          {email ? (
            <a className="font-medium underline" href={email}>
              {inquiry.email}
            </a>
          ) : null}
          <div className="w-40 rounded-lg border border-ink/10">
            <ChipSelect ariaLabel="Status" value={inquiry.status} options={STATUS_OPTIONS} onChange={onStatus} />
          </div>
        </div>
        {inquiry.firm || inquiry.caseDetails || answers.length ? (
          <dl className="grid gap-2 sm:grid-cols-2">
            {inquiry.firm ? <Answer label="Firm" value={inquiry.firm} /> : null}
            {inquiry.caseDetails ? <Answer label="Case" value={inquiry.caseDetails} /> : null}
            {answers.map(([key, value]) => (
              <Answer key={key} label={questionLabel(key)} value={displayValue(value)} />
            ))}
          </dl>
        ) : null}
        <TextsSection inquiry={inquiry} zone={zone} />
        <label className="grid gap-1.5 text-sm font-semibold">
          Notes
          <Textarea
            defaultValue={inquiry.notes}
            className="min-h-32 font-normal"
            onBlur={(event) => {
              if (event.target.value !== inquiry.notes) onNotes(event.target.value);
            }}
          />
        </label>
        {confirm ? (
          <div className="flex items-center gap-2">
            <Button type="button" onClick={onDelete}>
              Delete
            </Button>
            <Button type="button" variant="outline" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button type="button" variant="ghost" className="justify-self-start text-ink/60" onClick={() => setConfirm(true)}>
            Delete lead
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Answer({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-t border-ink/10 pt-2">
      <dt className="text-xs font-semibold text-ink/60">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap">{value}</dd>
    </div>
  );
}

const KIND_LABEL: Record<string, string> = {
  first: "First text",
  follow_up: "Follow up",
  reply_general: "Auto reply",
  reply_pricing: "Pricing reply",
  reply_booked: "Booked reply",
  inbound: "They replied",
  alert: "Alert to you",
};

function TextsSection({ inquiry, zone }: { inquiry: Inquiry; zone: string }) {
  const [texts, setTexts] = useState<SmsMessage[] | null>(null);
  const [state, setState] = useState(inquiry.smsState);
  const [needs, setNeeds] = useState(inquiry.smsNeedsBrighton);
  const [, start] = useTransition();
  useEffect(() => {
    let alive = true;
    loadInquiryTexts(inquiry.id).then((rows) => {
      if (alive) setTexts(rows);
    });
    return () => {
      alive = false;
    };
  }, [inquiry.id]);
  const canStop = state === "pending" || state === "first_sent" || state === "error";
  return (
    <section className="grid gap-2 border-t border-ink/10 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">Texts</h3>
        <ChipPill label={SMS_STATE_LABEL[state] ?? state} chip={SMS_CHIP[state] ?? CHIP.gray} />
        {needs ? <ChipPill label="Needs you" chip={CHIP.red} /> : null}
        {inquiry.smsNote ? <span className="text-xs text-ink/60">{inquiry.smsNote}</span> : null}
        <span className="ml-auto flex gap-2">
          {needs ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setNeeds(false);
                start(async () => void (await clearNeedsBrighton(inquiry.id)));
              }}
            >
              Mark handled
            </Button>
          ) : null}
          {canStop ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setState("done");
                start(async () => void (await stopInquiryTexts(inquiry.id)));
              }}
            >
              Stop auto texts
            </Button>
          ) : null}
        </span>
      </div>
      {texts === null ? (
        <p className="text-sm text-ink/50">Loading texts...</p>
      ) : texts.length === 0 ? (
        <p className="text-sm text-ink/50">No texts yet.</p>
      ) : (
        <ol className="grid gap-2">
          {texts.map((t) => (
            <li
              key={t.id}
              className={
                t.direction === "inbound"
                  ? "mr-8 rounded-xl bg-[#e8eaed] px-3 py-2"
                  : t.direction === "alert"
                    ? "ml-8 rounded-xl border border-dashed border-ink/20 px-3 py-2 text-ink/70"
                    : "ml-8 rounded-xl bg-[#d3e3fd] px-3 py-2"
              }
            >
              <div className="flex flex-wrap gap-x-2 text-xs font-semibold text-ink/60">
                <span>{KIND_LABEL[t.kind] ?? t.kind}</span>
                <span>{formatWhen(t.createdAt, zone)}</span>
                {t.status === "failed" ? <span className="text-[#a50e0e]">Failed: {t.error}</span> : null}
              </div>
              <p className="mt-0.5 text-sm whitespace-pre-wrap">{t.body}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

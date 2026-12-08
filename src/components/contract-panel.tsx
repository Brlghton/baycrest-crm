"use client";

import { useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import {
  refreshContract,
  saveContractDraft,
  sendContract,
  startOverContract,
  type ContractResult,
} from "@/app/contracts/actions";
import { ChipPill } from "@/components/grid/chip";
import { STAGE_CHIP } from "@/components/contract-stage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ContractDraft } from "@/db/schema";
import {
  DEFAULT_PAYMENT_LINK,
  DEFAULT_CONSULTATIONS_PER_BATCH,
  DEFAULT_PAYMENT_LINK_TOTAL,
  DEFAULT_PRICE_PER_CONSULTATION,
  STAGE_LABEL,
  clampInt,
  contractStage,
  formatUsd,
  hasBracketedBlanks,
  isEmail,
  isLive,
  totalDue,
  type DraftTerms,
} from "@/lib/contracts";
import { formatWhen } from "@/lib/dates";

type Form = Record<keyof DraftTerms, string>;

function toForm(d: ContractDraft, today: string): Form {
  return {
    firmName: d.firmName,
    firmAddress: d.firmAddress,
    state: d.state,
    signerName: d.signerName,
    signerTitle: d.signerTitle,
    signerEmail: d.signerEmail,
    signerPhone: d.signerPhone,
    effectiveDate: d.effectiveDate ?? today,
    startDate: d.startDate,
    batches: String(d.batches),
    consultationsPerBatch: String(d.consultationsPerBatch),
    pricePerConsultation: String(d.pricePerConsultation),
    callWindow: String(d.callWindow),
    callHours: d.callHours,
    paymentLink: d.paymentLink,
    exclusivityArea: d.exclusivityArea,
    specialTerms: d.specialTerms,
    qualificationCriteria: d.qualificationCriteria,
  };
}

function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`grid content-start gap-1.5 text-sm font-semibold ${wide ? "sm:col-span-2" : ""}`}>
      {label}
      {children}
      {hint ? <span className="text-xs font-normal text-ink/55">{hint}</span> : null}
    </label>
  );
}

export function ContractPanel({
  inquiryId,
  draft: initial,
  connected,
  testMode,
  today,
  zone,
}: {
  inquiryId: string;
  draft: ContractDraft;
  connected: boolean;
  testMode: boolean;
  today: string;
  zone: string;
}) {
  const [draft, setDraft] = useState(initial);
  const [form, setForm] = useState<Form>(() => toForm(initial, today));
  const [error, setError] = useState<string | null>(initial.docusealError);
  const [saved, setSaved] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [pending, start] = useTransition();
  const dirty = useRef(false);

  const stage = contractStage(draft);
  const locked = isLive(stage);
  const total = useMemo(
    () =>
      totalDue({
        batches: clampInt(form.batches, 1, 100, 1),
        consultationsPerBatch: clampInt(form.consultationsPerBatch, 1, 1000, DEFAULT_CONSULTATIONS_PER_BATCH),
        pricePerConsultation: clampInt(form.pricePerConsultation, 0, 1_000_000, DEFAULT_PRICE_PER_CONSULTATION),
      }),
    [form.batches, form.consultationsPerBatch, form.pricePerConsultation],
  );

  function apply(result: ContractResult) {
    if (result.draft) setDraft(result.draft);
    if (result.ok) {
      setError(result.draft.docusealError ?? null);
      return true;
    }
    setError(result.error);
    return false;
  }

  function set<K extends keyof Form>(key: K, value: string) {
    dirty.current = true;
    setSaved(null);
    setForm((f) => ({ ...f, [key]: value }));
  }

  function save() {
    if (locked || !dirty.current) return;
    dirty.current = false;
    const values = form;
    start(async () => {
      const result = await saveContractDraft(inquiryId, values);
      if (apply(result)) setSaved("Saved");
    });
  }

  function send() {
    setError(null);
    // Open the tab inside the click so the browser does not block it, then point it at DocuSeal.
    const tab = window.open("about:blank", "_blank");
    const values = form;
    start(async () => {
      const result = await sendContract(inquiryId, values);
      dirty.current = false;
      if (apply(result) && result.ok && result.url) {
        if (tab) tab.location.href = result.url;
        else window.location.href = result.url;
      } else {
        tab?.close();
      }
    });
  }

  function openSigning() {
    if (draft.baycrestSignUrl) window.open(draft.baycrestSignUrl, "_blank", "noopener");
  }

  function refresh() {
    start(async () => void apply(await refreshContract(inquiryId)));
  }

  function startOver() {
    setConfirmReset(false);
    start(async () => {
      const result = await startOverContract(inquiryId);
      if (apply(result) && result.ok) setForm(toForm(result.draft, today));
    });
  }

  const input = (key: keyof Form, props: Record<string, unknown> = {}) => (
    <Input
      value={form[key]}
      onChange={(e) => set(key, e.target.value)}
      onBlur={save}
      disabled={locked}
      className="font-normal"
      {...props}
    />
  );

  const missing: string[] = [];
  if (!form.paymentLink.trim()) missing.push("payment link");
  if (!form.qualificationCriteria.trim()) missing.push("qualification criteria");
  const emailOk = isEmail(form.signerEmail);
  const bracketsLeft = hasBracketedBlanks(form.qualificationCriteria);
  const linkMismatch = form.paymentLink.trim() === DEFAULT_PAYMENT_LINK && total !== DEFAULT_PAYMENT_LINK_TOTAL;

  return (
    <div className="grid gap-5">
      <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-ink/10 bg-card px-4 py-3">
        <ChipPill label={STAGE_LABEL[stage]} chip={STAGE_CHIP[stage]} />
        {draft.sentAt ? <span className="text-xs text-ink/60">Created {formatWhen(draft.sentAt, zone)}</span> : null}
        {draft.baycrestSignedAt ? (
          <span className="text-xs text-ink/60">You signed {formatWhen(draft.baycrestSignedAt, zone)}</span>
        ) : null}
        {draft.firmViewedAt ? (
          <span className="text-xs text-ink/60">Firm opened {formatWhen(draft.firmViewedAt, zone)}</span>
        ) : null}
        {draft.firmSignedAt ? (
          <span className="text-xs text-ink/60">Firm signed {formatWhen(draft.firmSignedAt, zone)}</span>
        ) : null}
        <span className="ml-auto flex flex-wrap gap-2">
          {draft.docusealSubmissionId && connected ? (
            <Button type="button" variant="outline" onClick={refresh} disabled={pending}>
              Refresh status
            </Button>
          ) : null}
          {draft.documentUrl && stage === "signed" ? (
            <a
              href={draft.documentUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-11 items-center rounded-xl border border-ink/15 px-4 text-sm font-medium"
            >
              Signed PDF
            </a>
          ) : null}
        </span>
      </section>

      {!connected ? (
        <p className="rounded-xl border border-[#e3a008]/40 bg-[#fff8e1] px-3 py-2 text-sm">
          DocuSeal not connected. The draft saves here, sending is off until the API key is added.
        </p>
      ) : testMode ? (
        <p className="rounded-xl border border-[#e3a008]/40 bg-[#fff8e1] px-3 py-2 text-sm">
          DocuSeal test mode. Contracts sent now are stamped not for production use, so do not send one to a real firm until
          the live API key is in.
        </p>
      ) : null}
      {error ? <p className="rounded-xl bg-[#fad2cf] px-3 py-2 text-sm text-[#a50e0e]">{error}</p> : null}
      {locked ? (
        <p className="text-sm text-ink/60">
          Sent to DocuSeal, so the fields are locked. Start over to change anything before the firm signs.
        </p>
      ) : null}

      <section className="grid gap-4 rounded-3xl border border-ink/10 bg-card p-5 sm:grid-cols-2">
        <h2 className="text-base font-semibold sm:col-span-2">Firm</h2>
        <Field label="Firm name">{input("firmName")}</Field>
        <Field label="State of practice">{input("state", { placeholder: "e.g. Texas" })}</Field>
        <Field label="Firm address" wide>
          {input("firmAddress", { placeholder: "Street, city, state, ZIP" })}
        </Field>
        <Field label="Signer name">{input("signerName")}</Field>
        <Field label="Signer title">{input("signerTitle", { placeholder: "e.g. Managing Partner" })}</Field>
        <Field label="Signer email" hint={form.signerEmail && !emailOk ? "Check this email" : "DocuSeal emails the contract here after you sign"}>
          {input("signerEmail", { type: "email", inputMode: "email" })}
        </Field>
        <Field label="Phone" hint="CRM only, not on the contract">
          {input("signerPhone", { type: "tel" })}
        </Field>
      </section>

      <section className="grid gap-4 rounded-3xl border border-ink/10 bg-card p-5 sm:grid-cols-2">
        <h2 className="text-base font-semibold sm:col-span-2">Terms</h2>
        <Field label="Effective date">{input("effectiveDate", { type: "date" })}</Field>
        <Field label="Number of batches">{input("batches", { inputMode: "numeric" })}</Field>
        <Field label="Qualified leads per batch (up to)">{input("consultationsPerBatch", { inputMode: "numeric" })}</Field>
        <Field label="Refund per lead not delivered (USD)" hint="$200 refunded for each qualified lead not delivered, for up to 10 leads within 60 days of cleared payment.">{input("pricePerConsultation", { inputMode: "numeric" })}</Field>
        <Field label="Call window (minutes)" hint="How long the firm has to call before our text follow up starts">
          {input("callWindow", { inputMode: "numeric" })}
        </Field>
        <Field label="Call hours" hint="Inquiries outside these hours go straight to text follow up">
          {input("callHours", { placeholder: "Blank means regular business hours" })}
        </Field>
        <Field label="Total due" hint="$6,500 USD per batch, one payment upfront, for 10 qualified leads ($650 each). $4,500 non refundable ad and setup fund plus a $2,000 fee at $200 per lead. $200 back for each lead not delivered, up to 10 within 60 days, never promised.">
          <div className="flex h-12 items-center rounded-xl border border-ink/10 bg-deep px-3 text-base font-semibold">
            {formatUsd(total)}
          </div>
        </Field>
        <Field label="Payment link" hint="TODO: the new Stripe link for $6,500 upfront for 10 qualified leads is not in yet. The default is the old $6,500 link for 5 consultations with different terms, so replace it before sending. The amount matches, so no warning shows." wide>
          {input("paymentLink", { placeholder: "Paste the payment link" })}
        </Field>
        <Field label="Exclusivity area" hint="The firm's service area" wide>
          {input("exclusivityArea", { placeholder: "e.g. Harris County, Texas" })}
        </Field>
        <Field label="Qualification criteria" hint="Schedule A. Fill in the bracketed parts for this firm." wide>
          <Textarea
            value={form.qualificationCriteria}
            onChange={(e) => set("qualificationCriteria", e.target.value)}
            onBlur={save}
            disabled={locked}
            placeholder="Type the criteria agreed on the call: case types, injury, timing, location"
            className="min-h-28 font-normal"
          />
        </Field>
        <Field label="Special terms" hint="Optional" wide>
          <Textarea
            value={form.specialTerms}
            onChange={(e) => set("specialTerms", e.target.value)}
            onBlur={save}
            disabled={locked}
            className="min-h-24 font-normal"
          />
        </Field>
      </section>

      <section className="grid gap-3 rounded-3xl border border-ink/10 bg-card p-5">
        {stage === "awaiting_baycrest" ? (
          <>
            <p className="text-sm">Your signature is next. The firm gets DocuSeal&apos;s email right after you sign.</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={openSigning} disabled={!draft.baycrestSignUrl}>
                Open my signing page
              </Button>
            </div>
          </>
        ) : stage === "sent_to_firm" || stage === "firm_opened" ? (
          <p className="text-sm">
            You signed. DocuSeal emailed {draft.signerEmail || "the firm"} and will update this page when they sign.
          </p>
        ) : stage === "signed" ? (
          <p className="text-sm">Signed by both parties.</p>
        ) : (
          <>
            {missing.length && connected ? (
              <p className="text-sm text-ink/70">
                Blank {missing.join(" and ")}. DocuSeal will ask you to fill {missing.length > 1 ? "them" : "it"} before you sign.
              </p>
            ) : null}
            {linkMismatch ? (
              <p className="text-sm text-ink/70">
                The default payment link charges {formatUsd(DEFAULT_PAYMENT_LINK_TOTAL)}, but the total due is {formatUsd(total)}. Paste a link for the right amount.
              </p>
            ) : null}
            <p className="text-sm text-ink/70">
              Contracts use DocuSeal template 7393700 (v4) for the $6,500 offer (10 qualified leads). Check its wording against the new offer before the first send.
            </p>
            {bracketsLeft ? (
              <p className="text-sm text-ink/70">
                Qualification criteria still has [bracketed] parts. Fill them in for this firm before you send.
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" onClick={send} disabled={!connected || pending || !emailOk}>
                {pending ? "Working..." : "Send for signature"}
              </Button>
              <span className="text-xs text-ink/60">
                Opens your DocuSeal signing page. The firm is emailed only after you sign.
              </span>
              {saved ? <span className="text-xs text-ink/60">{saved}</span> : null}
            </div>
          </>
        )}
        {draft.docusealSubmissionId && stage !== "signed" ? (
          confirmReset ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm">Archive this DocuSeal request and unlock the draft?</span>
              <Button type="button" variant="outline" onClick={startOver} disabled={pending}>
                Start over
              </Button>
              <Button type="button" variant="ghost" onClick={() => setConfirmReset(false)}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="ghost"
              className="justify-self-start text-ink/60"
              onClick={() => setConfirmReset(true)}
            >
              Start over
            </Button>
          )
        ) : null}
      </section>
    </div>
  );
}

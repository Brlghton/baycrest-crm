"use client";

import { startTransition, useActionState, useOptimistic, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import {
  chooseContractPlan,
  refreshContract,
  saveContractDraft,
  sendContract,
  startOverContract,
  type ContractResult,
} from "@/app/contracts/actions";
import { PlanOptions } from "@/components/plan-chooser";
import { ChipPill } from "@/components/grid/chip";
import { STAGE_CHIP } from "@/components/contract-stage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ContractDraft } from "@/db/schema";
import {
  CONTRACT_PLANS,
  DEFAULT_CONSULTATIONS_PER_BATCH,
  DEFAULT_PLAN,
  PARTIAL_FEE_PER_LEAD,
  DEFAULT_PRICE_PER_CONSULTATION,
  PLAN_NOT_READY,
  STAGE_LABEL,
  clampInt,
  contractStage,
  formatUsd,
  isEmail,
  isLive,
  isPartialPlan,
  isPlanReady,
  isUpfrontPlan,
  totalDue,
  upfrontRefundRule,
  withClientReferenceId,
  type ContractPlan,
  type DraftTerms,
} from "@/lib/contracts";
import { formatWhen } from "@/lib/dates";

type Form = Record<keyof DraftTerms, string>;

function toForm(d: ContractDraft, today: string): Form {
  const paymentLink = d.paymentLink || "";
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
    paymentLink: withClientReferenceId(paymentLink, d.id),
    exclusivityArea: d.exclusivityArea,
    specialTerms: d.specialTerms,
    qualificationCriteria: d.qualificationCriteria,
  };
}

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`grid min-w-0 content-start gap-1.5 text-sm font-medium ${wide ? "sm:col-span-2" : ""}`}>
      {label}
      {children}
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
  const [savedForm, setForm] = useState<Form>(() => toForm(initial, today));
  const [error, setError] = useState<string | null>(initial.docusealError);
  const [confirmReset, setConfirmReset] = useState(false);
  function apply(result: ContractResult) {
    if (result.draft) setDraft(result.draft);
    if (result.ok) {
      setError(result.draft.docusealError ?? null);
      return true;
    }
    setError(result.error);
    return false;
  }

  const [planUnconfirmed, setPlanUnconfirmed] = useState(false);
  const [working, start] = useTransition();
  const [selection, preview] = useOptimistic(draft.plan);
  // Queue rapid taps in order, but reflect each choice before its round trip.
  const [, persistPlan, switching] = useActionState(async (_: null, next: ContractPlan) => {
    try {
      const result = await chooseContractPlan(inquiryId, next);
      setPlanUnconfirmed(!result.ok);
      if (apply(result) && result.ok) {
        setForm(f => ({
          ...f,
          consultationsPerBatch: String(result.draft.consultationsPerBatch),
          paymentLink: withClientReferenceId(result.draft.paymentLink, result.draft.id),
        }));
      }
    } catch {
      setPlanUnconfirmed(true);
      setError("Couldn’t confirm the plan. Refresh before sending.");
    }
    return null;
  }, null);
  const pending = working || switching;
  const dirty = useRef(false);

  const stage = contractStage(draft);
  const locked = isLive(stage);
  const plan: ContractPlan = selection ?? DEFAULT_PLAN;
  const form = switching ? {
    ...savedForm,
    consultationsPerBatch: String(CONTRACT_PLANS[plan].leadsPerBatch),
    paymentLink: withClientReferenceId(CONTRACT_PLANS[plan].paymentLink, draft.id),
  } : savedForm;
  const planReady = isPlanReady(plan);
  const total = useMemo(
    () =>
      totalDue(
        {
        batches: clampInt(form.batches, 1, 100, 1),
        consultationsPerBatch: clampInt(form.consultationsPerBatch, 1, 1000, DEFAULT_CONSULTATIONS_PER_BATCH),
        pricePerConsultation: clampInt(form.pricePerConsultation, 0, 1_000_000, DEFAULT_PRICE_PER_CONSULTATION),
        },
        plan,
      ),
    [form.batches, form.consultationsPerBatch, form.pricePerConsultation, plan],
  );

  function set<K extends keyof Form>(key: K, value: string) {
    dirty.current = true;
    setForm((f) => ({ ...f, [key]: value }));
  }

  function taggedForm() {
    return { ...form, paymentLink: withClientReferenceId(form.paymentLink, draft.id) };
  }

  function save() {
    if (locked || !dirty.current) return;
    dirty.current = false;
    const values = taggedForm();
    setForm(values);
    start(async () => {
      apply(await saveContractDraft(inquiryId, values));
    });
  }

  function send() {
    setError(null);
    // Open the tab inside the click so the browser does not block it, then point it at DocuSeal.
    const tab = window.open("about:blank", "_blank");
    const values = taggedForm();
    setForm(values);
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

  function choosePlan(next: ContractPlan) {
    if ((next === selection && !planUnconfirmed) || locked || working) return;
    startTransition(() => {
      preview(next);
      persistPlan(next);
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
      disabled={locked || switching}
      className="font-normal"
      {...props}
    />
  );

  const emailOk = isEmail(form.signerEmail);

  if (!selection) {
    return (
      <>
        <PlanOptions pending={working} saving={switching} onChoose={choosePlan} />
        {error && <p role="alert" className="mt-3 text-sm text-[#a50e0e]">{error}</p>}
      </>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      {locked ? (
        <section className="contract-panel">
          <h2>Contract plan</h2>
          <p className="mt-2">{CONTRACT_PLANS[plan].label}</p>
        </section>
      ) : (
        <PlanOptions plan={plan} pending={working} saving={switching} onChoose={choosePlan} />
      )}
      {draft.paidAt && stage === "draft" ? (
        <section className="contract-panel flex flex-wrap items-center gap-2">
          <ChipPill label="Paid" chip={STAGE_CHIP.signed} />
          <span className="text-xs text-ink/60">
            Paid {formatWhen(draft.paidAt, zone)}
            {draft.paidAmountCents != null ? ` · $${(draft.paidAmountCents / 100).toLocaleString("en-US")}` : ""}
          </span>
        </section>
      ) : null}
      {stage !== "draft" ? (
        <section className="contract-panel flex flex-wrap items-center gap-2">
          <ChipPill label={STAGE_LABEL[stage]} chip={STAGE_CHIP[stage]} />
          {draft.paidAt ? <ChipPill label="Paid" chip={STAGE_CHIP.signed} /> : null}
          {draft.paidAt ? (
            <span className="text-xs text-ink/60">
              Paid {formatWhen(draft.paidAt, zone)}
              {draft.paidAmountCents != null ? ` · $${(draft.paidAmountCents / 100).toLocaleString("en-US")}` : ""}
            </span>
          ) : null}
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
      ) : null}

      {!connected ? (
        <p className="rounded-xl border border-[#e3a008]/40 bg-[#fff8e1] px-3 py-2 text-sm">
          DocuSeal not connected.
        </p>
      ) : testMode ? (
        <p className="rounded-xl border border-[#e3a008]/40 bg-[#fff8e1] px-3 py-2 text-sm">
          DocuSeal test mode.
        </p>
      ) : null}
      {!planReady && !locked ? (
        <p className="rounded-xl border border-[#e3a008]/40 bg-[#fff8e1] px-3 py-2 text-sm">{PLAN_NOT_READY}</p>
      ) : null}
      {error ? <p role="alert" className="rounded-xl bg-[#fad2cf] px-3 py-2 text-sm text-[#a50e0e]">{error}</p> : null}
      <section className="contract-panel grid gap-4 sm:grid-cols-2">
        <h2 className="sm:col-span-2">Firm details</h2>
        <Field label="Firm name">{input("firmName")}</Field>
        <Field label="State of practice">{input("state", { placeholder: "e.g. Texas" })}</Field>
        <Field label="Firm address" wide>
          {input("firmAddress", { placeholder: "Street, city, state, ZIP" })}
        </Field>
      </section>

      <section className="contract-panel grid gap-4 sm:grid-cols-2">
        <h2 className="sm:col-span-2">Signer</h2>
        <Field label="Signer name">{input("signerName")}</Field>
        <Field label="Signer title">{input("signerTitle", { placeholder: "e.g. Managing Partner" })}</Field>
        <Field label="Signer email">
          {input("signerEmail", { type: "email", inputMode: "email" })}
        </Field>
        <Field label="Phone">
          {input("signerPhone", { type: "tel" })}
        </Field>
      </section>

      <section className="contract-panel grid gap-4 sm:grid-cols-2">
        <h2 className="sm:col-span-2">Contract terms</h2>
        <Field label="Effective date">{input("effectiveDate", { type: "date" })}</Field>
        <Field label="Number of batches">{input("batches", { inputMode: "numeric" })}</Field>
        <Field label="Qualified leads per batch (up to)">{input("consultationsPerBatch", { inputMode: "numeric" })}</Field>
        {isUpfrontPlan(plan) ? (
          <Field label={"Refund if fewer than " + CONTRACT_PLANS[plan].leadsPerBatch + " leads"} wide>
            <p className="rounded-lg bg-[#f2f4f5] px-3 py-3 text-sm font-normal leading-5">{upfrontRefundRule(plan)}</p>
          </Field>
        ) : isPartialPlan(plan) ? (
          <Field label="Fee per delivered lead (USD)">
            <div className="flex h-11 items-center rounded-lg bg-[#f2f4f5] px-3 text-base font-semibold">
              {formatUsd(PARTIAL_FEE_PER_LEAD)}
            </div>
          </Field>
        ) : null}
        <Field label={isPartialPlan(plan) ? "Due at signing" : "Total due"} wide>
          <div className="flex h-11 items-center rounded-lg bg-[#f2f4f5] px-3 text-base font-semibold">
            {formatUsd(total)}
          </div>
        </Field>
        <Field label="Payment link" wide>
          <Textarea
            value={form.paymentLink}
            onChange={(e) => set("paymentLink", e.target.value)}
            onBlur={save}
            disabled={locked || switching}
            placeholder="Paste the payment link"
            className="min-h-20 break-all font-normal"
          />
        </Field>
        <Field label="Qualification criteria" wide>
          <Textarea
            value={form.qualificationCriteria}
            onChange={(e) => set("qualificationCriteria", e.target.value)}
            onBlur={save}
            disabled={locked || switching}
            placeholder="Type the criteria agreed on the call: case types, injury, timing, location"
            className="min-h-28 font-normal"
          />
        </Field>
        <Field label="Special terms" wide>
          <Textarea
            value={form.specialTerms}
            onChange={(e) => set("specialTerms", e.target.value)}
            onBlur={save}
            disabled={locked || switching}
            className="min-h-24 font-normal"
          />
        </Field>
      </section>

      <section className="grid gap-3">
        {stage === "awaiting_baycrest" ? (
          <Button type="button" className="w-full rounded-lg sm:w-auto sm:justify-self-end" onClick={openSigning} disabled={!draft.baycrestSignUrl}>
            Open my signing page
          </Button>
        ) : !locked ? (
          <Button type="button" className="w-full rounded-lg sm:w-auto sm:justify-self-end" onClick={send} disabled={!connected || pending || planUnconfirmed || !emailOk || !planReady}>
            {pending ? "Working..." : "Send for signature"}
          </Button>
        ) : null}
        {draft.docusealSubmissionId && stage !== "signed" ? (
          confirmReset ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm">Cancel this send?</span>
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

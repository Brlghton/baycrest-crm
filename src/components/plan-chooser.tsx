"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { chooseContractPlan } from "@/app/contracts/actions";
import { CONTRACT_PLANS, DEFAULT_PLAN, PARTIAL_FEE_PER_LEAD, PLAN_ORDER, formatAmount, type ContractPlan } from "@/lib/contracts";

const batchSizes = [...new Set(PLAN_ORDER.map((key) => CONTRACT_PLANS[key].leadsPerBatch))];

export function PlanOptions({ plan, pending, onChoose }: {
  plan?: ContractPlan;
  pending: boolean;
  onChoose: (key: ContractPlan) => void;
}) {
  const [initialSize, setInitialSize] = useState(CONTRACT_PLANS[DEFAULT_PLAN].leadsPerBatch);
  const current = plan && plan !== "reduced" ? CONTRACT_PLANS[plan] : null;
  const size = current?.leadsPerBatch ?? initialSize;

  function changeSize(next: typeof size) {
    if (next === size) return;
    if (!current) return setInitialSize(next);
    const match = PLAN_ORDER.find(key =>
      CONTRACT_PLANS[key].leadsPerBatch === next && CONTRACT_PLANS[key].kind === current.kind
    );
    if (match) onChoose(match);
  }

  return (
    <section className="contract-panel grid gap-3" aria-busy={pending}>
      <div className="flex items-center justify-between gap-2">
        <h2>{plan ? "Contract plan" : "Choose a plan"}</h2>
        <span className="text-[13px] text-[var(--quiet)]">USD per batch</span>
      </div>
      {plan === "reduced" && <p className="text-sm">Current plan — {CONTRACT_PLANS[plan].label}</p>}
      <div role="group" aria-label="Batch size" className="flex rounded-lg bg-[#eef1f3] p-1">
        {batchSizes.map(count => (
          <button key={count} type="button" aria-pressed={size === count} disabled={pending}
            onClick={() => changeSize(count)}
            className="min-h-10 flex-1 cursor-pointer rounded-md text-sm font-medium text-[var(--quiet)] aria-pressed:bg-[#192127] aria-pressed:text-white disabled:cursor-wait">
            {count} leads
          </button>
        ))}
      </div>
      <div role="group" aria-label="Payment plan" className="grid grid-cols-2 gap-2.5">
        {PLAN_ORDER.filter(key => CONTRACT_PLANS[key].leadsPerBatch === size).map(key => {
          const option = CONTRACT_PLANS[key];
          const selected = key === plan;
          const partial = option.kind === "partial";
          return (
            <button key={key} type="button" aria-pressed={selected} disabled={pending}
              onClick={() => onChoose(key)}
              className="flex cursor-pointer flex-col rounded-lg border border-[var(--line)] p-3 text-left hover:border-[#92a39f] aria-pressed:border-[#087653] aria-pressed:bg-[#eff9f5] aria-pressed:ring-1 aria-pressed:ring-[#087653] disabled:cursor-wait sm:p-4">
              <span className="flex w-full items-center justify-between gap-1 text-sm font-medium">
                {partial ? "Partial" : "Upfront"}
                <span aria-hidden="true" className={`grid size-4 place-items-center rounded-full ${selected ? "bg-[#087653] text-white" : "border border-[#bbc6cc]"}`}>
                  {selected && <Check size={12} strokeWidth={3} />}
                </span>
              </span>
              <strong className="mt-1 text-2xl font-semibold tracking-tight">${formatAmount(option.linkTotal)}</strong>
              <span className="text-[13px] text-[var(--quiet)]">
                {partial ? `+ $${PARTIAL_FEE_PER_LEAD} per lead` : "Full amount"}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function PlanChooser({ inquiryId }: { inquiryId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function choose(plan: ContractPlan) {
    start(async () => {
      const result = await chooseContractPlan(inquiryId, plan);
      if (result.ok) router.refresh();
      else setError(result.error);
    });
  }

  return (
    <>
      <PlanOptions pending={pending} onChoose={choose} />
      {error && <p role="alert" className="mt-3 text-sm text-[#a50e0e]">{error}</p>}
    </>
  );
}

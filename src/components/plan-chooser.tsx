"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { chooseContractPlan } from "@/app/contracts/actions";
import { CONTRACT_PLANS, type ContractPlan } from "@/lib/contracts";

export function PlanChooser({ inquiryId }: { inquiryId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {(Object.keys(CONTRACT_PLANS) as ContractPlan[]).map((plan) => (
        <button
          key={plan}
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              await chooseContractPlan(inquiryId, plan);
              router.refresh();
            })
          }
          className="rounded-3xl border border-ink/10 bg-card p-6 text-left text-lg font-semibold hover:border-ink/40 disabled:opacity-50"
        >
          {CONTRACT_PLANS[plan].label}
        </button>
      ))}
    </div>
  );
}

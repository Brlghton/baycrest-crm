"use client";

import { useState, useTransition } from "react";
import { setAutoTexting } from "@/app/inquiries/actions";
import { cn } from "@/lib/utils";

export type IntakeStatusView = {
  switchOn: boolean;
  forcedOff: boolean;
  missing: string[];
  active: boolean;
};

/** Small on/off switch for auto texting new inquiries. */
export function IntakeSwitch({ status }: { status: IntakeStatusView }) {
  const [on, setOn] = useState(status.switchOn);
  const [pending, start] = useTransition();
  const problem = status.forcedOff
    ? "Forced off by INTAKE_SMS_FORCE_OFF in Vercel."
    : on && status.missing.length
      ? `Not sending until these are set in Vercel: ${status.missing.join(", ")}.`
      : null;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Auto text new inquiries"
        disabled={pending || status.forcedOff}
        onClick={() => {
          const next = !on;
          if (next && !window.confirm("Turn on auto texting? New inquiries will get a text from your Twilio number.")) return;
          setOn(next);
          start(async () => void (await setAutoTexting(next)));
        }}
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ink/20 disabled:cursor-not-allowed disabled:opacity-50",
          on ? "bg-[#188038]" : "bg-[#c4c7c5]",
        )}
      >
        <span
          className={cn(
            "inline-block size-5 rounded-full bg-white shadow-sm transition-transform",
            on ? "translate-x-[22px]" : "translate-x-[2px]",
          )}
        />
      </button>
      <span className="font-semibold">Auto text {on ? "on" : "off"}</span>
      <span className="text-ink/60">Texts each new inquiry 30 minutes after it comes in, any time of day.</span>
      {problem ? <span className="font-medium text-[#a50e0e]">{problem}</span> : null}
    </div>
  );
}

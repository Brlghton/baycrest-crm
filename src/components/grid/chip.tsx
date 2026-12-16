"use client";

import { ChevronDown } from "lucide-react";
import { useCallback, useState } from "react";
import type { Chip } from "@/lib/colors";
import { cn } from "@/lib/utils";
import { Popover } from "./popover";

export type ChipOption = { value: string; label: string; chip: Chip };

export function ChipPill({ label, chip, className }: { label: string; chip?: Chip; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 max-w-full items-center truncate rounded-full px-2.5 text-[13px] font-medium whitespace-nowrap",
        chip?.className ?? "bg-transparent text-ink/35",
        className,
      )}
    >
      {label}
    </span>
  );
}

/** Sheets-style dropdown chip: click the cell, pick a colored option. */
export function ChipSelect({
  value,
  options,
  onChange,
  allowBlank = false,
  repeatable = false,
  ariaLabel,
  chipClassName,
}: {
  chipClassName?: string;
  value: string | null;
  options: ChipOption[];
  onChange: (value: string) => void;
  allowBlank?: boolean;
  /** Fire onChange even when the picked option is already selected (e.g. logging another dial). */
  repeatable?: boolean;
  ariaLabel: string;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const open = anchor !== null;
  const close = useCallback(() => setAnchor(null), []);
  const current = options.find((option) => option.value === value);

  return (
    <>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(event) => {
          const target = event.currentTarget;
          setAnchor((current) => (current ? null : target));
        }}
        className="group flex h-8 w-full items-center gap-1 px-1.5 text-left outline-none focus-visible:bg-canvas"
      >
        {current ? <ChipPill label={current.label} chip={current.chip} className={chipClassName} /> : <ChipPill label="" />}
        <ChevronDown className="ml-auto size-3.5 shrink-0 text-ink/30 group-hover:text-ink/70" />
      </button>
      {anchor ? (
        <Popover anchor={anchor} onClose={close} width={200}>
          <ul role="listbox" aria-label={ariaLabel} className="grid gap-0.5">
            {allowBlank ? (
              <li>
                <button
                  type="button"
                  role="option"
                  aria-selected={!current}
                  className="flex h-8 w-full items-center rounded-lg px-2 text-left text-ink/50 hover:bg-deep"
                  onClick={() => {
                    close();
                    if (value) onChange("");
                  }}
                >
                  Clear
                </button>
              </li>
            ) : null}
            {options.map((option) => (
              <li key={option.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={option.value === value}
                  className={cn(
                    "flex h-8 w-full items-center rounded-lg px-1.5 text-left hover:bg-deep",
                    option.value === value && "bg-deep",
                  )}
                  onClick={() => {
                    close();
                    if (repeatable || option.value !== value) onChange(option.value);
                  }}
                >
                  <ChipPill label={option.label} chip={option.chip} />
                </button>
              </li>
            ))}
          </ul>
        </Popover>
      ) : null}
    </>
  );
}

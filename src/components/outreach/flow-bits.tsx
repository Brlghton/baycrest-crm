"use client";

import { useMemo, useState, useTransition, type ReactNode } from "react";
import { saveFlowTemplates } from "@/app/outreach/flow-actions";
import { cn } from "@/lib/utils";
import {
  LI_DAILY_GOAL,
  LI_WEEK_GOAL,
  NOTE_LIMIT,
  sanitizeTemplates,
  type DayCount,
  type FlowTemplates,
} from "@/lib/flow";
import type { Person } from "./types";

export function usePatchedPeople(serverPeople: Person[]) {
  const [patches, setPatches] = useState<Record<string, Partial<Person>>>({});
  const [base, setBase] = useState(serverPeople);
  if (base !== serverPeople) {
    setBase(serverPeople);
    setPatches({});
  }
  const people = useMemo(
    () => serverPeople.map((person) => (patches[person.id] ? { ...person, ...patches[person.id] } : person)),
    [serverPeople, patches],
  );
  function patch(id: string, change: Partial<Person>) {
    setPatches((current) => ({ ...current, [id]: { ...current[id], ...change } }));
  }
  return { people, patch };
}

export function useTemplates(initial: FlowTemplates) {
  const [templates, setTemplates] = useState(initial);
  const [base, setBase] = useState(initial);
  const [, start] = useTransition();
  if (base !== initial) {
    setBase(initial);
    setTemplates(initial);
  }
  function edit(key: keyof FlowTemplates, value: string) {
    setTemplates((current) => ({ ...current, [key]: value }));
  }
  function save(next: FlowTemplates = templates) {
    const clean = sanitizeTemplates(next);
    setTemplates(clean);
    start(() => void saveFlowTemplates(clean));
  }
  return { templates, edit, save };
}

export function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied((current) => (current === key ? null : current)), 1200);
      return true;
    } catch {
      return false;
    }
  }
  return { copied, copy };
}

export function GoalLine({
  todayCount,
  weekCount,
  days,
  today,
  totals = true,
}: {
  todayCount: number;
  weekCount: number;
  days: DayCount[];
  today: string;
  totals?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {totals ? (
        <>
          <span className="text-sm font-semibold text-ink">
            {todayCount}/{LI_DAILY_GOAL} today
          </span>
          <span className="text-sm text-ink/70">
            {weekCount}/{LI_WEEK_GOAL} this week
          </span>
        </>
      ) : null}
      {days.map((day) => (
        <span
          key={day.iso}
          className={cn(
            "rounded-md px-1.5 py-0.5 text-xs font-medium",
            day.iso === today ? "bg-ink text-canvas" : "bg-deep text-ink/80",
          )}
        >
          {day.label} {day.count}
        </span>
      ))}
    </div>
  );
}

export function InlineField({
  value,
  onSave,
  ariaLabel,
  placeholder,
}: {
  value: string;
  onSave: (value: string) => void;
  ariaLabel: string;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setDraft(value);
  }
  return (
    <input
      value={draft}
      aria-label={ariaLabel}
      placeholder={placeholder}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (draft !== value) onSave(draft);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
      className="h-8 w-full min-w-0 rounded-md border border-ink/15 bg-canvas px-2 text-sm text-ink outline-none focus:border-ink"
    />
  );
}

const actionClass = (pressed?: boolean, warn?: boolean) =>
  cn(
    "inline-flex h-7 items-center rounded-md px-2 text-xs font-medium",
    pressed ? "bg-ink text-canvas" : "border border-ink/15 bg-canvas text-ink hover:bg-deep",
    warn && !pressed && "border-red-700 text-red-700",
  );

export function ActionBtn({
  children,
  onClick,
  pressed,
  href,
  disabled,
  warn,
  ariaLabel,
}: {
  children: ReactNode;
  onClick?: () => void;
  pressed?: boolean;
  href?: string | null;
  disabled?: boolean;
  warn?: boolean;
  ariaLabel: string;
}) {
  const className = cn(actionClass(pressed, warn), disabled && "pointer-events-none opacity-40");
  if (href && !disabled) {
    return (
      <a href={href} target="_blank" rel="noreferrer" aria-label={ariaLabel} className={className}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" aria-label={ariaLabel} aria-pressed={pressed || undefined} disabled={disabled} onClick={onClick} className={className}>
      {children}
    </button>
  );
}

export function FilterChips<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (id: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1" role="tablist">
      {options.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.id)}
            className={cn(
              "h-8 rounded-lg px-2.5 text-xs font-medium",
              active ? "bg-ink text-canvas" : "border border-ink/15 bg-card text-ink/80",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function TemplateBox({
  label,
  value,
  onChange,
  onBlur,
  rows,
  count,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  rows: number;
  count?: { current: number; max: number };
}) {
  const over = count ? count.current > count.max : false;
  return (
    <label className="grid gap-1">
      <span className="flex items-baseline justify-between gap-2 text-xs font-medium text-ink/60">
        <span>
          {label} <span className="font-normal">{`{firstName} {firm}`}</span>
        </span>
        {count ? (
          <span className={over ? "text-red-700" : undefined}>
            {count.current}/{count.max}
          </span>
        ) : null}
      </span>
      <textarea
        value={value}
        rows={rows}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        className="w-full resize-y rounded-lg border border-ink/15 bg-card px-2 py-1.5 text-sm text-ink outline-none focus:border-ink"
      />
    </label>
  );
}

export { NOTE_LIMIT };

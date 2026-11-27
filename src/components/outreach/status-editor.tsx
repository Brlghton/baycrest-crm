"use client";

import { Plus, X } from "lucide-react";
import { useState, useTransition } from "react";
import { addStatusQuick, removeStatusQuick, renameStatusQuick } from "@/app/outreach/actions";
import { statusChip } from "@/lib/colors";
import { cn } from "@/lib/utils";
import type { Status } from "./types";

export function StatusEditor({ statuses, usage }: { statuses: Status[]; usage: Map<string, number> }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  if (!open) {
    return (
      <button
        type="button"
        className="flex h-8 w-full items-center rounded-lg px-2 text-left text-sm text-ink/70 hover:bg-deep"
        onClick={() => setOpen(true)}
      >
        Edit options
      </button>
    );
  }

  return (
    <div className="grid gap-1 px-1 pb-1">
      {statuses.map((status) => {
        const used = usage.get(status.id) ?? 0;
        return (
          <div key={status.id} className="flex items-center gap-1.5">
            <span className={cn("size-2.5 shrink-0 rounded-full", statusChip(status).dot)} />
            <input
              defaultValue={status.label}
              aria-label={`Rename ${status.label}`}
              className="h-8 min-w-0 flex-1 rounded-md border border-transparent px-1.5 text-sm hover:border-ink/15 focus:border-[#1a73e8] focus:outline-none"
              onBlur={(event) => {
                const label = event.target.value.trim();
                if (label && label !== status.label) start(async () => void (await renameStatusQuick(status.id, label)));
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
            <button
              type="button"
              disabled={pending || used > 0}
              title={used > 0 ? `${used} people` : "Remove"}
              aria-label={`Remove ${status.label}`}
              className="flex size-7 items-center justify-center rounded-md text-ink/50 hover:bg-deep disabled:opacity-30"
              onClick={() =>
                start(async () => {
                  const result = await removeStatusQuick(status.id);
                  setError(result.ok ? "" : result.error);
                })
              }
            >
              <X className="size-3.5" />
            </button>
          </div>
        );
      })}
      <form
        className="flex items-center gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          const input = event.currentTarget.elements.namedItem("label") as HTMLInputElement;
          const label = input.value.trim();
          if (!label) return;
          input.value = "";
          start(async () => void (await addStatusQuick(label)));
        }}
      >
        <Plus className="ml-0.5 size-3.5 shrink-0 text-ink/50" />
        <input
          name="label"
          placeholder="Add option"
          aria-label="Add status option"
          className="h-8 min-w-0 flex-1 rounded-md border border-ink/15 px-1.5 text-sm focus:border-[#1a73e8] focus:outline-none"
        />
      </form>
      {error ? <p className="px-1 text-xs text-[#a50e0e]">{error}</p> : null}
    </div>
  );
}

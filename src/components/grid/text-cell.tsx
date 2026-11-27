"use client";

import { useState } from "react";
import { safeWebUrl } from "@/lib/links";
import { cn } from "@/lib/utils";

/** Plain text until clicked, then an input. Saves on Enter or blur, Escape cancels. */
export function TextCell({
  value,
  onSave,
  ariaLabel,
  link = false,
  className,
}: {
  value: string;
  onSave: (value: string) => void;
  ariaLabel: string;
  link?: boolean;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const href = link ? safeWebUrl(value) : null;

  if (editing) {
    return (
      <input
        autoFocus
        aria-label={ariaLabel}
        defaultValue={value}
        className="h-8 w-full min-w-0 bg-white px-2 text-sm text-ink outline-2 -outline-offset-2 outline-[#1a73e8]"
        onBlur={(event) => {
          setEditing(false);
          if (event.target.value !== value) onSave(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            event.currentTarget.value = value;
            event.currentTarget.blur();
          }
        }}
      />
    );
  }

  return (
    <div className={cn("flex h-8 items-center", className)}>
      <button
        type="button"
        aria-label={ariaLabel}
        onClick={() => setEditing(true)}
        className="h-8 min-w-0 flex-1 truncate px-2 text-left text-sm text-ink outline-none focus-visible:bg-canvas"
      >
        {value}
      </button>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className="shrink-0 pr-2 text-xs font-medium underline">
          Open
        </a>
      ) : null}
    </div>
  );
}

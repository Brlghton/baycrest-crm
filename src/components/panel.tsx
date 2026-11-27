import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Panel({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "rounded-3xl border border-ink/10 bg-card p-5 shadow-[0_8px_30px_-12px_rgba(38,41,43,0.12)]",
        className,
      )}
      {...props}
    />
  );
}

export function PageHeader({ title }: { title: string }) {
  return (
    <header className="mb-5">
      <h1 className="text-[clamp(2rem,7vw,2.75rem)] font-semibold leading-none tracking-[-0.045em]">
        {title}
      </h1>
    </header>
  );
}

export const selectClass =
  "h-12 w-full rounded-xl border border-input bg-card px-3 text-base text-ink outline-none focus-visible:border-ink focus-visible:ring-3 focus-visible:ring-ink/15";

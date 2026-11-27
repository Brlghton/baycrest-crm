"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

export function Popover({
  anchor,
  onClose,
  children,
  className,
  width = 240,
}: {
  anchor: HTMLElement;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  width?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number } | null>(null);

  const place = useCallback(() => {
    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.min(width, vw - 16);
    const left = Math.max(8, Math.min(rect.left, vw - w - 8));
    const below = vh - rect.bottom - 8;
    const above = rect.top - 8;
    const height = ref.current?.scrollHeight ?? 300;
    if (below >= Math.min(height, 320) || below >= above) {
      setPos({ top: rect.bottom + 2, left, maxHeight: Math.max(160, below) });
    } else {
      const maxHeight = Math.max(160, above);
      setPos({ top: Math.max(8, rect.top - 2 - Math.min(height, maxHeight)), left, maxHeight });
    }
  }, [anchor, width]);

  useLayoutEffect(() => {
    place();
  }, [place]);

  useEffect(() => {
    function onDown(event: PointerEvent) {
      const target = event.target as Node;
      if (ref.current?.contains(target) || anchor.contains(target)) return;
      onClose();
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    function onScroll(event: Event) {
      if (ref.current && event.target instanceof Node && ref.current.contains(event.target)) return;
      place();
    }
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
    };
  }, [anchor, onClose, place]);

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      style={{
        position: "fixed",
        top: pos?.top ?? -9999,
        left: pos?.left ?? -9999,
        width: Math.min(width, typeof window === "undefined" ? width : window.innerWidth - 16),
        maxHeight: pos?.maxHeight,
      }}
      className={cn(
        "z-[60] overflow-y-auto rounded-xl border border-ink/15 bg-white p-1.5 text-sm text-ink shadow-[0_12px_32px_-12px_rgba(38,41,43,0.35)]",
        className,
      )}
    >
      {children}
    </div>,
    document.body,
  );
}

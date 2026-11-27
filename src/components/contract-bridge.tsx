"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

export type BridgeRow = { id: string; title: string; when: string; email: string; phone: string };

type Target = { host: HTMLElement; id: string };

const HOST_ATTR = "data-contract-button";

/** Which inquiry an open inquiry dialog belongs to, from its title, date and contact links. */
function matchDialog(dialog: HTMLElement, rows: BridgeRow[]) {
  const title = dialog.querySelector('[data-slot="dialog-title"]')?.textContent?.trim() ?? "";
  if (!title) return null;
  const text = dialog.textContent ?? "";
  const hrefs = Array.from(dialog.querySelectorAll("a[href]")).map((a) => a.getAttribute("href") ?? "");
  const byTitle = rows.filter((r) => r.title === title);
  if (byTitle.length === 1) return byTitle[0];
  const pool = byTitle.length ? byTitle : rows;
  const byWhen = pool.filter((r) => r.when && text.includes(r.when));
  if (byWhen.length === 1) return byWhen[0];
  const byContact = (byWhen.length ? byWhen : pool).filter(
    (r) => (r.email && hrefs.some((h) => h.toLowerCase() === `mailto:${r.email.toLowerCase()}`)) ||
      (r.phone && hrefs.some((h) => h.startsWith("tel:") && h.replace(/\D/g, "").endsWith(r.phone.replace(/\D/g, "").slice(-10)))),
  );
  if (byContact.length >= 1 && byTitle.length) return byContact[0];
  return byWhen[0] ?? (byTitle.length ? byTitle[0] : null);
}

/**
 * Adds a Contract button to the open inquiry popup on the Inquiries page.
 * Kept outside the inquiries desk so the desk itself is untouched.
 */
export function ContractBridge({ rows }: { rows: BridgeRow[] }) {
  const [target, setTarget] = useState<Target | null>(null);

  useEffect(() => {
    let current: Target | null = null;
    function scan() {
      const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[data-slot="dialog-content"]'));
      const dialog = dialogs.find((d) => d.querySelector('[data-slot="dialog-title"]') && !d.querySelector(`[${HOST_ATTR}]`)) ??
        dialogs.find((d) => d.querySelector(`[${HOST_ATTR}]`));
      if (!dialog) {
        if (current) {
          current = null;
          setTarget(null);
        }
        return;
      }
      const row = matchDialog(dialog, rows);
      if (!row) return;
      let host = dialog.querySelector<HTMLElement>(`[${HOST_ATTR}]`);
      if (host && current && current.host === host && current.id === row.id) return;
      if (!host) {
        host = document.createElement("div");
        host.setAttribute(HOST_ATTR, "");
        const header = dialog.querySelector<HTMLElement>('[data-slot="dialog-header"]');
        if (header) {
          host.className = "pt-1";
          header.appendChild(host);
        } else {
          host.className = "absolute top-2 right-12";
          dialog.appendChild(host);
        }
      }
      current = { host, id: row.id };
      setTarget(current);
    }
    const observer = new MutationObserver(scan);
    observer.observe(document.body, { childList: true, subtree: true });
    scan();
    return () => observer.disconnect();
  }, [rows]);

  if (!target || !target.host.isConnected) return null;
  return createPortal(
    <Link
      href={`/contracts/${target.id}`}
      className="inline-flex h-8 items-center rounded-xl bg-ink px-3 text-sm font-medium text-canvas hover:bg-ink/85"
    >
      Contract
    </Link>,
    target.host,
  );
}

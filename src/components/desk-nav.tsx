"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const links = [
  { href: "/outreach", label: "LinkedIn", exact: true },
  { href: "/outreach/email", label: "Email", exact: false },
  { href: "/metrics", label: "Metrics", exact: false },
  { href: "/contracts", label: "Contracts", exact: false },
];

export function DeskNav() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-30 border-b border-ink/10 bg-canvas/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="flex w-full items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          href="/outreach"
          className="flex items-center gap-2.5 font-brand text-[15px] font-semibold tracking-[0.08em] text-ink uppercase"
        >
          <Image
            src="/brand/baycrest-mark.png"
            alt=""
            width={32}
            height={32}
            className="size-8"
            priority
          />
          Baycrest
        </Link>
        <form action={logout}>
          <Button type="submit" variant="ghost" className="h-11 px-3 text-ink/70">
            Sign out
          </Button>
        </form>
      </div>
      <nav className="grid w-full max-w-2xl grid-cols-2 gap-2 px-4 pb-3 sm:grid-cols-4 sm:px-6" aria-label="Desk">
        {links.map((link) => {
          const active = link.exact ? pathname === link.href : pathname === link.href || pathname.startsWith(`${link.href}/`);
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center justify-center rounded-xl text-sm font-medium",
                active ? "bg-ink text-canvas" : "border border-ink/10 bg-card text-ink/80",
              )}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}

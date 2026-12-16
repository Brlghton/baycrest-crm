"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileSignature, Inbox, LogOut, Mail, UserPlus } from "lucide-react";
import { logout } from "@/app/login/actions";

const links = [
  { href: "/inquiries", label: "Inbound", icon: Inbox },
  { href: "/outreach", label: "LinkedIn", icon: UserPlus },
  { href: "/outreach/email", label: "Email", icon: Mail },
  { href: "/contracts", label: "Contracts", icon: FileSignature },
];

export function DeskNav() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-30 bg-canvas/95 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="grid h-[82px] grid-cols-[1fr_auto_1fr] items-center px-2 sm:px-8">
        <Link href="/inquiries" aria-label="Baycrest home" className="flex w-fit items-center gap-2 text-xl font-semibold tracking-tight">
          <Image src="/brand/baycrest-mark.png" alt="" width={38} height={38} className="size-8 sm:size-10" priority />
          <span className="hidden sm:inline">Baycrest</span>
        </Link>
        <nav aria-label="Desk" className="flex gap-[3px] rounded-full bg-[#191919] p-[5px] text-[13px] font-medium text-white">
          {links.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={path === href || (href !== "/outreach" && path.startsWith(href + "/")) ? "page" : undefined}
              className="flex h-10 items-center gap-1.5 rounded-full px-2.5 hover:bg-white/15 aria-[current=page]:bg-white aria-[current=page]:text-ink sm:px-5">
              <Icon size={16} className="hidden sm:block" />{label}
            </Link>
          ))}
        </nav>
        <form action={logout} className="justify-self-end">
          <button aria-label="Sign out" title="Sign out" className="grid size-10 cursor-pointer place-items-center rounded-full hover:bg-deep"><LogOut size={18} /></button>
        </form>
      </div>
    </header>
  );
}

"use client";

import Image from "next/image";
import Link from "next/link";
import { LinkProgress } from "./link-progress";
import { usePathname } from "next/navigation";
import { FileSignature, Inbox, LogOut } from "lucide-react";
import { logout } from "@/app/login/actions";

const links = [
  { href: "/inquiries", label: "Inbound", icon: Inbox },
  { href: "/contracts", label: "Contracts", icon: FileSignature },
];

export function DeskNav() {
  const path = usePathname();
  return (
    <header className="desk-rail">
      <Link href="/inquiries" className="desk-logo">
        <Image src="/brand/baycrest-mark.png" alt="" width={46} height={46} priority />
        Baycrest
      </Link>
      <nav aria-label="Desk">
        {links.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={path === href || path.startsWith(href + "/") ? "page" : undefined}>
            <LinkProgress /><Icon size={21} strokeWidth={1.7} />{label}
          </Link>
        ))}
      </nav>
      <form action={logout}>
        <button title="Sign out" aria-label="Sign out"><LogOut size={20} /><span>Sign out</span></button>
      </form>
    </header>
  );
}

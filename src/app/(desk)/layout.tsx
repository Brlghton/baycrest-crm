import type { ReactNode } from "react";
import { DeskNav } from "@/components/desk-nav";
import { requireSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function DeskLayout({ children }: { children: ReactNode }) {
  await requireSession();
  return (
    <>
      <DeskNav />
      <main className="w-full flex-1 px-4 py-5 sm:px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {children}
      </main>
    </>
  );
}

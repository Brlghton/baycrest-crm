import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function LoadingContract() {
  return (
    <div className="mx-auto w-full max-w-3xl" role="status" aria-label="Loading contract">
      <Link href="/contracts" className="-mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--quiet)]">
        <ArrowLeft size={16} aria-hidden="true" /> Contracts
      </Link>
      <div className="grid gap-4 motion-safe:animate-pulse" aria-hidden="true">
        <div className="h-9 w-2/3 bg-[#e1e6e9]" />
        <div className="contract-panel h-56" />
        <div className="contract-panel h-72" />
      </div>
    </div>
  );
}

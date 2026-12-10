"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { removeFromContracts } from "@/app/contracts/actions";
import { Button } from "@/components/ui/button";

export function RemoveFromContracts({ inquiryId }: { inquiryId: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  function remove() {
    start(async () => {
      const result = await removeFromContracts(inquiryId);
      if (result.ok) router.push("/contracts");
    });
  }
  return (
    <div className="mt-6 flex flex-wrap gap-2">
      {confirming ? (
        <>
          <Button type="button" variant="outline" className="text-[#a50e0e]" onClick={remove} disabled={pending}>
            Yes, remove
          </Button>
          <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </>
      ) : (
        <Button type="button" variant="ghost" className="text-[#a50e0e]" onClick={() => setConfirming(true)}>
          Remove from Contracts
        </Button>
      )}
    </div>
  );
}

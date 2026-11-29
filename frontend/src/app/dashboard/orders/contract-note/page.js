"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Contract note removed — redirect to ledger (completed trades). */
export default function ContractNoteRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/dashboard/portfolio?tab=completed");
  }, [router]);
  return (
    <div className="flex min-h-[40vh] items-center justify-center bg-background">
      <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
    </div>
  );
}

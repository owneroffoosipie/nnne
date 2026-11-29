"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";

function OrdersRedirectInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  useEffect(() => {
    const tab = searchParams.get("tab");
    if (tab === "executed") {
      router.replace("/dashboard/portfolio?tab=completed");
    } else {
      router.replace("/dashboard/portfolio?tab=pending");
    }
  }, [router, searchParams]);

  return (
    <div className="flex min-h-[40vh] items-center justify-center bg-background">
      <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
    </div>
  );
}

export default function OrdersRedirectPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center bg-background">
          <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      }
    >
      <OrdersRedirectInner />
    </Suspense>
  );
}

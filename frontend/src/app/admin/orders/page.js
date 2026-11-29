"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function AdminOrdersRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/admin/trade-history?tab=orders");
  }, [router]);

  return null;
}

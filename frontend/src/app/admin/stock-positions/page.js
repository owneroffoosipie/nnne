"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function AdminStockPositionsPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/admin/positions?type=stock");
  }, [router]);

  return null;
}

"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function AdminOptionPositionsPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/admin/positions?type=option");
  }, [router]);

  return null;
}

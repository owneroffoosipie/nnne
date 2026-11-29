"use client";

import { Suspense } from "react";
import StaffUsersPage from "@/components/staff/StaffUsersPage";

export default function SalesUsers() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-20">
          <div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      }
    >
      <StaffUsersPage role="sales" />
    </Suspense>
  );
}

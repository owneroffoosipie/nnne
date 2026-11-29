"use client";

import AdminPendingOrdersSection from "@/components/admin/AdminPendingOrdersSection";

export default function AdminPendingOrdersPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-zinc-900 dark:text-foreground">Pending Orders</h1>
        <p className="text-sm text-zinc-500 mt-1">
          Limit, GTT, stop-loss and take-profit orders waiting to trigger across all users.
          Orders are either <strong className="text-amber-700">new position</strong> (limit entry) or <strong className="text-violet-700">SL/TP exit</strong> (closes an open position).
        </p>
      </div>
      <AdminPendingOrdersSection />
    </div>
  );
}

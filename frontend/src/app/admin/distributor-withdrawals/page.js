"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Store, Loader2, Check, X, ArrowRight } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import CsvDownloadButton from "@/components/admin/CsvDownloadButton";
import {
  AdminPageHeader, AdminFilterTabs, AdminPanel, AdminTableDesktop, AdminTableMobile,
  AdminMobileCard, AdminMobileCardHeader, AdminMobileRow, AdminMobileActions,
} from "@/components/admin/Responsive";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");
const CSV_COLUMNS = [
  { label: "Reference", value: "reference" },
  { label: "Distributor", value: "name" },
  { label: "Email", value: "email" },
  { label: "Distributor Code", value: "distributorCode" },
  { label: "Amount", value: "amount" },
  { label: "UPI ID", value: "upiId" },
  { label: "Account Name", value: "accountName" },
  { label: "Status", value: "status" },
  { label: "Created At", value: "createdAt" },
  { label: "Rejection Note", value: "rejectionNote" },
];

function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num) ? "—" : "₹" + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function DistributorWithdrawalRequestsPage() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("pending");
  const [actioning, setActioning] = useState(null);
  const [rejectModal, setRejectModal] = useState(null);
  const [rejectNote, setRejectNote] = useState("");

  const fetchRequests = () => {
    fetch(`${API_BASE}/api/admin/distributor-withdrawal-requests?status=${filter}`, {
      headers: { Authorization: `Bearer ${token()}` },
    })
      .then((r) => safeJson(r, { withdrawalRequests: [] }))
      .then((d) => setRequests(d.withdrawalRequests || []))
      .catch(() => setRequests([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setLoading(true);
    fetchRequests();
  }, [filter]);

  const handleAction = async (id, action, rejectionNote) => {
    setActioning(id);
    try {
      const res = await fetch(`${API_BASE}/api/admin/distributor-withdrawal-requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ action, rejectionNote: action === "reject" ? rejectionNote : undefined }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        alert(data.error || "Action failed");
        return;
      }
      setRejectModal(null);
      setRejectNote("");
      fetchRequests();
    } catch (e) {
      alert(e.message || "Request failed");
    } finally {
      setActioning(null);
    }
  };

  const pendingCount = filter === "pending" ? requests.length : 0;

  return (
    <div>
      <AdminPageHeader
        title="Distributor Withdrawals"
        subtitle="Approve or reject distributor wallet payouts"
        actions={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <CsvDownloadButton
              rows={requests}
              columns={CSV_COLUMNS}
              filename="distributor-withdrawals"
              className="w-full sm:w-auto"
              statusOptions={[
                { id: "", label: "All statuses" },
                { id: "pending", label: "Pending" },
                { id: "completed", label: "Completed" },
                { id: "rejected", label: "Rejected" },
              ]}
              initialStatus={filter}
              resolveRows={async ({ status, dateFrom, dateTo }) => {
                const params = new URLSearchParams({ export: "1" });
                if (status) params.set("status", status);
                if (dateFrom) params.set("from", dateFrom);
                if (dateTo) params.set("to", dateTo);
                const res = await fetch(`${API_BASE}/api/admin/distributor-withdrawal-requests?${params}`, {
                  headers: { Authorization: `Bearer ${token()}` },
                });
                const data = await safeJson(res, { withdrawalRequests: [] });
                if (!res.ok) throw new Error(data.error || "Failed to load withdrawals for export");
                return data.withdrawalRequests || [];
              }}
            />
            <Link href="/admin/distributors" className="flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 sm:w-auto">
              Distributors <ArrowRight className="size-4" />
            </Link>
          </div>
        }
      />
      <AdminFilterTabs active={filter} onChange={setFilter} items={["pending", "completed", "rejected"].map((s) => ({
        id: s, label: s.charAt(0).toUpperCase() + s.slice(1), badge: s === "pending" ? pendingCount : null,
      }))} />
      <AdminPanel>
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : requests.length === 0 ? (
          <div className="py-16 text-center text-zinc-500">
            <Store className="size-12 mx-auto mb-3 text-zinc-300" />
            <p>No {filter} distributor withdrawals</p>
          </div>
        ) : (
          <>
            <AdminTableDesktop>
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/80">
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">Ref</th>
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">Distributor</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">Amount</th>
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">UPI</th>
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">Account</th>
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">Label</th>
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">Date</th>
                    {filter === "rejected" && <th className="text-left px-4 py-3 font-semibold text-zinc-700">Note</th>}
                    {filter === "pending" && <th className="text-right px-4 py-3 font-semibold text-zinc-700">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {requests.map((r) => (
                    <tr key={r.id} className="border-b border-zinc-100 hover:bg-zinc-50/50">
                      <td className="px-4 py-3 font-mono text-zinc-700">{r.reference}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-zinc-900">{r.name || "—"}</p>
                        <p className="text-xs text-zinc-500">{r.email} · {r.distributorCode || "—"}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-zinc-900">{fmt(r.amount)}</td>
                      <td className="px-4 py-3 font-mono text-zinc-600">{r.upiId || "—"}</td>
                      <td className="px-4 py-3 text-zinc-600">{r.accountName || "—"}</td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-teal-700">
                          Dist. payout
                        </span>
                      </td>
                      <td className="px-4 py-3 text-zinc-600">
                        {r.createdAt ? new Date(r.createdAt).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" }) : "—"}
                      </td>
                      {filter === "rejected" && (
                        <td className="px-4 py-3 text-zinc-600 max-w-[160px]" title={r.rejectionNote}>{r.rejectionNote || "—"}</td>
                      )}
                      {filter === "pending" && (
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button onClick={() => handleAction(r.id, "approve")} disabled={actioning === r.id}
                              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
                              {actioning === r.id ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />} Approve
                            </button>
                            <button onClick={() => setRejectModal({ id: r.id, ref: r.reference })} disabled={actioning === r.id}
                              className="flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 disabled:opacity-50">
                              <X className="size-3.5" /> Reject
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </AdminTableDesktop>
            <AdminTableMobile>
              {requests.map((r) => (
                <AdminMobileCard key={r.id}>
                  <AdminMobileCardHeader title={r.name || "—"} subtitle={r.email} />
                  <AdminMobileRow label="Ref" value={r.reference} />
                  <AdminMobileRow label="Amount" value={fmt(r.amount)} valueClassName="font-semibold" />
                  <AdminMobileRow label="UPI" value={r.upiId || "—"} />
                  <AdminMobileRow label="Type" value="Distributor payout" />
                  {filter === "pending" && (
                    <AdminMobileActions>
                      <button onClick={() => handleAction(r.id, "approve")} disabled={actioning === r.id}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
                        <Check className="size-3.5" /> Approve
                      </button>
                      <button onClick={() => setRejectModal({ id: r.id, ref: r.reference })} disabled={actioning === r.id}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 disabled:opacity-50">
                        <X className="size-3.5" /> Reject
                      </button>
                    </AdminMobileActions>
                  )}
                </AdminMobileCard>
              ))}
            </AdminTableMobile>
          </>
        )}
      </AdminPanel>

      {rejectModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h3 className="font-semibold text-zinc-900">Reject payout {rejectModal.ref}?</h3>
            <p className="mt-2 text-sm text-zinc-500">Amount returns to the distributor wallet.</p>
            <textarea value={rejectNote} onChange={(e) => setRejectNote(e.target.value)}
              placeholder="Reason…" rows={3}
              className="mt-2 w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/50" />
            <div className="mt-4 flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
              <button onClick={() => { setRejectModal(null); setRejectNote(""); }}
                className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700">Cancel</button>
              <button onClick={() => handleAction(rejectModal.id, "reject", rejectNote)} disabled={actioning === rejectModal.id}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Confirm Reject</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

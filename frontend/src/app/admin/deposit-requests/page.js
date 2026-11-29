"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { DollarSign, Loader2, Check, X, ArrowRight } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import CsvDownloadButton from "@/components/admin/CsvDownloadButton";
import ClientIdBadge from "@/components/ClientIdBadge";
import FlaggedUserBadge from "@/components/admin/FlaggedUserBadge";
import FundingPeriodSummary from "@/components/admin/FundingPeriodSummary";
import { resolveFundingPeriodDates, todayIst } from "@/lib/fundingPeriod";
import {
  AdminPageHeader,
  AdminFilterTabs,
  AdminPanel,
  AdminTableDesktop,
  AdminTableMobile,
  AdminMobileCard,
  AdminMobileCardHeader,
  AdminMobileRow,
  AdminMobileActions,
} from "@/components/admin/Responsive";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");
const CSV_COLUMNS = [
  { label: "Reference", value: "reference" },
  { label: "User", value: "name" },
  { label: "Email", value: "email" },
  { label: "Amount", value: "amount" },
  { label: "Payment Method", value: (r) => r.paymentMethod || "upi" },
  { label: "Payment Account", value: (r) => r.paymentAccountLabel || "" },
  { label: "USDT Amount", value: (r) => (r.usdtAmount != null ? String(r.usdtAmount) : "") },
  { label: "Payment Reference", value: "paymentReference" },
  { label: "Status", value: "status" },
  { label: "Created At", value: "createdAt" },
  { label: "Processed By", value: (r) => r.completedByName || "" },
  { label: "Admin Client ID", value: (r) => r.completedByClientId || "" },
  { label: "Processed At", value: "completedAt" },
  { label: "Rejection Note", value: "rejectionNote" },
  { label: "Screenshot", value: "screenshotUrl" },
  { label: "Flagged", value: (r) => (r.ipFlagged ? "Yes" : "No") },
];

function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num) ? "—" : "₹" + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function processedByLabel(r) {
  if (!r?.completedByName) return "—";
  const role = r.completedByRole === "super_admin" ? "Super" : r.completedByRole === "admin" ? "Admin" : null;
  return role ? `${r.completedByName} (${role})` : r.completedByName;
}

export default function DepositRequestsPage() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("pending");
  const [actioning, setActioning] = useState(null);
  const [rejectModal, setRejectModal] = useState(null);
  const [rejectNote, setRejectNote] = useState("");
  const [statusCounts, setStatusCounts] = useState({ pending: 0, completed: 0, rejected: 0 });
  const [period, setPeriod] = useState("30d");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState(todayIst());
  const [periodSummary, setPeriodSummary] = useState(null);
  const [periodLabel, setPeriodLabel] = useState("Last 30 days");

  const fetchRequests = () => {
    const tok = token();
    const { from, to, label } = resolveFundingPeriodDates(period, customFrom, customTo);
    setPeriodLabel(label);
    const params = new URLSearchParams({ status: filter });
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    fetch(`${API_BASE}/api/admin/deposit-requests?${params}`, {
      headers: { Authorization: `Bearer ${tok}` },
    })
      .then((r) => safeJson(r, { depositRequests: [] }))
      .then((d) => {
        setRequests(d.depositRequests || []);
        if (d.statusCounts) setStatusCounts(d.statusCounts);
        if (d.periodSummary) setPeriodSummary(d.periodSummary);
      })
      .catch(() => setRequests([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setLoading(true);
    fetchRequests();
  }, [filter, period, customFrom, customTo]);

  const handleAction = async (id, action, rejectionNote) => {
    setActioning(id);
    try {
      const res = await fetch(`${API_BASE}/api/admin/deposit-requests/${id}`, {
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


  return (
    <div>
      <AdminPageHeader
        title="Deposit Requests"
        subtitle="Approve or reject user add-money requests"
        actions={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <CsvDownloadButton
              rows={requests}
              columns={CSV_COLUMNS}
              filename="deposit-requests"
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
                const res = await fetch(`${API_BASE}/api/admin/deposit-requests?${params}`, {
                  headers: { Authorization: `Bearer ${token()}` },
                });
                const data = await safeJson(res, { depositRequests: [] });
                if (!res.ok) throw new Error(data.error || "Failed to load deposits for export");
                return data.depositRequests || [];
              }}
            />
            <Link
              href="/admin/users"
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 sm:w-auto"
            >
              User Wallets
              <ArrowRight className="size-4" />
            </Link>
          </div>
        }
      />

      <FundingPeriodSummary
        kind="deposit"
        period={period}
        onPeriodChange={setPeriod}
        customFrom={customFrom}
        customTo={customTo}
        onCustomFromChange={setCustomFrom}
        onCustomToChange={setCustomTo}
        periodLabel={periodLabel}
        periodSummary={periodSummary}
      />

      <AdminFilterTabs
        active={filter}
        onChange={setFilter}
        items={["pending", "completed", "rejected"].map((s) => ({
          id: s,
          label: s.charAt(0).toUpperCase() + s.slice(1),
          badge: statusCounts[s] > 0 ? statusCounts[s] : null,
        }))}
      />

      <AdminPanel>
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : requests.length === 0 ? (
          <div className="py-16 text-center text-zinc-500">
            <DollarSign className="size-12 mx-auto mb-3 text-zinc-300" />
            <p>No {filter} deposit requests</p>
          </div>
        ) : (
          <>
          <AdminTableDesktop>
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/80">
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">Ref</th>
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">User</th>
                  <th className="text-right px-4 py-3 font-semibold text-zinc-700">Amount</th>
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">Method</th>
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">UTI / Ref</th>
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">Screenshot</th>
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">Date</th>
                  {filter !== "pending" && (
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">Processed by</th>
                  )}
                  {filter === "rejected" && <th className="text-left px-4 py-3 font-semibold text-zinc-700">Rejection Note</th>}
                  {filter === "pending" && (
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id} className="border-b border-zinc-100 hover:bg-zinc-50/50">
                    <td className="px-4 py-3 font-mono text-zinc-700">{r.reference}</td>
                    <td className="px-4 py-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-medium text-zinc-900 dark:text-foreground">{r.name || "—"}</p>
                          <FlaggedUserBadge flagged={r.ipFlagged} />
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">{r.email}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-zinc-900">{fmt(r.amount)}</td>
                    <td className="px-4 py-3 text-zinc-600">
                      <p className="text-xs font-medium uppercase">{r.paymentMethod || "upi"}</p>
                      {r.paymentAccountLabel && <p className="text-[11px] text-zinc-500">{r.paymentAccountLabel}</p>}
                      {r.usdtAmount != null && Number(r.usdtAmount) > 0 && (
                        <p className="text-[11px] text-emerald-700">{Number(r.usdtAmount).toFixed(4)} USDT</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-zinc-600 max-w-[120px] truncate" title={r.paymentReference}>{r.paymentReference || "—"}</td>
                    <td className="px-4 py-3">
                      {r.screenshotUrl ? (
                        <a
                          href={r.screenshotUrl.startsWith("http") ? r.screenshotUrl : `${API_BASE || ""}${r.screenshotUrl}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-medium text-primary hover:underline"
                        >
                          View
                        </a>
                      ) : (
                        <span className="text-xs text-zinc-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-zinc-600">
                      {r.createdAt ? new Date(r.createdAt).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" }) : "—"}
                    </td>
                    {filter !== "pending" && (
                      <td className="px-4 py-3">
                        {r.completedByName ? (
                          <div className="min-w-0">
                            <p className="font-medium text-zinc-800">{processedByLabel(r)}</p>
                            <ClientIdBadge clientId={r.completedByClientId} className="mt-0.5" />
                            {r.completedAt && (
                              <p className="text-[11px] text-zinc-500 mt-0.5">
                                {new Date(r.completedAt).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                    )}
                    {filter === "rejected" && (
                      <td className="px-4 py-3 text-zinc-600 max-w-[160px]" title={r.rejectionNote}>{r.rejectionNote || "—"}</td>
                    )}
                    {filter === "pending" && (
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => handleAction(r.id, "approve")}
                            disabled={actioning === r.id}
                            className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {actioning === r.id ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                            Approve
                          </button>
                          <button
                            onClick={() => setRejectModal({ id: r.id, ref: r.reference })}
                            disabled={actioning === r.id}
                            className="flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                          >
                            {actioning === r.id ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />}
                            Reject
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
                <AdminMobileCardHeader
                  title={(
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      {r.name || "—"}
                      <FlaggedUserBadge flagged={r.ipFlagged} />
                    </span>
                  )}
                  subtitle={r.email}
                />
                <AdminMobileRow label="Ref" value={r.reference} />
                <AdminMobileRow label="Amount" value={fmt(r.amount)} valueClassName="font-semibold" />
                <AdminMobileRow label="Method" value={`${(r.paymentMethod || "upi").toUpperCase()}${r.paymentAccountLabel ? ` · ${r.paymentAccountLabel}` : ""}`} />
                {r.usdtAmount != null && Number(r.usdtAmount) > 0 && (
                  <AdminMobileRow label="USDT sent" value={`${Number(r.usdtAmount).toFixed(4)} USDT`} />
                )}
                <AdminMobileRow label="UTI / Ref" value={r.paymentReference || "—"} />
                <AdminMobileRow label="Date" value={r.createdAt ? new Date(r.createdAt).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" }) : "—"} />
                {filter !== "pending" && (
                  <>
                    <AdminMobileRow label="Processed by" value={processedByLabel(r)} />
                    {r.completedByClientId && (
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="text-zinc-500">Admin ID</span>
                        <ClientIdBadge clientId={r.completedByClientId} />
                      </div>
                    )}
                  </>
                )}
                {filter === "rejected" && <AdminMobileRow label="Note" value={r.rejectionNote || "—"} />}
                {r.screenshotUrl && (
                  <a
                    href={r.screenshotUrl.startsWith("http") ? r.screenshotUrl : `${API_BASE || ""}${r.screenshotUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    View screenshot
                  </a>
                )}
                {filter === "pending" && (
                  <AdminMobileActions>
                    <button
                      onClick={() => handleAction(r.id, "approve")}
                      disabled={actioning === r.id}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {actioning === r.id ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                      Approve
                    </button>
                    <button
                      onClick={() => setRejectModal({ id: r.id, ref: r.reference })}
                      disabled={actioning === r.id}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                    >
                      <X className="size-3.5" />
                      Reject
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
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl max-h-[90vh] overflow-y-auto">
            <h3 className="font-semibold text-zinc-900">Reject deposit request {rejectModal.ref}?</h3>
            <p className="mt-2 text-sm text-zinc-500">Add a note for the user (optional):</p>
            <textarea
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="Reason for rejection..."
              rows={3}
              className="mt-2 w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/50"
            />
            <div className="mt-4 flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
              <button
                onClick={() => { setRejectModal(null); setRejectNote(""); }}
                className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
              >
                Cancel
              </button>
              <button
                onClick={() => handleAction(rejectModal.id, "reject", rejectNote)}
                disabled={actioning === rejectModal.id}
                className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {actioning === rejectModal.id && <Loader2 className="size-4 animate-spin" />}
                Confirm Reject
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

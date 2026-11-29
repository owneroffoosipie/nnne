"use client";

import { useEffect, useState } from "react";
import { IdCard, Loader2, Check, X, Image as ImageIcon } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import CsvDownloadButton from "@/components/admin/CsvDownloadButton";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");
const CSV_COLUMNS = [
  { label: "ID", value: "id" },
  { label: "User ID", value: "user_id" },
  { label: "Full Name", value: "fullName" },
  { label: "Email", value: "email" },
  { label: "Phone", value: "phone" },
  { label: "Status", value: "status" },
  { label: "Submitted At", value: "createdAt" },
];

const ImagePreview = ({ url, label }) => (
  <a href={url} target="_blank" rel="noopener noreferrer" className="block rounded-lg border border-zinc-200 overflow-hidden hover:border-primary/50">
    <div className="aspect-[4/3] bg-zinc-100 flex items-center justify-center">
      <img src={url} alt={label} className="w-full h-full object-contain" />
    </div>
    <p className="px-2 py-1 text-xs font-medium text-zinc-500 truncate">{label}</p>
  </a>
);

export default function KycRequestsPage() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("pending");
  const [actioning, setActioning] = useState(null);
  const [detailModal, setDetailModal] = useState(null);

  const fetchRequests = () => {
    const tok = token();
    fetch(`${API_BASE}/api/admin/kyc-requests?status=${filter}`, {
      headers: { Authorization: `Bearer ${tok}` },
    })
      .then((r) => safeJson(r, { kycRequests: [] }))
      .then((d) => setRequests(d.kycRequests || []))
      .catch(() => setRequests([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setLoading(true);
    fetchRequests();
  }, [filter]);

  const handleAction = async (id, action) => {
    setActioning(id);
    try {
      const res = await fetch(`${API_BASE}/api/admin/kyc-requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ action }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        alert(data.error || "Action failed");
        return;
      }
      setDetailModal(null);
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
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">KYC Requests</h1>
          <p className="text-sm text-zinc-500 mt-1">Verify user identity documents and approve KYC</p>
        </div>
        <CsvDownloadButton
          rows={requests}
          columns={CSV_COLUMNS}
          filename="kyc-requests"
          statusOptions={[
            { id: "", label: "All statuses" },
            { id: "pending", label: "Pending" },
            { id: "verified", label: "Verified" },
            { id: "rejected", label: "Rejected" },
          ]}
          initialStatus={filter}
          resolveRows={async ({ status, dateFrom, dateTo }) => {
            const params = new URLSearchParams({ export: "1" });
            if (status) params.set("status", status);
            if (dateFrom) params.set("from", dateFrom);
            if (dateTo) params.set("to", dateTo);
            const res = await fetch(`${API_BASE}/api/admin/kyc-requests?${params}`, {
              headers: { Authorization: `Bearer ${token()}` },
            });
            const data = await safeJson(res, { kycRequests: [] });
            if (!res.ok) throw new Error(data.error || "Failed to load KYC for export");
            return data.kycRequests || [];
          }}
        />
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        {["pending", "verified", "rejected"].map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              filter === s
                ? "bg-primary text-white"
                : "border border-zinc-200 text-zinc-600 hover:bg-zinc-50"
            }`}
          >
            {s.charAt(0).toUpperCase() + s.slice(1)}
            {s === "pending" && pendingCount > 0 && (
              <span className="ml-1.5 rounded-full bg-white/25 px-1.5 py-0.5 text-xs">
                {pendingCount}
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="rounded-xl bg-card border border-zinc-200 dark:border-border shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : requests.length === 0 ? (
          <div className="py-16 text-center text-zinc-500">
            <IdCard className="size-12 mx-auto mb-3 text-zinc-300" />
            <p>No {filter} KYC requests</p>
          </div>
        ) : (
          <>
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/80">
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">User</th>
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">Name</th>
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">Submitted</th>
                  {filter === "pending" && (
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id} className="border-b border-zinc-100 hover:bg-zinc-50/50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-zinc-900">{r.email || r.phone || `#${r.user_id}`}</p>
                    </td>
                    <td className="px-4 py-3 text-zinc-700">{r.fullName || "—"}</td>
                    <td className="px-4 py-3 text-zinc-500">
                      {r.createdAt ? new Date(r.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—"}
                    </td>
                    {filter === "pending" && (
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => setDetailModal(r)}
                          className="mr-2 inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                        >
                          <ImageIcon className="size-3" /> View
                        </button>
                        <button
                          onClick={() => handleAction(r.id, "approve")}
                          disabled={actioning === r.id}
                          className="mr-1 inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {actioning === r.id ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />}
                          Approve
                        </button>
                        <button
                          onClick={() => handleAction(r.id, "reject")}
                          disabled={actioning === r.id}
                          className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          {actioning === r.id ? <Loader2 className="size-3 animate-spin" /> : <X className="size-3" />}
                          Reject
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="md:hidden divide-y divide-zinc-100">
            {requests.map((r) => (
              <div key={r.id} className="p-4 space-y-3">
                <div>
                  <p className="font-semibold text-zinc-900">{r.fullName || "—"}</p>
                  <p className="text-xs text-zinc-500 break-all">{r.email || r.phone || `#${r.user_id}`}</p>
                </div>
                <p className="text-sm text-zinc-600">
                  {r.createdAt ? new Date(r.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—"}
                </p>
                {filter === "pending" && (
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => setDetailModal(r)} className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-700 min-w-[6rem]">
                      <ImageIcon className="size-3" /> View
                    </button>
                    <button onClick={() => handleAction(r.id, "approve")} disabled={actioning === r.id}
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white disabled:opacity-50 min-w-[6rem]">
                      {actioning === r.id ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />} Approve
                    </button>
                    <button onClick={() => handleAction(r.id, "reject")} disabled={actioning === r.id}
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white disabled:opacity-50 min-w-[6rem]">
                      {actioning === r.id ? <Loader2 className="size-3 animate-spin" /> : <X className="size-3" />} Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
          </>
        )}
      </div>

      {/* Detail Modal */}
      {detailModal && filter === "pending" && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4" onClick={() => setDetailModal(null)}>
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-zinc-900">KYC Documents - {detailModal.fullName}</h3>
              <button onClick={() => setDetailModal(null)} className="text-zinc-500 hover:text-zinc-700">Close</button>
            </div>
            <p className="text-sm text-zinc-500 mb-4">{detailModal.email || detailModal.phone} • {detailModal.createdAt ? new Date(detailModal.createdAt).toLocaleString() : ""}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
              <ImagePreview url={detailModal.aadhaarFrontUrl} label="Aadhaar front" />
              <ImagePreview url={detailModal.aadhaarBackUrl} label="Aadhaar back" />
              <ImagePreview url={detailModal.panUrl} label="PAN" />
              <ImagePreview url={detailModal.selfieUrl} label="Selfie" />
            </div>
            <div className="flex flex-col-reverse sm:flex-row gap-3 sm:justify-end">
              <button
                onClick={() => handleAction(detailModal.id, "reject")}
                disabled={actioning === detailModal.id}
                className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {actioning === detailModal.id ? <Loader2 className="size-4 animate-spin" /> : <X className="size-4" />}
                Reject
              </button>
              <button
                onClick={() => handleAction(detailModal.id, "approve")}
                disabled={actioning === detailModal.id}
                className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {actioning === detailModal.id ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                Approve
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

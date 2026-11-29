"use client";

import { useEffect, useState } from "react";
import {
  Plus,
  X,
  Loader2,
  Pencil,
  Ban,
  ShieldCheck,
  Store,
  RefreshCw,
  Search,
  Banknote,
  Layers,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import DistributeEarningsModal from "@/components/admin/DistributeEarningsModal";
import DistributorMarketAccessModal from "@/components/admin/DistributorMarketAccessModal";
import CsvDownloadButton from "@/components/admin/CsvDownloadButton";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");
const CSV_COLUMNS = [
  { label: "ID", value: "id" },
  { label: "Name", value: "name" },
  { label: "Email", value: "email" },
  { label: "Phone", value: "phone" },
  { label: "Code", value: "code" },
  { label: "Earning Model", value: "brokerageMode" },
  { label: "Earning Value", value: "brokerageValue" },
  { label: "Locked Balance", value: "lockedBalance" },
  { label: "Wallet Balance", value: "walletBalance" },
  { label: "Users", value: (row) => row.userCount ?? row.usersCount },
  { label: "Status", value: "status" },
  { label: "Created At", value: (row) => row.createdAt ?? row.created_at },
];

const STATUS_STYLES = {
  active: "bg-emerald-100 text-emerald-700",
  inactive: "bg-zinc-200 text-zinc-600",
};

function DistributorModal({ onClose, onSaved, distributor }) {
  const isEdit = !!distributor;
  const [name, setName] = useState(distributor?.name || "");
  const [email, setEmail] = useState(distributor?.email || "");
  const [phone, setPhone] = useState(distributor?.phone || "");
  const [code, setCode] = useState(distributor?.code || "");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState(distributor?.status || "active");
  const [brokerageMode, setBrokerageMode] = useState(distributor?.brokerageMode || "none");
  const [brokerageValue, setBrokerageValue] = useState(
    distributor?.brokerageValue != null ? String(distributor.brokerageValue) : "0"
  );
  const [brokerQrPermissionEnabled, setBrokerQrPermissionEnabled] = useState(
    !!distributor?.brokerQrPermissionEnabled
  );
  const [brokerQrForceAdmin, setBrokerQrForceAdmin] = useState(!!distributor?.brokerQrForceAdmin);
  const [clearBrokerQr, setClearBrokerQr] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setName(distributor?.name || "");
    setEmail(distributor?.email || "");
    setPhone(distributor?.phone || "");
    setCode(distributor?.code || "");
    setPassword("");
    setStatus(distributor?.status || "active");
    setBrokerageMode(distributor?.brokerageMode || "none");
    setBrokerageValue(distributor?.brokerageValue != null ? String(distributor.brokerageValue) : "0");
    setBrokerQrPermissionEnabled(!!distributor?.brokerQrPermissionEnabled);
    setBrokerQrForceAdmin(!!distributor?.brokerQrForceAdmin);
    setClearBrokerQr(false);
    setError("");
  }, [distributor?.id]);

  const handleSave = async () => {
    const nameVal = String(name || "").trim();
    const emailVal = String(email || "").trim();
    const codeVal = String(code || "").trim().toUpperCase();
    if (!nameVal) {
      setError("Name is required");
      return;
    }
    if (!emailVal) {
      setError("Email is required");
      return;
    }
    if (!codeVal || codeVal.length < 3) {
      setError("Distributor code must be at least 3 characters");
      return;
    }
    if (!isEdit && (!password || password.length < 6)) {
      setError("Password must be at least 6 characters");
      return;
    }
    if (isEdit && password && password.length < 6) {
      setError("New password must be at least 6 characters");
      return;
    }
    const brokVal = Number(brokerageValue);
    if (!Number.isFinite(brokVal) || brokVal < 0) {
      setError("Invalid rate value");
      return;
    }
    if ((brokerageMode === "share" || brokerageMode === "loss_share") && brokVal > 100) {
      setError("Share percent cannot exceed 100%");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const url = isEdit
        ? `${API_BASE}/api/admin/distributors/${distributor.id}`
        : `${API_BASE}/api/admin/distributors`;
      const body = {
        name: nameVal,
        email: emailVal,
        phone: phone || null,
        code: codeVal,
        brokerageMode,
        brokerageValue: brokVal,
      };
      if (!isEdit || password) body.password = password;
      if (isEdit) {
        body.status = status;
        body.brokerQrPermissionEnabled = brokerQrPermissionEnabled;
        body.brokerQrForceAdmin = brokerQrForceAdmin;
        if (clearBrokerQr) body.clearBrokerQr = true;
      }

      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify(body),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        setError(data.error || "Save failed");
        return;
      }
      onSaved(data.distributor, isEdit);
    } catch {
      setError("Network error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-100 px-6 py-4">
          <h2 className="text-base font-bold text-zinc-900">
            {isEdit ? "Edit distributor" : "Add distributor"}
          </h2>
          <button onClick={onClose} className="flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100">
            <X className="size-5" />
          </button>
        </div>
        <div className="px-6 py-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</div>
          )}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Phone</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Optional"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Distributor code</label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="e.g. DIST001"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm font-mono uppercase outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
            <p className="mt-1 text-xs text-zinc-500">Users enter this code at signup (instead of a referral code) to link to this distributor.</p>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">
              {isEdit ? "New password (optional)" : "Password"}
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isEdit ? "Leave blank to keep current" : "Min 6 characters"}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
          </div>
          {isEdit && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          )}

          {isEdit && (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wide text-zinc-600">Payment QR permission</p>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={brokerQrPermissionEnabled}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setBrokerQrPermissionEnabled(on);
                    if (!on) setBrokerQrForceAdmin(false);
                  }}
                  className="mt-1 rounded accent-primary"
                />
                <span>
                  <span className="block text-sm font-semibold text-zinc-800">Allow custom payment QR</span>
                  <span className="text-xs text-zinc-500">
                    Broker can upload/update UPI/QR for users who signed up with their referral link.
                    Unauthorized brokers cannot access QR management APIs.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={brokerQrForceAdmin}
                  disabled={!brokerQrPermissionEnabled}
                  onChange={(e) => setBrokerQrForceAdmin(e.target.checked)}
                  className="mt-1 rounded accent-primary disabled:opacity-40"
                />
                <span>
                  <span className="block text-sm font-semibold text-zinc-800">
                    Force Admin default QR for this broker
                  </span>
                  <span className="text-xs text-zinc-500">
                    Override this distributor’s QR immediately. Referred users see Admin payment QR only.
                    Broker keeps upload permission but cannot go live until this is off.
                    Global force-all is under Settings → Payments.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearBrokerQr}
                  onChange={(e) => setClearBrokerQr(e.target.checked)}
                  className="mt-1 rounded accent-primary"
                />
                <span>
                  <span className="block text-sm font-semibold text-zinc-800">Clear stored broker QR / UPI</span>
                  <span className="text-xs text-zinc-500">
                    Deletes this broker’s uploaded QR image and UPI from the account (Admin default remains).
                  </span>
                </span>
              </label>
              {distributor?.brokerQrConfigured ? (
                <p className="text-xs text-zinc-500">
                  QR status:{" "}
                  <span
                    className={`font-semibold ${
                      distributor.brokerQrForceAdmin
                        ? "text-sky-700"
                        : distributor.brokerQrActive
                          ? "text-emerald-600"
                          : "text-amber-600"
                    }`}
                  >
                    {distributor.brokerQrForceAdmin
                      ? "Admin override active"
                      : distributor.brokerQrActive
                        ? "Active for referred users"
                        : "Configured but not live"}
                  </span>
                  {distributor.brokerUpiId ? ` · ${distributor.brokerUpiId}` : ""}
                </p>
              ) : (
                <p className="text-xs text-zinc-400">Broker has not uploaded a QR yet.</p>
              )}
            </div>
          )}

          <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 space-y-3">
            <p className="text-xs font-bold uppercase tracking-wide text-zinc-600">Earning model</p>
            <p className="text-xs text-zinc-500">
              Payouts are calculated and released by admin in batches (not credited instantly on trades).
            </p>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-500">Type</label>
              <select
                value={brokerageMode}
                onChange={(e) => setBrokerageMode(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary"
              >
                <option value="none">Disabled</option>
                <option value="share">Brokerage share (% of user brokerage)</option>
                <option value="loss_share">Loss share (% of user booked losses)</option>
              </select>
            </div>
            {brokerageMode !== "none" && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-500">
                  {brokerageMode === "loss_share" ? "Loss share (%)" : "Brokerage share (%)"}
                </label>
                <input
                  type="number"
                  min="0"
                  max={100}
                  step="0.01"
                  value={brokerageValue}
                  onChange={(e) => setBrokerageValue(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary"
                />
                <p className="mt-1 text-xs text-zinc-500">
                  {brokerageMode === "loss_share"
                    ? "Admin releases a % of linked users' booked losses for the selected period."
                    : "Admin releases a % of linked users' brokerage for the selected period."}
                </p>
              </div>
            )}
          </div>

          {isEdit && distributor?.walletBalance != null && (
            <p className="text-sm text-zinc-600">
              Earnings wallet: <strong className="tabular-nums">₹{Number(distributor.walletBalance).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong>
            </p>
          )}
        </div>
        <div className="flex gap-3 border-t border-zinc-100 px-6 py-4">
          <button onClick={onClose} className="flex-1 rounded-lg border border-zinc-200 py-2.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50">
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {isEdit ? "Save changes" : "Create distributor"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AdminDistributorsPage() {
  const [distributors, setDistributors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(null);
  const [marketAccessFor, setMarketAccessFor] = useState(null);
  const [distributeOpen, setDistributeOpen] = useState(false);
  const [tab, setTab] = useState("loss_share"); // loss_share | share | all
  const [selectedIds, setSelectedIds] = useState([]);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/admin/distributors`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Failed to load distributors");
      setDistributors(data.distributors || []);
    } catch (err) {
      setError(err.message || "Failed to load distributors");
      setDistributors([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSaved = (dist, isEdit) => {
    if (isEdit) {
      setDistributors((prev) => prev.map((d) => (d.id === dist.id ? { ...d, ...dist } : d)));
    } else {
      setDistributors((prev) => [dist, ...prev]);
    }
    setModal(null);
  };

  const deactivate = async (id) => {
    if (!confirm("Deactivate this distributor? They will not be able to log in.")) return;
    try {
      const res = await fetch(`${API_BASE}/api/admin/distributors/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Failed to deactivate");
      setDistributors((prev) => prev.map((d) => (d.id === id ? { ...d, status: "inactive" } : d)));
    } catch (err) {
      alert(err.message || "Failed to deactivate");
    }
  };

  const patchQrControls = async (id, body) => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/distributors/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token()}`,
        },
        body: JSON.stringify(body),
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Failed to update QR settings");
      if (data.distributor) {
        setDistributors((prev) =>
          prev.map((d) => (d.id === id ? { ...d, ...data.distributor } : d))
        );
      }
    } catch (err) {
      alert(err.message || "Failed to update QR settings");
      load();
    }
  };

  const term = search.trim().toLowerCase();
  const filtered = distributors.filter((d) => {
    if (tab === "loss_share" && d.brokerageMode !== "loss_share") return false;
    if (tab === "share" && d.brokerageMode !== "share") return false;
    if (!term) return true;
    return (
      d.name?.toLowerCase().includes(term) ||
      d.email?.toLowerCase().includes(term) ||
      d.code?.toLowerCase().includes(term) ||
      d.phone?.includes(term)
    );
  });

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectAllFiltered = () => {
    setSelectedIds(filtered.map((d) => d.id));
  };

  const openDistribute = () => {
    setDistributeOpen(true);
  };

  const payoutTypeForTab = tab === "share" ? "brokerage_share" : "loss_share";

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">Manage Distributors</h1>
          <p className="text-sm text-zinc-500 mt-1">Accounts, earning models, and batch payout release</p>
        </div>
        <div className="flex items-center gap-2">
          <CsvDownloadButton
            rows={filtered}
            columns={CSV_COLUMNS}
            filename="distributors"
            statusOptions={[
              { id: "", label: "All statuses" },
              { id: "active", label: "Active" },
              { id: "inactive", label: "Inactive" },
            ]}
            getDate={(row) => row.createdAt ?? row.created_at}
            resolveRows={async () => distributors}
          />
          <button
            onClick={openDistribute}
            className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-100"
          >
            <Banknote className="size-4" />
            Distribute money
            {selectedIds.length > 0 ? ` (${selectedIds.length})` : ""}
          </button>
          <button
            onClick={load}
            disabled={loading}
            className="flex items-center gap-2 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            onClick={() => setModal({ mode: "create" })}
            className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:opacity-90"
          >
            <Plus className="size-4" />
            Add distributor
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {[
          { id: "loss_share", label: "Loss sharing" },
          { id: "share", label: "Brokerage sharing" },
          { id: "all", label: "All" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              setSelectedIds([]);
            }}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
              tab === t.id
                ? "bg-primary text-white"
                : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
            }`}
          >
            {t.label}
            <span className="ml-1.5 text-[11px] opacity-80">
              (
              {distributors.filter((d) =>
                t.id === "all" ? true : d.brokerageMode === t.id
              ).length}
              )
            </span>
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative max-w-md flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-zinc-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, code…"
            className="w-full rounded-lg border border-zinc-200 pl-9 pr-3 py-2 text-sm outline-none focus:border-primary"
          />
        </div>
        {tab !== "all" && filtered.length > 0 && (
          <button
            type="button"
            onClick={selectAllFiltered}
            className="text-xs font-semibold text-primary hover:underline"
          >
            Select all on this tab
          </button>
        )}
        {selectedIds.length > 0 && (
          <button
            type="button"
            onClick={() => setSelectedIds([])}
            className="text-xs font-medium text-zinc-500 hover:underline"
          >
            Clear selection
          </button>
        )}
      </div>

      <div className="rounded-xl border border-zinc-200 bg-card shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-16">
            <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-zinc-500">
            <Store className="size-12 mx-auto mb-3 text-zinc-300" />
            <p>No distributors in this tab</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/80">
                  <th className="px-3 py-3 w-10" />
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">Name</th>
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">Code</th>
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">Earning model</th>
                  <th className="text-right px-4 py-3 font-semibold text-zinc-700">Locked</th>
                  <th className="text-right px-4 py-3 font-semibold text-zinc-700">Wallet</th>
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">Last loss-share</th>
                  <th className="text-center px-4 py-3 font-semibold text-zinc-700">Users</th>
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">Status</th>
                  <th className="text-right px-4 py-3 font-semibold text-zinc-700">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((d) => (
                  <tr key={d.id} className="border-b border-zinc-100 hover:bg-zinc-50/50">
                    <td className="px-3 py-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(d.id)}
                        onChange={() => toggleSelect(d.id)}
                        className="rounded border-zinc-300"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-zinc-900">{d.name}</p>
                      <p className="text-xs text-zinc-500">{d.email}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-primary">{d.code}</td>
                    <td className="px-4 py-3 text-xs text-zinc-600">
                      {d.brokerageMode === "loss_share"
                        ? `Loss share ${Number(d.brokerageValue || 0)}%`
                        : d.brokerageMode === "share"
                          ? `Brokerage share ${Number(d.brokerageValue || 0)}%`
                          : "—"}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-amber-700">
                      {d.brokerageMode === "share"
                        ? `₹${Number(d.lockedBrokerageBalance || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-zinc-800">
                      ₹{Number(d.walletBalance || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-500">
                      {d.brokerageMode === "loss_share"
                        ? d.lastLossShareAt
                          ? String(d.lastLossShareAt).replace("T", " ").slice(0, 16)
                          : "Never"
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums">{d.userCount ?? 0}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <span className={`w-fit rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLES[d.status] || ""}`}>
                          {d.status}
                        </span>
                        <span
                          className={`w-fit rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            d.brokerQrForceAdmin
                              ? "bg-sky-100 text-sky-700"
                              : d.brokerQrActive
                                ? "bg-emerald-100 text-emerald-700"
                                : d.brokerQrPermissionEnabled
                                  ? "bg-amber-100 text-amber-700"
                                  : "bg-zinc-100 text-zinc-500"
                          }`}
                        >
                          {d.brokerQrForceAdmin
                            ? "Admin QR forced"
                            : d.brokerQrActive
                              ? "QR live"
                              : d.brokerQrPermissionEnabled
                                ? "QR allowed"
                                : "QR locked"}
                        </span>
                        <label
                          className="mt-0.5 inline-flex items-center gap-1.5 text-[10px] text-zinc-500 cursor-pointer"
                          title="Allow this distributor to upload/manage payment QR"
                        >
                          <input
                            type="checkbox"
                            checked={!!d.brokerQrPermissionEnabled}
                            onChange={(e) =>
                              patchQrControls(d.id, {
                                brokerQrPermissionEnabled: e.target.checked,
                                ...(e.target.checked ? {} : { brokerQrForceAdmin: false }),
                              })
                            }
                            className="rounded accent-primary"
                          />
                          QR permission
                        </label>
                        {d.brokerQrPermissionEnabled ? (
                          <label
                            className="inline-flex items-center gap-1.5 text-[10px] text-zinc-500 cursor-pointer"
                            title="Force Admin default QR for this broker's referred users"
                          >
                            <input
                              type="checkbox"
                              checked={!!d.brokerQrForceAdmin}
                              onChange={(e) =>
                                patchQrControls(d.id, { brokerQrForceAdmin: e.target.checked })
                              }
                              className="rounded accent-primary"
                            />
                            Force Admin QR
                          </label>
                        ) : null}
                        <span
                          className={`w-fit rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            d.marketAccessRestricted
                              ? "bg-sky-100 text-sky-700"
                              : "bg-zinc-100 text-zinc-500"
                          }`}
                        >
                          {d.marketAccessRestricted
                            ? `Markets ${d.marketAccessCount ?? "on"}`
                            : "All markets"}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <button
                          onClick={() => setMarketAccessFor(d)}
                          className="flex size-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-primary"
                          title="Market access"
                        >
                          <Layers className="size-4" />
                        </button>
                        <button
                          onClick={() => setModal({ mode: "edit", distributor: d })}
                          className="flex size-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-primary"
                          title="Edit"
                        >
                          <Pencil className="size-4" />
                        </button>
                        {d.status === "active" && (
                          <button
                            onClick={() => deactivate(d.id)}
                            className="flex size-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-red-50 hover:text-red-600"
                            title="Deactivate"
                          >
                            <Ban className="size-4" />
                          </button>
                        )}
                        {d.status === "inactive" && (
                          <button
                            onClick={() => setModal({ mode: "edit", distributor: d })}
                            className="flex size-8 items-center justify-center rounded-lg text-emerald-600 hover:bg-emerald-50"
                            title="Reactivate via edit"
                          >
                            <ShieldCheck className="size-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="mt-4 text-xs text-zinc-500">
        Distributors log in at <code className="rounded bg-zinc-100 px-1">/distributor/login</code>
      </p>

      {distributeOpen && (
        <DistributeEarningsModal
          token={token()}
          initialPayoutType={payoutTypeForTab}
          preselectedIds={selectedIds.length ? selectedIds : null}
          onClose={() => setDistributeOpen(false)}
          onReleased={() => {
            setSelectedIds([]);
            load();
          }}
        />
      )}

      {modal && (
        <DistributorModal
          distributor={modal.mode === "edit" ? modal.distributor : null}
          onClose={() => setModal(null)}
          onSaved={handleSaved}
        />
      )}

      {marketAccessFor && (
        <DistributorMarketAccessModal
          distributor={marketAccessFor}
          token={token()}
          onClose={() => setMarketAccessFor(null)}
          onSaved={(marketAccess) => {
            if (!marketAccess) return;
            setDistributors((prev) =>
              prev.map((d) =>
                d.id === marketAccessFor.id
                  ? {
                      ...d,
                      marketAccessRestricted: !!marketAccess.restricted,
                      marketAccessCount: (marketAccess.markets || []).filter((m) => m.segmentEnabled)
                        .length,
                    }
                  : d
              )
            );
          }}
        />
      )}
    </div>
  );
}

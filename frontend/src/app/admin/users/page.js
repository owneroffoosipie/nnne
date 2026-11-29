"use client";

import { useEffect, useState, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Search, Check, X, RefreshCw,
  Pencil, Save, ShieldCheck, BadgeCheck, Sliders, Flag, ShieldOff,
  ChevronDown, ChevronRight, Users, UserCog, FileText, LogIn, Plus,
  History, Briefcase, ArrowDownToLine, LogOut, Smartphone, MapPin, PauseCircle,
} from "lucide-react";
import OnlineDot, { formatLastSeen } from "@/components/OnlineDot";
import AdminBalanceAdjustment from "@/components/admin/AdminBalanceAdjustment";
import AdminBonusAdjustment from "@/components/admin/AdminBonusAdjustment";
import AdminMarginAdjustment from "@/components/admin/AdminMarginAdjustment";
import AdminBrokerageEditor from "@/components/admin/AdminBrokerageEditor";
import AccountStatusConfirmModal from "@/components/admin/AccountStatusConfirmModal";
import CsvDownloadButton from "@/components/admin/CsvDownloadButton";
import AssignStaffPicker from "@/components/admin/AssignStaffPicker";
import SalesVisibilityToggle from "@/components/admin/SalesVisibilityToggle";
import { startImpersonation } from "@/lib/impersonation";
import { safeJson } from "@/lib/safeJson";
import ClientIdBadge from "@/components/ClientIdBadge";
import { formatRegisteredAt } from "@/lib/formatDateTime";
import { STATUS_LABELS, STATUS_STYLES } from "@/lib/userAccountStatus";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

const IP_GROUP_HEADER =
  "bg-orange-50/90 hover:bg-orange-100 dark:bg-orange-950/25 dark:hover:bg-orange-950/40 border-y border-orange-200/80 dark:border-orange-900/50";

const ACTION_BTN = {
  approve:
    "bg-emerald-50 text-emerald-600 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950/70",
  reject:
    "bg-red-50 text-red-500 hover:bg-red-100 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950/70",
  flag:
    "bg-orange-50 text-orange-600 hover:bg-orange-100 dark:bg-orange-950/50 dark:text-orange-300 dark:hover:bg-orange-950/70",
  exempt:
    "bg-violet-50 text-violet-600 hover:bg-violet-100 dark:bg-violet-950/50 dark:text-violet-300 dark:hover:bg-violet-950/70",
  kick:
    "bg-rose-50 text-rose-600 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-950/70",
};

function formatUserLocation(user) {
  if (!user) return null;
  const city = (user.signupCity || user.signup_city || "").trim();
  const state = (user.signupState || user.signup_state || "").trim();
  if (city && state) return `${city}, ${state}`;
  return city || state || null;
}

function IpMatchRow({ label, value, matched }) {
  if (!value) {
    return (
      <p className="text-[10px] text-zinc-400">
        <span className="font-semibold uppercase tracking-wide text-zinc-400">{label}:</span>{" "}
        not recorded
      </p>
    );
  }
  return (
    <p className={`font-mono text-[10px] ${matched ? "rounded bg-orange-100 px-1 py-0.5 font-semibold text-orange-800 dark:bg-orange-950/60 dark:text-orange-200" : "text-zinc-500 dark:text-zinc-400"}`}>
      <span className="font-sans font-semibold uppercase tracking-wide opacity-70">{label}:</span>{" "}
      {value}
      {matched ? <span className="ml-1 font-sans text-[9px] font-bold uppercase">match</span> : null}
    </p>
  );
}

const STATUS_TABS = [
  { id: "", label: "All", countKey: "totalUsers" },
  { id: "approved", label: "Approved", countKey: "approved" },
  { id: "pending", label: "Pending", countKey: "pending" },
  { id: "rejected", label: "Rejected", countKey: "rejected" },
  { id: "suspended", label: "Suspended", countKey: "suspended" },
  { id: "flagged", label: "Flagged", countKey: "flagged" },
];

const ROLE_TABS = [
  { id: "", label: "All roles" },
  { id: "user", label: "Clients" },
  { id: "admin", label: "Admins" },
  { id: "super_admin", label: "Super admins" },
  { id: "sales", label: "Sales" },
  { id: "rm", label: "RM" },
  { id: "distributor", label: "Distributors" },
];

function roleBadgeClass(role) {
  if (role === "super_admin") return "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300";
  if (role === "admin") return "bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300";
  if (role === "sales") return "bg-teal-100 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300";
  if (role === "rm") return "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300";
  if (role === "distributor") return "bg-violet-100 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300";
  return "bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400";
}

const WALLET_FIELDS = [
  { key: "referral_wallet_balance", label: "Referral Wallet", kind: "decimal" },
  { key: "bonus_usage_percent", label: "Bonus usage %", kind: "decimal", hint: "Blank = global. Max % of order from bonus (e.g. 5)" },
  { key: "loss_limit_percent", label: "Max open loss % of wallet", kind: "decimal", hint: "Blank = global. 70 = act at 70% wallet loss" },
  { key: "policy_profit_exit_hold_minutes", label: "Exit Hold (min)", kind: "int", hint: "Blank = global default" },
  { key: "policy_profit_sl_tp_hold_minutes", label: "SL/TP Hold (min)", kind: "int", hint: "Blank = global default" },
];

const DISPLAY_COLUMNS = [
  { key: "main_wallet_balance", label: "Main Balance" },
  { key: "margin_available", label: "Margin Available" },
  { key: "margin_used", label: "Margin Used" },
  { key: "loss_limit_percent", label: "Max loss %" },
  { key: "lossLimit", label: "Effective Liq. %" },
];

const TABLE_COL_COUNT = 3 + 1 + DISPLAY_COLUMNS.length + 1;
const USER_CSV_COLUMNS = [
  { label: "ID", value: "id" },
  { label: "Name", value: "name" },
  { label: "Email", value: "email" },
  { label: "Phone", value: "phone" },
  { label: "Role", value: "role" },
  { label: "Status", value: "status" },
  { label: "Online", value: (user) => (user.isOnline ? "Yes" : "No") },
  { label: "KYC Status", value: (user) => user.kycStatus ?? user.kyc_status },
  { label: "City", value: (user) => user.signupCity ?? user.signup_city },
  { label: "State", value: (user) => user.signupState ?? user.signup_state },
  { label: "Last IP", value: (user) => user.lastIp ?? user.last_ip },
  { label: "Main Balance", value: "main_wallet_balance" },
  { label: "Margin Available", value: "margin_available" },
  { label: "Margin Used", value: "margin_used" },
  { label: "Referral Wallet", value: "referral_wallet_balance" },
  { label: "Created At", value: (user) => user.createdAt ?? user.created_at },
  { label: "Demo", value: (user) => (user.isDemo ? "Yes" : "No") },
];

function fmt(n) {
  return Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function displayWalletCell(user, key) {
  if (key === "loss_limit_percent") {
    if (user[key] != null && user[key] !== "") return `${user[key]}%`;
    if (user.effectiveLossLimitPercent > 0) return `${user.effectiveLossLimitPercent}% (global)`;
    return "Disabled";
  }
  if (key === "lossLimit") {
    const pct = Number(user.effectiveLossLimitPercent) || 0;
    return pct > 0 ? `${pct}% of wallet` : "Disabled";
  }
  if (key === "margin_available" || key === "margin_used") {
    return `₹${fmt(user[key] ?? 0)}`;
  }
  return `₹${fmt(user[key])}`;
}

function walletFieldValue(user, key) {
  if (key === "policy_profit_exit_hold_minutes") return user.policyProfitExitHoldMinutes;
  if (key === "policy_profit_sl_tp_hold_minutes") return user.policyProfitSlTpHoldMinutes;
  return user[key];
}

function serializeWalletField(key, value, kind) {
  if (value === "") return null;
  if (kind === "int") return Math.floor(Number(value) || 0);
  return parseFloat(value);
}

/* ── Create client modal ─────────────────────────────────── */
function CreateUserModal({ token, onClose, onCreated }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [role, setRole] = useState("user");
  const [status, setStatus] = useState("approved");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleCreate = async (e) => {
    e.preventDefault();
    const nameVal = name.trim();
    const emailVal = email.trim();
    const phoneVal = phone.trim();
    if (!nameVal) {
      setError("Name is required");
      return;
    }
    if (!emailVal) {
      setError("Email is required");
      return;
    }
    if (!phoneVal || phoneVal.replace(/\D/g, "").replace(/^91/, "").length !== 10) {
      setError("Enter a valid 10-digit mobile number");
      return;
    }
    if (!password || password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/admin/users`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: nameVal,
          email: emailVal,
          phone: phoneVal,
          password,
          inviteCode: inviteCode.trim() || undefined,
          role,
          status,
        }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        setError(data.error || "Failed to create user");
        return;
      }
      onCreated(data.user);
    } catch {
      setError("Network error");
    } finally {
      setSaving(false);
    }
  };

  const fieldClass =
    "mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 dark:border-border dark:bg-zinc-900/80 dark:text-foreground";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm sm:items-center">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl dark:bg-card dark:border dark:border-border">
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4 dark:border-border">
          <div>
            <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">Add new user</h2>
            <p className="text-xs text-zinc-500">Creates a login account on the website</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="space-y-3 px-5 py-4">
          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400">
              {error}
            </p>
          )}

          <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
            Full name
            <input className={fieldClass} value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
          </label>

          <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
            Email
            <input type="email" className={fieldClass} value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>

          <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
            Phone
            <input
              type="tel"
              inputMode="numeric"
              className={fieldClass}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="10-digit mobile"
              required
            />
          </label>

          <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
            Password
            <input
              type="text"
              className={fieldClass}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 6 characters"
              required
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              Role
              <select className={fieldClass} value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="user">Client</option>
                <option value="sales">Sales</option>
                <option value="rm">RM</option>
              </select>
            </label>
            <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              Status
              <select className={fieldClass} value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="approved">Approved</option>
                <option value="pending">Pending (needs approval)</option>
              </select>
            </label>
          </div>

          <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
            Invite / referral / distributor code
            <span className="ml-1 font-normal text-zinc-400">(optional)</span>
            <input
              className={fieldClass}
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="Optional"
            />
          </label>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-semibold text-zinc-600 hover:bg-zinc-50 dark:border-border dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
            >
              {saving ? "Creating…" : "Create user"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── Wallet edit row ─────────────────────────────────────── */
function WalletEditor({ user, token, onSaved, variant = "row" }) {
  const [vals, setVals] = useState(
    Object.fromEntries(
      WALLET_FIELDS.map(({ key }) => {
        const raw = walletFieldValue(user, key);
        return [key, raw != null && raw !== "" ? String(raw) : ""];
      })
    )
  );
  const [saving, setSaving] = useState(false);
  const [err,    setErr]    = useState("");

  const save = async () => {
    setSaving(true); setErr("");
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${user.id}/wallet`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(Object.fromEntries(
          WALLET_FIELDS.map(({ key, kind }) => [
            key,
            serializeWalletField(key, vals[key], kind),
          ])
        )),
      });
      const data = await res.json();
      if (!res.ok) { setErr(data.error || "Save failed"); return; }
      onSaved(data.user);
    } catch { setErr("Network error"); }
    finally { setSaving(false); }
  };

  const form = (
    <div className="flex flex-wrap gap-3 items-end">
      <div className="w-full">
        <AdminBalanceAdjustment user={user} token={token} onSaved={onSaved} compact />
        <AdminBonusAdjustment user={user} token={token} onSaved={onSaved} compact />
      </div>
      <div className="w-full">
        <AdminMarginAdjustment user={user} token={token} onSaved={onSaved} compact />
      </div>
      {WALLET_FIELDS.map(({ key, label, hint }) => (
        <label key={key} className="flex flex-col gap-0.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 flex-1 min-w-[calc(50%-0.375rem)] sm:min-w-[8rem] sm:flex-none">
          {label}
          {hint && <span className="text-[10px] font-normal text-zinc-400 dark:text-zinc-500">{hint}</span>}
          <input
            type="number"
            min="0"
            step={key.startsWith("policy_") ? "1" : "0.01"}
            value={vals[key]}
            onChange={(e) => setVals((p) => ({ ...p, [key]: e.target.value }))}
            className="w-full min-w-0 sm:w-32 rounded border border-zinc-300 dark:border-border bg-white dark:bg-zinc-900/80 px-2 py-1.5 text-sm text-zinc-900 dark:text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
          />
        </label>
      ))}
      <button
        onClick={save}
        disabled={saving}
        className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity w-full sm:w-auto"
      >
        <Save className="size-3.5" />
        {saving ? "Saving…" : "Save"}
      </button>
      {err && <p className="text-xs text-red-600 w-full">{err}</p>}
      <AdminBrokerageEditor userId={user.id} token={token} compact />
      {user.effectiveLossLimitPercent > 0 && (
        <p className="text-xs text-zinc-500 w-full">
          Max open loss: {user.effectiveLossLimitPercent}% of wallet (closes worst loss when open loss reaches this)
        </p>
      )}
      {(user.effectivePolicyExitHoldMinutes != null || user.effectivePolicySlTpHoldMinutes != null) && (
        <p className="text-xs text-zinc-500 w-full">
          Effective hold: exit {user.effectivePolicyExitHoldMinutes ?? "—"} min · SL/TP {user.effectivePolicySlTpHoldMinutes ?? "—"} min
        </p>
      )}
    </div>
  );

  if (variant === "card") return form;

  return (
    <tr className="bg-zinc-50 dark:bg-zinc-900/40 border-b border-zinc-100 dark:border-border">
      <td colSpan={3} />
      <td colSpan={DISPLAY_COLUMNS.length} className="px-4 py-3">{form}</td>
      <td />
    </tr>
  );
}

/* ── Controls edit row ───────────────────────────────────── */
function ControlsEditor({ user, token, onSaved, variant = "row" }) {
  const [fds, setFds] = useState(!!user.enableFds);
  const [stocks, setStocks] = useState(!!user.enableStocks);
  const [options, setOptions] = useState(!!user.enableOptions);
  const [mcx, setMcx] = useState(!!user.enableMcx);
  const [futures, setFutures] = useState(!!user.enableFutures);
  const [crypto, setCrypto] = useState(user.enableCrypto !== false);
  const [forex, setForex] = useState(user.enableForex !== false);
  const [comex, setComex] = useState(user.enableComex !== false);
  const [indices, setIndices] = useState(user.enableIndices !== false);
  const [usStocks, setUsStocks] = useState(user.enableUsStocks !== false);
  const [deposits, setDeposits] = useState(user.enableDeposits !== false);
  const [withdrawals, setWithdrawals] = useState(user.enableWithdrawals !== false);
  const [limitGtt, setLimitGtt] = useState(![false, 0, "0"].includes(user.enableLimitGtt));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const save = async () => {
    if (!limitGtt && ![false, 0, "0"].includes(user.enableLimitGtt)) {
      const confirmed = window.confirm(
        "Disable all Limit, GTT and SL/TP orders for this user? Existing pending orders will be cancelled."
      );
      if (!confirmed) return;
    }
    setSaving(true);
    setErr("");
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${user.id}/controls`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          enable_fds: fds ? 1 : 0,
          enable_stocks: stocks ? 1 : 0,
          enable_options: options ? 1 : 0,
          enable_mcx: mcx ? 1 : 0,
          enable_futures: futures ? 1 : 0,
          enable_crypto: crypto ? 1 : 0,
          enable_forex: forex ? 1 : 0,
          enable_comex: comex ? 1 : 0,
          enable_indices: indices ? 1 : 0,
          enable_us_stocks: usStocks ? 1 : 0,
          enable_deposits: deposits ? 1 : 0,
          enable_withdrawals: withdrawals ? 1 : 0,
          enable_limit_gtt: limitGtt ? 1 : 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) { setErr(data.error || "Save failed"); return; }
      onSaved(data.user);
      const cancelled = Object.values(data.cancelledOrders || {}).reduce((sum, value) => sum + Number(value || 0), 0);
      if (cancelled > 0) window.alert(`${cancelled} pending limit/GTT order(s) were cancelled.`);
    } catch { setErr("Network error"); }
    finally { setSaving(false); }
  };

  const form = (
    <div className="flex flex-wrap gap-4 items-center bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-border rounded-lg p-3 w-full">
      <div className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider w-full mb-1">User Market & Feature Controls</div>
      <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
        <input type="checkbox" checked={fds} onChange={(e) => setFds(e.target.checked)} className="rounded text-primary focus:ring-primary size-4" />
        Show Algo Trading
      </label>
      <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
        <input type="checkbox" checked={stocks} onChange={(e) => setStocks(e.target.checked)} className="rounded text-primary focus:ring-primary size-4" />
        Stocks Access
      </label>
      <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
        <input type="checkbox" checked={options} onChange={(e) => setOptions(e.target.checked)} className="rounded text-primary focus:ring-primary size-4" />
        Options Access
      </label>
      <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
        <input type="checkbox" checked={mcx} onChange={(e) => setMcx(e.target.checked)} className="rounded text-primary focus:ring-primary size-4" />
        MCX Access
      </label>
      <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
        <input type="checkbox" checked={futures} onChange={(e) => setFutures(e.target.checked)} className="rounded text-primary focus:ring-primary size-4" />
        Futures Access
      </label>
      <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
        <input type="checkbox" checked={crypto} onChange={(e) => setCrypto(e.target.checked)} className="rounded text-primary focus:ring-primary size-4" />
        Crypto Access
      </label>
      <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
        <input type="checkbox" checked={forex} onChange={(e) => setForex(e.target.checked)} className="rounded text-primary focus:ring-primary size-4" />
        Forex Access
      </label>
      <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
        <input type="checkbox" checked={comex} onChange={(e) => setComex(e.target.checked)} className="rounded text-primary focus:ring-primary size-4" />
        COMEX Access
      </label>
      <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
        <input type="checkbox" checked={indices} onChange={(e) => setIndices(e.target.checked)} className="rounded text-primary focus:ring-primary size-4" />
        Indices Access
      </label>
      <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
        <input type="checkbox" checked={usStocks} onChange={(e) => setUsStocks(e.target.checked)} className="rounded text-primary focus:ring-primary size-4" />
        US Stocks Access
      </label>
      <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
        <input type="checkbox" checked={deposits} onChange={(e) => setDeposits(e.target.checked)} className="rounded text-primary focus:ring-primary size-4" />
        Allow Deposits
      </label>
      <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
        <input type="checkbox" checked={withdrawals} onChange={(e) => setWithdrawals(e.target.checked)} className="rounded text-primary focus:ring-primary size-4" />
        Allow Withdrawals
      </label>
      <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
        <input type="checkbox" checked={limitGtt} onChange={(e) => setLimitGtt(e.target.checked)} className="rounded text-primary focus:ring-primary size-4" />
        Limit / GTT / SL-TP Orders
      </label>

      <button
        onClick={save}
        disabled={saving}
        className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity ml-auto"
      >
        <Save className="size-3.5" />
        {saving ? "Saving…" : "Save Controls"}
      </button>
      {err && <p className="text-xs text-red-600 w-full mt-1">{err}</p>}
    </div>
  );

  if (variant === "card") return form;

  return (
    <tr className="bg-zinc-50 dark:bg-zinc-900/40 border-b border-zinc-100 dark:border-border">
      <td colSpan={3} />
      <td colSpan={8} className="px-4 py-3">{form}</td>
    </tr>
  );
}

/* ── Main page ───────────────────────────────────────────── */
export default function AdminUsersPage() {
  const searchParams = useSearchParams();
  const [users,      setUsers]      = useState([]);
  const [ipGroups,   setIpGroups]   = useState([]);
  const [total,      setTotal]      = useState(0);
  const [stats,      setStats]      = useState(null);
  const [loading,    setLoading]    = useState(true);
  const [search,     setSearch]     = useState("");
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "");
  const [roleFilter, setRoleFilter] = useState(searchParams.get("role") || "");
  const [onlineFilter, setOnlineFilter] = useState(searchParams.get("online") || "");
  const [depositFilter, setDepositFilter] = useState(searchParams.get("deposit") || "");
  const [demoFilter, setDemoFilter] = useState(searchParams.get("demo") || "");
  const [stateFilter, setStateFilter] = useState(searchParams.get("state") || "");
  const [cityFilter, setCityFilter] = useState(searchParams.get("city") || "");
  const [expandedIps, setExpandedIps] = useState({});
  const [editWallet, setEditWallet] = useState(null); // user id being edited
  const [editControls, setEditControls] = useState(null); // user id controls being edited
  const [actionLoading, setActionLoading] = useState({});
  const [onlineCount, setOnlineCount] = useState(0);
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [statusConfirm, setStatusConfirm] = useState(null); // { user, nextStatus }

  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";
  const isSuperAdmin = (() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "{}")?.role === "super_admin";
    } catch {
      return false;
    }
  })();
  const isFlaggedView = statusFilter === "flagged";

  useEffect(() => {
    setRoleFilter(searchParams.get("role") || "");
    const st = searchParams.get("status");
    if (st != null) setStatusFilter(st);
    const on = searchParams.get("online");
    if (on != null) setOnlineFilter(on);
    const stLoc = searchParams.get("state");
    if (stLoc != null) setStateFilter(stLoc);
    const cityLoc = searchParams.get("city");
    if (cityLoc != null) setCityFilter(cityLoc);
    const dep = searchParams.get("deposit");
    if (dep != null) setDepositFilter(dep);
    const demo = searchParams.get("demo");
    if (demo != null) setDemoFilter(demo);
  }, [searchParams]);

  const updateUserInLists = useCallback((updated) => {
    setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
    setIpGroups((prev) =>
      prev.map((group) => ({
        ...group,
        users: group.users.map((u) => (u.id === updated.id ? updated : u)),
      }))
    );
  }, []);

  const load = useCallback(async (opts = {}) => {
    const silent = opts.silent === true;
    if (!silent) setLoading(true);
    const params = new URLSearchParams({ limit: "100" });
    if (search) params.set("search", search);
    if (!isFlaggedView && statusFilter) {
      params.set("status", statusFilter);
    }
    if (!isFlaggedView && roleFilter) {
      params.set("role", roleFilter);
    }
    if (!isFlaggedView && onlineFilter) {
      params.set("online", onlineFilter);
    }
    if (!isFlaggedView && stateFilter) {
      params.set("state", stateFilter);
    }
    if (!isFlaggedView && cityFilter) {
      params.set("city", cityFilter);
    }
    if (!isFlaggedView && depositFilter) {
      params.set("deposit", depositFilter);
    }
    if (!isFlaggedView && demoFilter) {
      params.set("demo", demoFilter);
    }
    try {
      const usersUrl = isFlaggedView
        ? `${API_URL}/api/admin/users/ip-flag-groups?${params}`
        : `${API_URL}/api/admin/users?${params}`;
      const [usersRes, statsRes] = await Promise.all([
        fetch(usersUrl, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/admin/stats`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      const data = await usersRes.json();
      const statsData = await statsRes.json();
      if (isFlaggedView) {
        const groups = data.groups || [];
        setIpGroups(groups);
        setUsers([]);
        setTotal(data.totalFlagged ?? data.total ?? 0);
        setExpandedIps(
          Object.fromEntries(groups.map((g) => [g.ip, true]))
        );
      } else {
        setUsers(data.users || []);
        setIpGroups([]);
        setTotal(data.total || 0);
        setOnlineCount(data.onlineCount ?? statsData.onlineUsers ?? 0);
      }
      setStats(statsData);
    } catch {}
    setLoading(false);
  }, [search, statusFilter, roleFilter, onlineFilter, depositFilter, demoFilter, stateFilter, cityFilter, isFlaggedView, token]);

  useEffect(() => {
    load();
  }, [load]);

  // Soft-refresh presence dots without full table flicker
  useEffect(() => {
    if (isFlaggedView || !token) return undefined;
    const tick = async () => {
      try {
        const res = await fetch(`${API_URL}/api/admin/presence`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) return;
        const onlineSet = new Set((data.onlineIds || []).map(Number));
        setOnlineCount(data.onlineCount ?? onlineSet.size);
        setUsers((prev) =>
          prev.map((u) => ({
            ...u,
            isOnline: onlineSet.has(Number(u.id)),
          }))
        );
        setIpGroups((prev) =>
          prev.map((g) => ({
            ...g,
            users: (g.users || []).map((u) => ({
              ...u,
              isOnline: onlineSet.has(Number(u.id)),
            })),
          }))
        );
      } catch { /* ignore */ }
    };
    const id = setInterval(tick, 15000);
    return () => clearInterval(id);
  }, [token, isFlaggedView]);

  const requestStatusChange = (user, nextStatus) => {
    if (["rejected", "suspended"].includes(nextStatus)) {
      setStatusConfirm({ user, nextStatus });
      return;
    }
    patchStatus(user.id, nextStatus);
  };

  const patchStatus = async (id, status) => {
    setActionLoading((p) => ({ ...p, [id]: true }));
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        window.alert(data.error || "Failed to update status");
        return;
      }
      setStatusConfirm(null);
      load({ silent: true });
    } catch {
      window.alert("Network error");
    } finally {
      setActionLoading((p) => ({ ...p, [id]: false }));
    }
  };

  const patchIpFlag = async (id, action) => {
    const labels = {
      clear_temp: "Clear this flag temporarily? They can be auto-flagged again if the same IP is shared later.",
      clear_permanent: "Clear permanently? This user will never be auto-flagged for shared IP again.",
      revoke_exempt: "Revoke permanent IP exemption? They can be flagged again in the future.",
    };
    if (!confirm(labels[action] || "Continue?")) return;
    setActionLoading((p) => ({ ...p, [id]: true }));
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${id}/ip-flag`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action }),
      });
      if (res.ok) load({ silent: true });
      else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || "Failed to update IP flag");
      }
    } catch {}
    setActionLoading((p) => ({ ...p, [id]: false }));
  };

  const kickSessions = async (id, name) => {
    if (!confirm(`Close all active sessions for ${name || "this user"}? They must log in again.`)) return;
    setActionLoading((p) => ({ ...p, [id]: true }));
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${id}/kick-sessions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.error || "Failed to close sessions");
      } else {
        alert(data.message || "Sessions closed.");
      }
    } catch {
      alert("Network error");
    }
    setActionLoading((p) => ({ ...p, [id]: false }));
  };

  const patchKyc = async (id, kyc_status) => {
    setActionLoading((p) => ({ ...p, [id]: true }));
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${id}/kyc`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ kyc_status }),
      });
      const data = await res.json();
      if (res.ok && data.user) updateUserInLists(data.user);
    } catch {}
    setActionLoading((p) => ({ ...p, [id]: false }));
  };

  const loginAsUser = async (user) => {
    if (!isSuperAdmin || !token || !user) return;
    if (user.role === "admin" || user.role === "super_admin") {
      alert("Cannot login as an admin account.");
      return;
    }
    if (user.status !== "approved") {
      alert("Only approved accounts can be opened.");
      return;
    }
    if (!window.confirm(`Open the trading app as ${user.name}?`)) return;
    setActionLoading((p) => ({ ...p, [user.id]: true }));
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${user.id}/impersonate`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.error || "Failed to login as user");
        return;
      }
      startImpersonation({ token: data.token, user: data.user });
    } catch {
      alert("Network error");
    } finally {
      setActionLoading((p) => ({ ...p, [user.id]: false }));
    }
  };

  const onWalletSaved = (updated) => {
    updateUserInLists(updated);
    setEditWallet(null);
  };

  const onControlsSaved = (updated) => {
    updateUserInLists(updated);
    setEditControls(null);
  };

  const toggleIpGroup = (ip) => {
    setExpandedIps((prev) => ({ ...prev, [ip]: !prev[ip] }));
  };

  const renderUserActions = (user) => (
    <div className="flex flex-nowrap items-center justify-end gap-1">
      <Link
        href={`/admin/users/${user.id}`}
        title="Open user manage page — profile, wallet, trades, positions, and settings"
        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-primary px-2 py-1 text-[11px] font-semibold text-white hover:opacity-95"
      >
        <UserCog className="size-3" />
        Manage
      </Link>
      <Link
        href={`/admin/users/${user.id}?tab=trades`}
        title="Trade history — view this user’s past trades and orders"
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
      >
        <History className="size-3.5" />
      </Link>
      <Link
        href={`/admin/users/${user.id}?tab=positions`}
        title="Open positions — live LTP and unrealized P&L"
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
      >
        <Briefcase className="size-3.5" />
      </Link>
      <Link
        href={`/admin/users/${user.id}?tab=funding`}
        title="Funding history — deposits and withdrawals for this user"
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
      >
        <ArrowDownToLine className="size-3.5" />
      </Link>
      {isSuperAdmin
        && user.status === "approved"
        && user.role !== "admin"
        && user.role !== "super_admin" && (
        <button
          type="button"
          onClick={() => loginAsUser(user)}
          disabled={!!actionLoading[user.id]}
          title="Login as this user — open their dashboard as super admin"
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-amber-500 text-amber-950 hover:bg-amber-400 disabled:opacity-50"
        >
          <LogIn className="size-3.5" />
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          setEditWallet(editWallet === user.id ? null : user.id);
          setEditControls(null);
        }}
        title="Edit wallet — adjust balances, loss limit, and wallet fields"
        className={`inline-flex size-7 shrink-0 items-center justify-center rounded-md transition-colors ${
          editWallet === user.id
            ? "bg-primary text-white"
            : "bg-zinc-100 text-zinc-500 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700"
        }`}
      >
        <Pencil className="size-3" />
      </button>
      <button
        type="button"
        onClick={() => {
          setEditControls(editControls === user.id ? null : user.id);
          setEditWallet(null);
        }}
        title="Market controls — enable or disable markets and product features"
        className={`inline-flex size-7 shrink-0 items-center justify-center rounded-md transition-colors ${
          editControls === user.id
            ? "bg-primary text-white"
            : "bg-zinc-100 text-zinc-500 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700"
        }`}
      >
        <Sliders className="size-3" />
      </button>
      {user.status === "pending" && (
        <>
          <button
            type="button"
            onClick={() => requestStatusChange(user, "approved")}
            disabled={actionLoading[user.id]}
            title="Approve — allow login and trading"
            className={`inline-flex size-7 shrink-0 items-center justify-center rounded-md disabled:opacity-50 ${ACTION_BTN.approve}`}
          >
            <Check className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => requestStatusChange(user, "rejected")}
            disabled={actionLoading[user.id]}
            title="Reject signup"
            className={`inline-flex size-7 shrink-0 items-center justify-center rounded-md disabled:opacity-50 ${ACTION_BTN.reject}`}
          >
            <X className="size-3.5" />
          </button>
        </>
      )}
      {user.status === "approved" && (
        <button
          type="button"
          onClick={() => requestStatusChange(user, "suspended")}
          disabled={actionLoading[user.id]}
          title="Suspend / stop account — block login"
          className={`inline-flex size-7 shrink-0 items-center justify-center rounded-md disabled:opacity-50 ${ACTION_BTN.reject}`}
        >
          <PauseCircle className="size-3.5" />
        </button>
      )}
      {(user.status === "rejected" || user.status === "suspended") && (
        <button
          type="button"
          onClick={() => requestStatusChange(user, "approved")}
          disabled={actionLoading[user.id]}
          title="Re-approve — restore access"
          className={`inline-flex size-7 shrink-0 items-center justify-center rounded-md disabled:opacity-50 ${ACTION_BTN.approve}`}
        >
          <ShieldCheck className="size-3.5" />
        </button>
      )}
      {user.ipFlagged && (
        <>
          <button
            type="button"
            onClick={() => patchIpFlag(user.id, "clear_temp")}
            disabled={actionLoading[user.id]}
            title="Clear IP flag temporarily — remove alert for now"
            className={`inline-flex size-7 shrink-0 items-center justify-center rounded-md disabled:opacity-50 ${ACTION_BTN.flag}`}
          >
            <Flag className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => patchIpFlag(user.id, "clear_permanent")}
            disabled={actionLoading[user.id]}
            title="Clear IP flag forever — mark this user exempt from IP flagging"
            className={`inline-flex size-7 shrink-0 items-center justify-center rounded-md disabled:opacity-50 ${ACTION_BTN.exempt}`}
          >
            <ShieldOff className="size-3.5" />
          </button>
        </>
      )}
      <button
        type="button"
        onClick={() => kickSessions(user.id, user.name)}
        disabled={actionLoading[user.id]}
        title="Close all sessions — force this user to log in again"
        className={`inline-flex size-7 shrink-0 items-center justify-center rounded-md disabled:opacity-50 ${ACTION_BTN.kick}`}
      >
        <LogOut className="size-3.5" />
      </button>
      <Link
        href={`/admin/users/${user.id}/report`}
        title="Full report — downloadable activity and account summary"
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-zinc-800 text-white hover:opacity-90 dark:bg-zinc-200 dark:text-zinc-900"
      >
        <FileText className="size-3.5" />
      </Link>
    </div>
  );

  const buildUserRows = (user, idx, { showIp = true, sharedIp = null, groupType = "ip" } = {}) => {
    const lastIp = user.lastIp ?? user.last_ip ?? null;
    const signupIp = user.signupIp ?? user.signup_ip ?? null;
    const deviceFp = user.lastDeviceFp || user.signupDeviceFp || null;
    const location = formatUserLocation(user);
    const matchedSignup = !!user.matchedSignupIp || (sharedIp && signupIp === sharedIp);
    const matchedLast = !!user.matchedLastIp || (sharedIp && lastIp === sharedIp);
    const matchedDevice = !!user.matchedDevice || groupType === "device";
    const rows = [
      <tr key={user.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors">
        <td className="px-2.5 py-1.5 text-zinc-400 dark:text-zinc-500 text-[11px] tabular-nums">{idx + 1}</td>
        <td className="px-2.5 py-1.5 min-w-[220px]">
          <div className="flex items-center gap-1.5">
            <OnlineDot online={!!user.isOnline} />
            <p className="font-semibold text-[13px] leading-tight text-zinc-900 dark:text-foreground truncate">
              {user.name}
            </p>
            {user.isDemo && (
              <span className="shrink-0 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold uppercase text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                Demo
              </span>
            )}
            <button
              onClick={() => patchKyc(user.id, user.kyc_status === 1 ? 0 : 1)}
              disabled={actionLoading[user.id]}
              title={user.kyc_status === 1 ? "Remove KYC" : "Verify KYC"}
              className={`flex size-5 shrink-0 items-center justify-center rounded-full transition-colors ${
                user.kyc_status === 1 ? "bg-blue-100 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:text-blue-500"
              }`}
            >
              <BadgeCheck className="size-3" />
            </button>
            {user.ipFlagged && (
              <span title="Shared IP/device flagged" className="inline-flex size-5 shrink-0 items-center justify-center rounded bg-orange-100 text-orange-600 dark:bg-orange-950/50 dark:text-orange-300">
                <Flag className="size-3" />
              </span>
            )}
            {user.ipFlagExempt && (
              <span title="IP flag exempt" className="inline-flex size-5 shrink-0 items-center justify-center rounded bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                <ShieldOff className="size-3" />
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-[11px] text-zinc-400 dark:text-zinc-500">
            {[user.email, user.phone].filter(Boolean).join(" · ")}
          </p>
          <ClientIdBadge clientId={user.clientId} className="mt-0.5" />
          {location && (
            <p className="mt-0.5 flex items-center gap-1 truncate text-[10px] font-medium text-violet-600 dark:text-violet-400">
              <MapPin className="size-3 shrink-0" />
              {location}
            </p>
          )}
          {!location && showIp && (sharedIp || groupType === "device") && (
            <p className="mt-0.5 text-[10px] text-zinc-400">State/city not recorded — will fill on next login</p>
          )}
          <div className="mt-1 space-y-0.5">
            {showIp && (sharedIp || groupType === "ip") && (
              <>
                <IpMatchRow label="Signed up on" value={signupIp} matched={matchedSignup} />
                <IpMatchRow label="Last IP" value={lastIp} matched={matchedLast} />
              </>
            )}
            {showIp && groupType === "device" && (
              <IpMatchRow label="Device" value={deviceFp} matched={matchedDevice} />
            )}
            {showIp && !sharedIp && groupType !== "device" && lastIp && (
              <span className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400" title={user.lastIpAt ? `Last IP at ${user.lastIpAt}` : ""}>
                {lastIp}
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]">
            <span className={user.isOnline ? "font-medium text-emerald-600" : "text-zinc-400"}>
              {user.isOnline ? "Online" : formatLastSeen(user.lastSeenAt)}
            </span>
            <span className={`rounded px-1 py-px font-bold uppercase tracking-wide ${roleBadgeClass(user.role)}`}>
              {user.role}
            </span>
          </div>
        </td>
        <td className="px-2.5 py-1.5">
          <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold ${STATUS_STYLES[user.status]}`}>
            {STATUS_LABELS[user.status] || user.status}
          </span>
        </td>
        <td className="px-2.5 py-1.5 text-[11px] text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
          {(() => {
            const { date, time } = formatRegisteredAt(user.createdAt ?? user.created_at);
            return (
              <>
                <span>{date}</span>
                {time ? <span className="block text-[10px] text-zinc-400 dark:text-zinc-500">{time}</span> : null}
              </>
            );
          })()}
          <div className="mt-0.5 flex gap-0.5">
            <SalesVisibilityToggle
              user={user}
              token={token}
              apiBase={API_URL}
              compact
              disabled={!!actionLoading[user.id]}
              onUpdated={updateUserInLists}
            />
            <AssignStaffPicker
              user={user}
              token={token}
              apiBase={API_URL}
              compact
              disabled={!!actionLoading[user.id]}
              onAssigned={updateUserInLists}
            />
          </div>
        </td>
        {DISPLAY_COLUMNS.map(({ key }) => (
          <td key={key} className="px-2 py-1.5 text-right font-mono text-[11px] text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
            {displayWalletCell(user, key)}
          </td>
        ))}
        <td className="px-2.5 py-1.5 whitespace-nowrap align-middle">{renderUserActions(user)}</td>
      </tr>,
    ];

    if (editWallet === user.id) {
      rows.push(
        <WalletEditor key={`wallet-${user.id}`} user={user} token={token} onSaved={onWalletSaved} />
      );
    }
    if (editControls === user.id) {
      rows.push(
        <ControlsEditor key={`controls-${user.id}`} user={user} token={token} onSaved={onControlsSaved} />
      );
    }
    return rows;
  };

  const exportUsers = isFlaggedView
    ? ipGroups.flatMap((group) =>
        (group.users || []).map((user) => ({
          ...user,
          lastIp: user.lastIp ?? user.last_ip ?? group.ip,
        }))
      )
    : users;

  const resolveCsvUsers = async ({ status, role, dateFrom, dateTo }) => {
    if (isFlaggedView) return exportUsers;
    const params = new URLSearchParams({ limit: "5000", export: "1" });
    if (search) params.set("search", search);
    if (status && status !== "flagged") params.set("status", status);
    if (role) params.set("role", role);
    if (onlineFilter) params.set("online", onlineFilter);
    if (stateFilter) params.set("state", stateFilter);
    if (cityFilter) params.set("city", cityFilter);
    if (depositFilter) params.set("deposit", depositFilter);
    if (demoFilter) params.set("demo", demoFilter);
    if (dateFrom) params.set("from", dateFrom);
    if (dateTo) params.set("to", dateTo);
    const res = await fetch(`${API_URL}/api/admin/users?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load users for export");
    return data.users || [];
  };

  return (
    <div className="flex h-[calc(100dvh-3.5rem-2rem)] min-h-0 flex-col gap-3 lg:h-[calc(100dvh-3.5rem-3rem)]">
      <div className="shrink-0 rounded-xl border border-zinc-200 bg-card p-3 shadow-sm dark:border-border">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-lg font-bold text-zinc-900 dark:text-foreground">Users</h1>
            <p className="text-xs text-zinc-400 dark:text-zinc-500">
              {isFlaggedView
                ? `${total} flagged · ${ipGroups.length} groups (shared IP / device) · state & city shown when known`
                : `${total} users · ${onlineCount} online`}
              {stateFilter && !isFlaggedView && (
                <span className="ml-1 font-medium text-primary">· {stateFilter}</span>
              )}
              {cityFilter && !isFlaggedView && (
                <span className="ml-1 font-medium text-violet-600">· {cityFilter}</span>
              )}
              {depositFilter === "deposited" && !isFlaggedView && (
                <span className="ml-1 font-medium text-sky-600">· Deposited once+</span>
              )}
              {depositFilter === "never" && !isFlaggedView && (
                <span className="ml-1 font-medium text-sky-600">· Never deposited</span>
              )}
              {demoFilter === "1" && !isFlaggedView && (
                <span className="ml-1 font-medium text-amber-600">· Demo only</span>
              )}
              {demoFilter === "0" && !isFlaggedView && (
                <span className="ml-1 font-medium text-amber-600">· Real users only</span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative min-w-[200px] flex-1 sm:flex-none">
              <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                placeholder="Search name, email, phone, client ID…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white py-1.5 pl-8 pr-2.5 text-xs text-zinc-900 outline-none focus:border-primary dark:border-border dark:bg-zinc-900/80 dark:text-foreground"
              />
            </div>
            <button
              type="button"
              onClick={load}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-border dark:bg-zinc-900/80 dark:text-zinc-300"
            >
              <RefreshCw className="size-3.5" />
              Refresh
            </button>
            <CsvDownloadButton
              rows={exportUsers}
              columns={USER_CSV_COLUMNS}
              filename="users"
              className="px-2.5 py-1.5 text-xs"
              statusOptions={[
                { id: "", label: "All statuses" },
                { id: "approved", label: "Active" },
                { id: "pending", label: "Pending" },
                { id: "rejected", label: "Rejected" },
                { id: "suspended", label: "Suspended" },
              ]}
              roleOptions={ROLE_TABS.map(({ id, label }) => ({ id, label }))}
              initialStatus={statusFilter === "flagged" ? "" : statusFilter}
              initialRole={roleFilter}
              getDate={(u) => u.createdAt ?? u.created_at}
              resolveRows={resolveCsvUsers}
            />
            {roleFilter !== "admin" && roleFilter !== "super_admin" && roleFilter !== "distributor" && (
              <button
                type="button"
                onClick={() => setShowCreateUser(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
              >
                <Plus className="size-3.5" />
                Add user
              </button>
            )}
            {roleFilter === "distributor" && (
              <Link
                href="/admin/distributors"
                className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
              >
                <Plus className="size-3.5" />
                New distributor
              </Link>
            )}
            {(roleFilter === "admin" || roleFilter === "super_admin") && (
              <Link
                href="/admin/admins"
                className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
              >
                <Plus className="size-3.5" />
                New admin
              </Link>
            )}
          </div>
        </div>

        <div className="mt-2.5 overflow-x-auto pb-1 [scrollbar-width:thin]">
          <div className="flex flex-nowrap gap-1 min-w-min">
          {STATUS_TABS.map(({ id, label, countKey }) => {
            const count = stats?.[countKey] ?? (id === "" ? total : null);
            const active = statusFilter === id;
            return (
              <button
                key={id || "all"}
                type="button"
                onClick={() => setStatusFilter(id)}
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? "bg-primary text-white shadow-sm"
                    : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-border dark:bg-zinc-900 dark:text-zinc-300"
                }`}
              >
                {id === "flagged" ? <Flag className="size-3" /> : null}
                {label}
                {count != null && (
                  <span className={`rounded px-1 py-px text-[10px] font-bold ${
                    active ? "bg-white/20 text-white" : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                  }`}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
          </div>
        </div>

        {!isFlaggedView && (
          <div className="mt-2 overflow-x-auto border-t border-zinc-100 pt-2 pb-1 dark:border-border [scrollbar-width:thin]">
            <div className="flex flex-nowrap gap-1 min-w-min">
            {ROLE_TABS.map(({ id, label }) => {
              const active = roleFilter === id;
              return (
                <button
                  key={id || "all-roles"}
                  type="button"
                  onClick={() => setRoleFilter(id)}
                  className={`shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-border dark:bg-zinc-900 dark:text-zinc-300"
                  }`}
                >
                  {label}
                </button>
              );
            })}
            <span className="mx-0.5 hidden h-5 w-px bg-zinc-200 sm:inline-block dark:bg-border" />
            {[
              { id: "", label: "All" },
              { id: "1", label: "Online", count: onlineCount },
              { id: "0", label: "Offline" },
            ].map(({ id, label, count }) => {
              const active = onlineFilter === id;
              return (
                <button
                  key={`online-${id || "all"}`}
                  type="button"
                  onClick={() => setOnlineFilter(id)}
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? "bg-emerald-600 text-white"
                      : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-border dark:bg-zinc-900 dark:text-zinc-300"
                  }`}
                >
                  {id === "1" && <OnlineDot online />}
                  {label}
                  {count != null && (
                    <span className={`rounded px-1 py-px text-[10px] font-bold ${
                      active ? "bg-white/20" : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                    }`}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
            <span className="mx-0.5 hidden h-5 w-px bg-zinc-200 sm:inline-block dark:bg-border" />
            {[
              { id: "", label: "All funding", countKey: null },
              { id: "deposited", label: "Deposited", countKey: "hasDepositedUsers" },
              { id: "never", label: "Never deposited", countKey: "neverDepositedUsers" },
            ].map(({ id, label, countKey }) => {
              const active = depositFilter === id;
              const count = countKey ? stats?.[countKey] : null;
              return (
                <button
                  key={`deposit-${id || "all"}`}
                  type="button"
                  onClick={() => setDepositFilter(id)}
                  disabled={isFlaggedView}
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                    active
                      ? "bg-sky-600 text-white"
                      : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-border dark:bg-zinc-900 dark:text-zinc-300"
                  }`}
                >
                  {label}
                  {count != null && (
                    <span className={`rounded px-1 py-px text-[10px] font-bold ${
                      active ? "bg-white/20" : "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300"
                    }`}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
            <span className="mx-0.5 hidden h-5 w-px bg-zinc-200 sm:inline-block dark:bg-border" />
            {[
              { id: "", label: "All accounts", countKey: null },
              { id: "1", label: "Demo", countKey: "demoUsers" },
              { id: "0", label: "Real", countKey: null },
            ].map(({ id, label, countKey }) => {
              const active = demoFilter === id;
              const count = countKey ? stats?.[countKey] : null;
              return (
                <button
                  key={`demo-${id || "all"}`}
                  type="button"
                  onClick={() => setDemoFilter(id)}
                  disabled={isFlaggedView}
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                    active
                      ? "bg-amber-600 text-white"
                      : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-border dark:bg-zinc-900 dark:text-zinc-300"
                  }`}
                >
                  {label}
                  {count != null && (
                    <span className={`rounded px-1 py-px text-[10px] font-bold ${
                      active ? "bg-white/20" : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                    }`}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
            </div>
          </div>
        )}
      </div>

      {/* Table / cards — internal scroll only; filters + admin topbar stay fixed */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-zinc-200 bg-card shadow-sm dark:border-border">
        <div className="hidden min-h-0 flex-1 overflow-auto md:block [scrollbar-width:thin]">
          <table className="min-w-full text-sm">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-zinc-200 bg-zinc-50 dark:border-border dark:bg-zinc-900">
                <th className="whitespace-nowrap px-2.5 py-2 text-left text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">#</th>
                <th className="whitespace-nowrap px-2.5 py-2 text-left text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">User</th>
                <th className="whitespace-nowrap px-2.5 py-2 text-left text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">Status</th>
                <th className="whitespace-nowrap px-2.5 py-2 text-left text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">Joined</th>
                {DISPLAY_COLUMNS.map(({ label }) => (
                  <th key={label} className="whitespace-nowrap px-2 py-2 text-right text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
                    {label}
                  </th>
                ))}
                <th className="whitespace-nowrap px-2.5 py-2 text-right text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-border">
              {loading ? (
                <tr>
                  <td colSpan={TABLE_COL_COUNT} className="py-12 text-center text-zinc-400">
                    <div className="inline-block size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  </td>
                </tr>
              ) : isFlaggedView ? (
                ipGroups.length === 0 ? (
                  <tr>
                    <td colSpan={TABLE_COL_COUNT} className="py-12 text-center text-zinc-400 text-sm">
                      No flagged IP groups found
                    </td>
                  </tr>
                ) : (
                  ipGroups.flatMap((group, groupIdx) => {
                    const groupKey = group.key || group.ip || group.deviceFp;
                    const groupType = group.type || "ip";
                    const expanded = expandedIps[groupKey] ?? false;
                    const rows = [
                      <tr
                        key={`group-${groupKey}`}
                        className={`${IP_GROUP_HEADER} cursor-pointer${groupIdx > 0 ? " border-t-2 border-orange-300/60 dark:border-orange-800/50" : ""}`}
                        onClick={() => toggleIpGroup(groupKey)}
                      >
                        <td colSpan={TABLE_COL_COUNT} className="px-3 py-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {expanded ? (
                                <ChevronDown className="size-3.5 shrink-0 text-orange-600 dark:text-orange-400" />
                              ) : (
                                <ChevronRight className="size-3.5 shrink-0 text-orange-600 dark:text-orange-400" />
                              )}
                              {groupType === "device" ? (
                                <Smartphone className="size-3.5 shrink-0 text-orange-600" />
                              ) : null}
                              <p className="font-mono text-xs font-bold text-zinc-900 dark:text-foreground">
                                {group.label || group.ip || group.deviceFp}
                              </p>
                              <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-semibold text-orange-800 dark:bg-orange-950/50 dark:text-orange-300">
                                {groupType === "device" ? "shared device" : "shared IP"}
                              </span>
                              <span className="text-[11px] text-zinc-500">
                                {group.userCount} acct
                                {group.flaggedCount > 0 && (
                                  <span className="ml-1 inline-flex items-center gap-0.5 font-semibold text-orange-700 dark:text-orange-300">
                                    · <Flag className="size-3" /> {group.flaggedCount}
                                  </span>
                                )}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0 text-[10px] text-zinc-500 dark:text-zinc-400">
                              <Users className="size-3" />
                              #{groupIdx + 1}
                              {group.lastSeenAt && (
                                <span className="hidden sm:inline">
                                  · {new Date(group.lastSeenAt).toLocaleString("en-IN")}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>,
                    ];
                    if (expanded) {
                      group.users.forEach((user, idx) => {
                        rows.push(...buildUserRows(user, idx, {
                          showIp: true,
                          sharedIp: group.ip || null,
                          groupType,
                        }));
                      });
                    }
                    return rows;
                  })
                )
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={TABLE_COL_COUNT} className="py-12 text-center text-zinc-400 text-sm">No users found</td>
                </tr>
              ) : (
                users.flatMap((user, idx) => buildUserRows(user, idx))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile cards */}
        <div className="min-h-0 flex-1 divide-y divide-zinc-100 overflow-y-auto md:hidden dark:divide-border [scrollbar-width:thin]">
          {loading ? (
            <div className="py-16 text-center">
              <div className="inline-block size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            </div>
          ) : isFlaggedView ? (
            ipGroups.length === 0 ? (
              <p className="py-16 text-center text-sm text-zinc-400">No flagged IP groups found</p>
            ) : (
              ipGroups.map((group, groupIdx) => {
                const groupKey = group.key || group.ip || group.deviceFp;
                const groupType = group.type || "ip";
                const expanded = expandedIps[groupKey] ?? false;
                return (
                  <div key={groupKey} className={`divide-y divide-zinc-100 dark:divide-border${groupIdx > 0 ? " mt-2 border-t-2 border-orange-200/70 dark:border-orange-900/40" : ""}`}>
                    <button
                      type="button"
                      onClick={() => toggleIpGroup(groupKey)}
                      className={`w-full p-4 text-left ${IP_GROUP_HEADER} transition-colors`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-1.5 min-w-0">
                          {expanded ? (
                            <ChevronDown className="size-3.5 shrink-0 text-orange-600 dark:text-orange-400 mt-0.5" />
                          ) : (
                            <ChevronRight className="size-3.5 shrink-0 text-orange-600 dark:text-orange-400 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <p className="font-mono text-xs font-bold text-zinc-900 dark:text-foreground break-all">
                              {group.label || group.ip || group.deviceFp}
                            </p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                              {groupType === "device" ? "shared device" : "shared IP"} · {group.userCount} acct
                              {group.flaggedCount > 0 && (
                                <span className="ml-1 inline-flex items-center gap-0.5 font-semibold text-orange-700 dark:text-orange-300">
                                  · <Flag className="size-3" /> {group.flaggedCount}
                                </span>
                              )}
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 shrink-0">#{groupIdx + 1}</span>
                      </div>
                    </button>
                    {expanded && group.users.map((user) => (
                      <div key={user.id} className="p-3 space-y-2 bg-card">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 font-semibold text-[13px] text-zinc-900 dark:text-foreground">
                              <OnlineDot online={!!user.isOnline} />
                              {user.name}
                              {user.isDemo && (
                                <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold uppercase text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                                  Demo
                                </span>
                              )}
                              {user.ipFlagged && (
                                <span title="Shared IP flagged" className="inline-flex size-5 items-center justify-center rounded bg-orange-100 text-orange-600 dark:bg-orange-950/50">
                                  <Flag className="size-3" />
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 break-all">{[user.email, user.phone].filter(Boolean).join(" · ")}</p>
                            <ClientIdBadge clientId={user.clientId} className="mt-0.5" />
                            {formatUserLocation(user) ? (
                              <p className="mt-0.5 flex items-center gap-1 text-[10px] font-medium text-violet-600">
                                <MapPin className="size-3" />{formatUserLocation(user)}
                              </p>
                            ) : (
                              <p className="mt-0.5 text-[10px] text-zinc-400">State/city not recorded — fills on next login</p>
                            )}
                            <IpMatchRow label="Signed up on" value={user.signupIp || user.signup_ip} matched={!!user.matchedSignupIp || (!!group.ip && (user.signupIp || user.signup_ip) === group.ip)} />
                            <IpMatchRow label="Last IP" value={user.lastIp || user.last_ip} matched={!!user.matchedLastIp || (!!group.ip && (user.lastIp || user.last_ip) === group.ip)} />
                            {groupType === "device" && (
                              <IpMatchRow label="Device" value={user.lastDeviceFp || user.signupDeviceFp} matched />
                            )}
                            <button
                              type="button"
                              onClick={() => kickSessions(user.id, user.name)}
                              disabled={actionLoading[user.id]}
                              className={`mt-1 inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold ${ACTION_BTN.kick}`}
                            >
                              <LogOut className="size-3" /> Close sessions
                            </button>
                            <span className={`mt-0.5 inline-block rounded px-1 py-px text-[10px] font-bold uppercase ${roleBadgeClass(user.role)}`}>{user.role}</span>
                          </div>
                          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${STATUS_STYLES[user.status]}`}>
                            {STATUS_LABELS[user.status] || user.status}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                          {DISPLAY_COLUMNS.map(({ key, label }) => (
                            <div key={key} className="rounded-md bg-zinc-50 dark:bg-zinc-800/50 px-2 py-1.5">
                              <p className="text-[10px] text-zinc-500 dark:text-zinc-400">{label}</p>
                              <p className="font-mono font-medium text-zinc-800 dark:text-zinc-200">{displayWalletCell(user, key)}</p>
                            </div>
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {user.status === "pending" && (
                            <>
                              <button onClick={() => requestStatusChange(user, "approved")} disabled={actionLoading[user.id]}
                                className={`flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-semibold min-w-[5.5rem] ${ACTION_BTN.approve}`}>
                                <Check className="size-3.5" /> Approve
                              </button>
                              <button onClick={() => requestStatusChange(user, "rejected")} disabled={actionLoading[user.id]}
                                className={`flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-semibold min-w-[5.5rem] ${ACTION_BTN.reject}`}>
                                <X className="size-3.5" /> Reject
                              </button>
                            </>
                          )}
                          {user.status === "approved" && (
                            <button onClick={() => requestStatusChange(user, "suspended")} disabled={actionLoading[user.id]}
                              className={`flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-semibold ${ACTION_BTN.reject}`}>
                              <PauseCircle className="size-3.5" /> Suspend
                            </button>
                          )}
                          {(user.status === "rejected" || user.status === "suspended") && (
                            <button onClick={() => requestStatusChange(user, "approved")} disabled={actionLoading[user.id]}
                              className={`flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-semibold ${ACTION_BTN.approve}`}>
                              <ShieldCheck className="size-3.5" /> Re-approve
                            </button>
                          )}
                          {user.ipFlagged && (
                            <>
                              <button onClick={() => patchIpFlag(user.id, "clear_temp")} disabled={actionLoading[user.id]} title="Clear flag (temporary)"
                                className={`flex size-8 items-center justify-center rounded-md ${ACTION_BTN.flag}`}>
                                <Flag className="size-3.5" />
                              </button>
                              <button onClick={() => patchIpFlag(user.id, "clear_permanent")} disabled={actionLoading[user.id]} title="Clear forever (exempt)"
                                className={`flex size-8 items-center justify-center rounded-md ${ACTION_BTN.exempt}`}>
                                <ShieldOff className="size-3.5" />
                              </button>
                            </>
                          )}
                          <Link href={`/admin/users/${user.id}/report`} title="Report"
                            className="flex size-8 items-center justify-center rounded-md bg-zinc-800 dark:bg-zinc-200 text-white dark:text-zinc-900">
                            <FileText className="size-3.5" />
                          </Link>
                          <Link href={`/admin/users/${user.id}`}
                            className="flex items-center gap-1 rounded-md bg-primary/10 text-primary px-2 py-1.5 text-[11px] font-semibold">
                            <UserCog className="size-3.5" /> Manage
                          </Link>
                          {isSuperAdmin
                            && user.status === "approved"
                            && user.role !== "admin"
                            && user.role !== "super_admin" && (
                            <button
                              type="button"
                              onClick={() => loginAsUser(user)}
                              disabled={!!actionLoading[user.id]}
                              className="flex items-center gap-1 rounded-md bg-amber-500 px-2 py-1.5 text-[11px] font-semibold text-amber-950 disabled:opacity-50"
                            >
                              <LogIn className="size-3.5" /> Login as
                            </button>
                          )}
                          <button onClick={() => patchKyc(user.id, user.kyc_status === 1 ? 0 : 1)} disabled={actionLoading[user.id]} title="KYC"
                            className={`flex size-8 items-center justify-center rounded-md ${user.kyc_status === 1 ? "bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500"}`}>
                            <BadgeCheck className="size-3.5" />
                          </button>
                          <button onClick={() => {
                            setEditWallet(editWallet === user.id ? null : user.id);
                            setEditControls(null);
                          }} title="Wallet"
                            className={`flex size-8 items-center justify-center rounded-md ${editWallet === user.id ? "bg-primary text-white" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600"}`}>
                            <Pencil className="size-3.5" />
                          </button>
                          <button onClick={() => {
                            setEditControls(editControls === user.id ? null : user.id);
                            setEditWallet(null);
                          }} title="Controls"
                            className={`flex size-8 items-center justify-center rounded-md ${editControls === user.id ? "bg-primary text-white" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600"}`}>
                            <Sliders className="size-3.5" />
                          </button>
                        </div>
                        {editWallet === user.id && (
                          <div className="rounded-lg border border-zinc-200 dark:border-border bg-zinc-50 dark:bg-zinc-900/50 p-2.5">
                            <WalletEditor user={user} token={token} onSaved={onWalletSaved} variant="card" />
                          </div>
                        )}
                        {editControls === user.id && (
                          <div className="rounded-lg border border-zinc-200 dark:border-border bg-zinc-50 dark:bg-zinc-900/50 p-2.5">
                            <ControlsEditor user={user} token={token} onSaved={onControlsSaved} variant="card" />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })
            )
          ) : users.length === 0 ? (
            <p className="py-16 text-center text-sm text-zinc-400">No users found</p>
          ) : users.map((user) => (
            <div key={user.id} className="p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 font-semibold text-[13px] text-zinc-900 dark:text-foreground">
                    <OnlineDot online={!!user.isOnline} />
                    {user.name}
                    {user.isDemo && (
                      <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold uppercase text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                        Demo
                      </span>
                    )}
                    {user.ipFlagged && (
                      <span title="Shared IP flagged" className="inline-flex size-5 items-center justify-center rounded bg-orange-100 text-orange-600 dark:bg-orange-950/50">
                        <Flag className="size-3" />
                      </span>
                    )}
                    {user.ipFlagExempt && (
                      <span title="IP flag exempt" className="inline-flex size-5 items-center justify-center rounded bg-zinc-100 text-zinc-500 dark:bg-zinc-800">
                        <ShieldOff className="size-3" />
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 break-all">{[user.email, user.phone].filter(Boolean).join(" · ")}</p>
                  <ClientIdBadge clientId={user.clientId} className="mt-0.5" />
                  {user.lastIp && (
                    <p className="mt-0.5 font-mono text-[10px] text-zinc-500 dark:text-zinc-400">{user.lastIp}</p>
                  )}
                  <span className={`mt-0.5 inline-block rounded px-1 py-px text-[10px] font-bold uppercase ${roleBadgeClass(user.role)}`}>{user.role}</span>
                </div>
                <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${STATUS_STYLES[user.status]}`}>
                  {STATUS_LABELS[user.status] || user.status}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                {DISPLAY_COLUMNS.map(({ key, label }) => (
                  <div key={key} className="rounded-md bg-zinc-50 dark:bg-zinc-800/50 px-2 py-1.5">
                    <p className="text-[10px] text-zinc-500 dark:text-zinc-400">{label}</p>
                    <p className="font-mono font-medium text-zinc-800 dark:text-zinc-200">{displayWalletCell(user, key)}</p>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-1">
                {user.status === "pending" && (
                  <>
                    <button onClick={() => requestStatusChange(user, "approved")} disabled={actionLoading[user.id]}
                      className={`flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-semibold min-w-[5.5rem] ${ACTION_BTN.approve}`}>
                      <Check className="size-3.5" /> Approve
                    </button>
                    <button onClick={() => requestStatusChange(user, "rejected")} disabled={actionLoading[user.id]}
                      className={`flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-semibold min-w-[5.5rem] ${ACTION_BTN.reject}`}>
                      <X className="size-3.5" /> Reject
                    </button>
                  </>
                )}
                {user.status === "approved" && (
                  <button onClick={() => requestStatusChange(user, "suspended")} disabled={actionLoading[user.id]}
                    className={`flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-semibold ${ACTION_BTN.reject}`}>
                    <PauseCircle className="size-3.5" /> Suspend
                  </button>
                )}
                {(user.status === "rejected" || user.status === "suspended") && (
                  <button onClick={() => requestStatusChange(user, "approved")} disabled={actionLoading[user.id]}
                    className={`flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-semibold ${ACTION_BTN.approve}`}>
                    <ShieldCheck className="size-3.5" /> Re-approve
                  </button>
                )}
                {user.ipFlagged && (
                  <>
                    <button onClick={() => patchIpFlag(user.id, "clear_temp")} disabled={actionLoading[user.id]} title="Clear flag (temporary)"
                      className={`flex size-8 items-center justify-center rounded-md ${ACTION_BTN.flag}`}>
                      <Flag className="size-3.5" />
                    </button>
                    <button onClick={() => patchIpFlag(user.id, "clear_permanent")} disabled={actionLoading[user.id]} title="Clear forever (exempt)"
                      className={`flex size-8 items-center justify-center rounded-md ${ACTION_BTN.exempt}`}>
                      <ShieldOff className="size-3.5" />
                    </button>
                  </>
                )}
                <Link href={`/admin/users/${user.id}/report`} title="Report"
                  className="flex size-8 items-center justify-center rounded-md bg-zinc-800 dark:bg-zinc-200 text-white dark:text-zinc-900">
                  <FileText className="size-3.5" />
                </Link>
                <Link href={`/admin/users/${user.id}`}
                  title="Open user manage page — profile, wallet, trades, positions, and settings"
                  className="flex items-center gap-1 rounded-md bg-primary/10 text-primary px-2 py-1.5 text-[11px] font-semibold">
                  <UserCog className="size-3.5" /> Manage
                </Link>
                <Link href={`/admin/users/${user.id}?tab=trades`} title="Trade history — view this user’s past trades and orders"
                  className="flex size-8 items-center justify-center rounded-md bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                  <History className="size-3.5" />
                </Link>
                <Link href={`/admin/users/${user.id}?tab=positions`} title="Open positions — live LTP and unrealized P&L"
                  className="flex size-8 items-center justify-center rounded-md bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                  <Briefcase className="size-3.5" />
                </Link>
                <Link href={`/admin/users/${user.id}?tab=funding`} title="Funding history — deposits and withdrawals for this user"
                  className="flex size-8 items-center justify-center rounded-md bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                  <ArrowDownToLine className="size-3.5" />
                </Link>
                {isSuperAdmin
                  && user.status === "approved"
                  && user.role !== "admin"
                  && user.role !== "super_admin" && (
                  <button
                    type="button"
                    onClick={() => loginAsUser(user)}
                    disabled={!!actionLoading[user.id]}
                    className="flex items-center gap-1 rounded-md bg-amber-500 px-2 py-1.5 text-[11px] font-semibold text-amber-950 disabled:opacity-50"
                  >
                    <LogIn className="size-3.5" /> Login as
                  </button>
                )}
                <button onClick={() => patchKyc(user.id, user.kyc_status === 1 ? 0 : 1)} disabled={actionLoading[user.id]} title="KYC"
                  className={`flex size-8 items-center justify-center rounded-md ${user.kyc_status === 1 ? "bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500"}`}>
                  <BadgeCheck className="size-3.5" />
                </button>
                <button onClick={() => {
                  setEditWallet(editWallet === user.id ? null : user.id);
                  setEditControls(null);
                }} title="Wallet"
                  className={`flex size-8 items-center justify-center rounded-md ${editWallet === user.id ? "bg-primary text-white" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600"}`}>
                  <Pencil className="size-3.5" />
                </button>
                <button onClick={() => {
                  setEditControls(editControls === user.id ? null : user.id);
                  setEditWallet(null);
                }} title="Controls"
                  className={`flex size-8 items-center justify-center rounded-md ${editControls === user.id ? "bg-primary text-white" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600"}`}>
                  <Sliders className="size-3.5" />
                </button>
              </div>
              {editWallet === user.id && (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-2.5">
                  <WalletEditor user={user} token={token} onSaved={onWalletSaved} variant="card" />
                </div>
              )}
              {editControls === user.id && (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-2.5">
                  <ControlsEditor user={user} token={token} onSaved={onControlsSaved} variant="card" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {showCreateUser && (
        <CreateUserModal
          token={token}
          onClose={() => setShowCreateUser(false)}
          onCreated={() => {
            setShowCreateUser(false);
            load();
          }}
        />
      )}

      <AccountStatusConfirmModal
        open={!!statusConfirm}
        user={statusConfirm?.user}
        nextStatus={statusConfirm?.nextStatus}
        loading={!!(statusConfirm?.user && actionLoading[statusConfirm.user.id])}
        onCancel={() => setStatusConfirm(null)}
        onConfirm={() => {
          if (!statusConfirm) return;
          patchStatus(statusConfirm.user.id, statusConfirm.nextStatus);
        }}
      />
    </div>
  );
}

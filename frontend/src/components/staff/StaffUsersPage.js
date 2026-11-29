"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search, Eye, RefreshCw } from "lucide-react";
import { getClientApiBase } from "@/lib/apiBase";
import OnlineDot, { formatLastSeen } from "@/components/OnlineDot";
import ClientIdBadge from "@/components/ClientIdBadge";

const STATUS_STYLES = {
  pending: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
  approved: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
  rejected: "bg-red-100 text-red-600 dark:bg-red-950/50 dark:text-red-300",
};

const FILTERS = [
  { id: "", label: "All clients" },
  { id: "never_deposited", label: "Never deposited" },
  { id: "has_deposited", label: "Has deposited" },
  { id: "zero_balance", label: "Zero balance" },
  { id: "pending_kyc", label: "KYC pending" },
];

const PERIODS = [
  { id: "", label: "Any time" },
  { id: "today", label: "Registered today" },
  { id: "7d", label: "Last 7 days" },
  { id: "30d", label: "Last 30 days" },
  { id: "90d", label: "Last 90 days" },
];

const STATUSES = [
  { id: "", label: "Any status" },
  { id: "approved", label: "Active" },
  { id: "pending", label: "Pending" },
  { id: "rejected", label: "Banned" },
];

function formatJoined(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "—";
  const absolute = d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const time = d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  let relative = "Today";
  if (days === 1) relative = "Yesterday";
  else if (days > 1 && days < 30) relative = `${days}d ago`;
  else if (days >= 30) relative = absolute;
  return { absolute, time, relative };
}

function fmtMoney(n) {
  return Number(n || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function StaffUsersPage({ role }) {
  const searchParams = useSearchParams();
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filter, setFilter] = useState(searchParams.get("filter") || "");
  const [period, setPeriod] = useState(searchParams.get("period") || "");
  const [status, setStatus] = useState(searchParams.get("status") || "");
  const [online, setOnline] = useState(searchParams.get("online") || "");
  const [counts, setCounts] = useState({ total: 0, online: 0, offline: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setFilter(searchParams.get("filter") || "");
    setPeriod(searchParams.get("period") || "");
    setStatus(searchParams.get("status") || "");
    setOnline(searchParams.get("online") || "");
  }, [searchParams]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadUsers = () => {
    setLoading(true);
    setError("");
    const token = localStorage.getItem("token");
    if (!token) return;

    const params = new URLSearchParams();
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (filter) params.set("filter", filter);
    if (period) params.set("period", period);
    if (status) params.set("status", status);
    if (online) params.set("online", online);

    fetch(`${getClientApiBase()}/api/staff/users?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => {
        if (!r.ok) throw new Error("Failed to load users");
        return r.json();
      })
      .then((data) => {
        setUsers(data.users || []);
        setCounts({
          total: Number(data.totalCount) || 0,
          online: Number(data.onlineCount) || 0,
          offline: Number(data.offlineCount) || 0,
        });
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, filter, period, status, online]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {/* Header + filters stay fixed */}
      <div className="shrink-0 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-foreground">Clients</h1>
            <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">
              {counts.total} client{counts.total === 1 ? "" : "s"} ·{" "}
              <span className="font-medium text-emerald-600">{counts.online} online</span> ·{" "}
              <span>{counts.offline} offline</span>
              {filter || period || status || online ? " matching filters" : " in your queue"}
            </p>
          </div>
          <button
            type="button"
            onClick={loadUsers}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-card px-3 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 dark:border-border dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <RefreshCw className="size-3.5" />
            Refresh
          </button>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-card p-3 shadow-sm dark:border-border space-y-2.5">
          <div className="flex items-center rounded-xl border border-zinc-200 bg-zinc-50/80 px-3 py-2 dark:border-border dark:bg-zinc-900/50">
            <Search className="mr-2 size-4 shrink-0 text-zinc-400" />
            <input
              type="text"
              placeholder="Search name, email, phone, client ID…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-foreground"
            />
          </div>

          <div className="flex flex-wrap gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:thin]">
            {FILTERS.map((f) => (
              <button
                key={f.id || "all"}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  filter === f.id
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-border dark:bg-zinc-900 dark:text-zinc-300"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "", label: "All", count: counts.total },
              { id: "1", label: "Online", count: counts.online },
              { id: "0", label: "Offline", count: counts.offline },
            ].map((item) => (
              <button
                key={`presence-${item.id || "all"}`}
                type="button"
                onClick={() => setOnline(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  online === item.id
                    ? "bg-primary text-white"
                    : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-border dark:bg-zinc-900 dark:text-zinc-300"
                }`}
              >
                {item.id !== "" && <OnlineDot online={item.id === "1"} />}
                {item.label} ({item.count})
              </button>
            ))}
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-xs font-medium text-zinc-500">
              Registration period
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                className="mt-1 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-primary dark:border-border dark:bg-zinc-900 dark:text-foreground"
              >
                {PERIODS.map((p) => (
                  <option key={p.id || "any"} value={p.id}>{p.label}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-zinc-500">
              Account status
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="mt-1 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-primary dark:border-border dark:bg-zinc-900 dark:text-foreground"
              >
                {STATUSES.map((s) => (
                  <option key={s.id || "any"} value={s.id}>{s.label}</option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/20 dark:border-red-900 dark:text-red-400">
            {error}
          </div>
        )}
      </div>

      {/* Table / cards — internal scroll only */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-card shadow-sm dark:border-border">
        {loading && users.length === 0 ? (
          <div className="flex flex-1 items-center justify-center py-16">
            <div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : users.length === 0 ? (
          <div className="flex flex-1 items-center justify-center border-dashed py-16 text-center">
            <p className="text-sm text-zinc-500 dark:text-zinc-400">No clients match these filters.</p>
          </div>
        ) : (
          <>
            <div className="hidden min-h-0 flex-1 overflow-auto md:block [scrollbar-width:thin]">
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:border-border dark:bg-zinc-900 dark:text-zinc-400">
                  <tr>
                    <th className="px-5 py-3">Client</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Registered</th>
                    <th className="px-5 py-3">Deposits</th>
                    <th className="px-5 py-3 text-right">Balance</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-border">
                  {users.map((u) => {
                    const joined = formatJoined(u.createdAt);
                    return (
                      <tr key={u.id} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/20">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-foreground">
                            <OnlineDot online={!!u.isOnline} />
                            {u.name}
                          </div>
                          <ClientIdBadge clientId={u.clientId} className="mt-0.5" />
                          <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                            {u.email || "—"}
                            {u.phone ? ` · ${u.phone}` : ""}
                          </div>
                          <div className={`mt-1 text-[11px] ${u.isOnline ? "text-emerald-600" : "text-zinc-400"}`}>
                            {u.isOnline ? "Online" : formatLastSeen(u.lastSeenAt)}
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                              STATUS_STYLES[u.status] || "bg-zinc-100 text-zinc-600"
                            }`}
                          >
                            {u.status}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="font-medium text-zinc-800 dark:text-zinc-200">{joined.relative}</div>
                          <div className="text-[11px] text-zinc-400">
                            {joined.absolute} · {joined.time}
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          {u.hasDeposited ? (
                            <div>
                              <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                                {u.depositCount} deposit{u.depositCount === 1 ? "" : "s"}
                              </span>
                              {u.lastDepositAt && (
                                <div className="mt-1 text-[11px] text-zinc-400">
                                  Last {new Date(u.lastDepositAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                              Never deposited
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-xs text-zinc-700 dark:text-zinc-300">
                          ₹{fmtMoney(u.mainWalletBalance)}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <Link
                            href={`/${role}-panel/users/${u.id}`}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:opacity-95"
                          >
                            <Eye className="size-3.5" />
                            Open
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="min-h-0 flex-1 divide-y divide-zinc-100 overflow-y-auto md:hidden dark:divide-border [scrollbar-width:thin]">
              {users.map((u) => {
                const joined = formatJoined(u.createdAt);
                return (
                  <div key={u.id} className="p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-foreground">
                          <OnlineDot online={!!u.isOnline} />
                          <span className="truncate">{u.name}</span>
                        </div>
                        <ClientIdBadge clientId={u.clientId} className="mt-0.5" />
                        <p className="mt-0.5 truncate text-xs text-zinc-500">
                          {u.email || "—"}
                          {u.phone ? ` · ${u.phone}` : ""}
                        </p>
                        <p className={`mt-1 text-[11px] ${u.isOnline ? "text-emerald-600" : "text-zinc-400"}`}>
                          {u.isOnline ? "Online" : formatLastSeen(u.lastSeenAt)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                          STATUS_STYLES[u.status] || "bg-zinc-100 text-zinc-600"
                        }`}
                      >
                        {u.status}
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                      <div className="rounded-lg bg-zinc-50 px-2 py-1.5 dark:bg-zinc-800/50">
                        <p className="text-zinc-400">Joined</p>
                        <p className="font-medium text-zinc-800 dark:text-zinc-200">{joined.relative}</p>
                      </div>
                      <div className="rounded-lg bg-zinc-50 px-2 py-1.5 dark:bg-zinc-800/50">
                        <p className="text-zinc-400">Balance</p>
                        <p className="font-mono font-medium text-zinc-800 dark:text-zinc-200">₹{fmtMoney(u.mainWalletBalance)}</p>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      {u.hasDeposited ? (
                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          {u.depositCount} deposit{u.depositCount === 1 ? "" : "s"}
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                          Never deposited
                        </span>
                      )}
                      <Link
                        href={`/${role}-panel/users/${u.id}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-[11px] font-semibold text-white"
                      >
                        <Eye className="size-3" /> Open
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

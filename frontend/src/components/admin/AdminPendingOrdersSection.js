"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Clock, Search, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import UserFilterBar from "@/components/admin/UserFilterBar";
import ClientIdBadge from "@/components/ClientIdBadge";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

const KIND_FILTERS = [
  { id: "all", label: "All orders" },
  { id: "limit", label: "New position only" },
  { id: "sl_tp", label: "SL / TP exit only" },
];

const MARKET_LABELS = {
  options: "Options",
  stocks: "Stocks",
  crypto: "Crypto",
  forex: "Forex",
  comex: "COMEX",
  indices: "Indices",
  us_stocks: "US Stocks",
};

function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return Number.isFinite(num)
    ? "₹" + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 })
    : "—";
}

function fmtDate(s) {
  if (!s) return "—";
  try {
    return new Date(s).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return String(s);
  }
}

function PurposeBadge({ order }) {
  const isExit = order.orderPurpose === "exit_sl_tp" || order.positionId != null;
  if (isExit) {
    return (
      <div className="space-y-0.5">
        <span className="inline-flex rounded-md bg-violet-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-800 dark:bg-violet-950/50 dark:text-violet-300">
          SL / TP exit
        </span>
        <p className="text-[10px] text-zinc-500 leading-snug">
          Closes open position #{order.positionId}
        </p>
        {order.exitTypeLabel ? (
          <p className="text-[10px] font-medium text-violet-700 dark:text-violet-300">{order.exitTypeLabel}</p>
        ) : null}
      </div>
    );
  }
  return (
    <div className="space-y-0.5">
      <span className="inline-flex rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
        New position
      </span>
      <p className="text-[10px] text-zinc-500 leading-snug">
        Limit order — opens when price hits target
      </p>
      <p className="text-[10px] font-medium text-amber-700 dark:text-amber-300">
        {order.orderKindLabel || (order.side === "BUY" ? "Buy limit" : "Sell limit")}
      </p>
    </div>
  );
}

export default function AdminPendingOrdersSection() {
  const [orders, setOrders] = useState([]);
  const [usersWithOrders, setUsersWithOrders] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 40, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [kindFilter, setKindFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [searchInput, setSearchInput] = useState("");

  const fetchOrders = (page = 1) => {
    setLoading(true);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", "40");
    if (selectedUserId) params.set("user_id", selectedUserId);
    if (searchTerm.trim()) params.set("search", searchTerm.trim());
    if (kindFilter !== "all") params.set("kind", kindFilter);
    fetch(`${API_BASE}/api/admin/pending-orders?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token()}` },
    })
      .then((r) => safeJson(r, { orders: [], usersWithOrders: [], pagination: {} }))
      .then((d) => {
        setOrders(d.orders || []);
        setUsersWithOrders(d.usersWithOrders || []);
        setPagination(d.pagination || { page: 1, limit: 40, total: 0, totalPages: 1 });
      })
      .catch(() => {
        setOrders([]);
        setPagination({ page: 1, limit: 40, total: 0, totalPages: 1 });
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchOrders(1);
  }, [selectedUserId, searchTerm, kindFilter]);

  const handleSearch = (e) => {
    e?.preventDefault?.();
    setSearchTerm(searchInput);
  };

  const goToPage = (page) => {
    if (page < 1 || page > pagination.totalPages) return;
    fetchOrders(page);
  };

  const { page, totalPages, total } = pagination;
  const exitCount = orders.filter((o) => o.orderPurpose === "exit_sl_tp" || o.positionId).length;
  const newCount = orders.length - exitCount;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 px-4 py-3 text-xs text-zinc-600 dark:border-border dark:bg-zinc-900/40 dark:text-zinc-400">
        <p className="font-semibold text-zinc-800 dark:text-zinc-200">What each order means</p>
        <ul className="mt-2 space-y-1 list-disc pl-4">
          <li><strong className="text-amber-700">New position</strong> — limit order waiting to open a fresh buy/short (not linked to any open position).</li>
          <li><strong className="text-violet-700">SL / TP exit</strong> — linked to an open position; triggers take-profit and/or stop-loss to close it.</li>
        </ul>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {KIND_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setKindFilter(f.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              kindFilter === f.id
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                : "border border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-border dark:text-zinc-400"
            }`}
          >
            {f.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => fetchOrders(page)}
          disabled={loading}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 disabled:opacity-50 dark:border-border dark:text-zinc-300"
        >
          <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      <form onSubmit={handleSearch} className="relative w-full lg:max-w-md">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search user, client ID, instrument…"
          className="w-full rounded-lg border border-zinc-200 bg-white py-2.5 pl-10 pr-24 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-900/80"
        />
        <button
          type="submit"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
        >
          Search
        </button>
      </form>

      <UserFilterBar
        users={usersWithOrders}
        selectedUserId={selectedUserId}
        onSelect={setSelectedUserId}
        allLabel="All users"
        emptyMessage="No users with pending orders"
        loading={loading}
        alwaysShowSearch
      />

      {!loading && orders.length > 0 && (
        <p className="text-xs text-zinc-500">
          Showing {orders.length} on this page · {newCount} new position · {exitCount} SL/TP exit
        </p>
      )}

      <div className="rounded-xl border border-zinc-200 bg-card shadow-sm overflow-hidden dark:border-border">
        {loading ? (
          <div className="flex justify-center py-16">
            <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : orders.length === 0 ? (
          <div className="py-16 text-center text-zinc-500">
            <Clock className="mx-auto mb-3 size-12 text-zinc-300" />
            <p>No pending orders match your filters</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/80 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:bg-zinc-900/40 dark:border-border">
                  <th className="px-3 py-2.5">User</th>
                  <th className="px-3 py-2.5 min-w-[140px]">Purpose</th>
                  <th className="px-3 py-2.5">Market</th>
                  <th className="px-3 py-2.5">Instrument</th>
                  <th className="px-3 py-2.5">Side</th>
                  <th className="px-3 py-2.5 text-right">Lots</th>
                  <th className="px-3 py-2.5 text-right">Target (TP)</th>
                  <th className="px-3 py-2.5 text-right">Stop Loss</th>
                  <th className="px-3 py-2.5 text-right">Margin</th>
                  <th className="px-3 py-2.5">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-border">
                {orders.map((o) => {
                  const isExit = o.orderPurpose === "exit_sl_tp" || o.positionId != null;
                  return (
                    <tr key={`${o.source}-${o.id}`} className="hover:bg-zinc-50/60 dark:hover:bg-zinc-900/40">
                      <td className="px-3 py-2.5">
                        <Link href={`/admin/users/${o.userId}?tab=positions`} className="font-medium text-primary hover:underline">
                          {o.userName || o.userEmail || `#${o.userId}`}
                        </Link>
                        <ClientIdBadge clientId={o.clientId} textClassName="block font-mono text-[10px] text-zinc-500 mt-0.5" />
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <PurposeBadge order={o} />
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                          {MARKET_LABELS[String(o.market || "").toLowerCase()] || o.market || o.source}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 align-top font-medium text-zinc-900 dark:text-foreground max-w-[180px] truncate" title={o.displayName}>
                        {o.displayName || "—"}
                      </td>
                      <td className={`px-3 py-2.5 align-top text-xs font-semibold ${o.side === "SELL" ? "text-red-600" : "text-emerald-700"}`}>
                        {o.side}
                      </td>
                      <td className="px-3 py-2.5 align-top text-right tabular-nums">{o.lots ?? "—"}</td>
                      <td className="px-3 py-2.5 align-top text-right font-mono text-xs">
                        {isExit && (o.hasTp || o.triggerPrice != null) ? (
                          <span className="text-emerald-600">{fmt(o.triggerPrice)}</span>
                        ) : !isExit && o.triggerPrice != null ? (
                          <span className="text-emerald-600">{fmt(o.triggerPrice)}</span>
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 align-top text-right font-mono text-xs">
                        {isExit && (o.hasSl || o.stopLossPrice != null) ? (
                          <span className="text-red-600">{fmt(o.stopLossPrice)}</span>
                        ) : !isExit && o.stopLossPrice != null ? (
                          <span className="text-red-600">{fmt(o.stopLossPrice)}</span>
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 align-top text-right tabular-nums">
                        {isExit ? <span className="text-zinc-400 text-xs">N/A</span> : fmt(o.totalAmount)}
                      </td>
                      <td className="px-3 py-2.5 align-top text-xs text-zinc-500 whitespace-nowrap">{fmtDate(o.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-600">
          <p>
            Page {page} of {totalPages} · {total} pending order{total === 1 ? "" : "s"}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => goToPage(page - 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold disabled:opacity-50 dark:border-border"
            >
              <ChevronLeft className="size-4" /> Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => goToPage(page + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold disabled:opacity-50 dark:border-border"
            >
              Next <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

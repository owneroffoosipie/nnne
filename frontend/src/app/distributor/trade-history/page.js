"use client";

import { useEffect, useState, useCallback, Fragment } from "react";
import {
  History,
  RefreshCw,
  Search,
  User,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Clock,
  Filter,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getDistributorToken } from "@/lib/panelSession";
import UserFilterBar from "@/components/admin/UserFilterBar";
import CloseReasonBadge from "@/components/admin/CloseReasonBadge";

const API_BASE = "";
const token = () => getDistributorToken();

function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num) ? "—" : "₹" + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtNum(n, decimals = 2) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num) ? "—" : num.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function fmtDate(s) {
  if (!s) return "—";
  try {
    return new Date(s).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return String(s);
  }
}

function pnlColor(pnl) {
  if (pnl == null) return "text-zinc-500";
  const n = Number(pnl);
  if (n > 0) return "text-emerald-600";
  if (n < 0) return "text-red-600";
  return "text-zinc-600";
}

const SEGMENT_LABELS = {
  stock: "Stock",
  option: "Option",
  future: "Future",
  mcx: "MCX",
};

const STATUS_STYLES = {
  open: "bg-amber-50 text-amber-700 border-amber-200",
  closed: "bg-zinc-100 text-zinc-700 border-zinc-200",
};

export default function DistributorTradeHistoryPage() {
  const [trades, setTrades] = useState([]);
  const [usersWithTrades, setUsersWithTrades] = useState([]);
  const [summary, setSummary] = useState({ totalTrades: 0, closedCount: 0, openCount: 0, totalPnl: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [segmentFilter, setSegmentFilter] = useState("all");
  const [expandedId, setExpandedId] = useState(null);
  const [error, setError] = useState("");

  const fetchTrades = useCallback((page = 1) => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", "25");
    if (selectedUserId) params.set("user_id", selectedUserId);
    if (searchTerm.trim()) params.set("search", searchTerm.trim());
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (segmentFilter !== "all") params.set("segment", segmentFilter);

    fetch(`${API_BASE}/api/distributor/trade-history?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token()}` },
    })
      .then(async (r) => {
        const d = await safeJson(r, null);
        if (!r.ok) throw new Error(d?.error || `Request failed (${r.status})`);
        return d || {};
      })
      .then((d) => {
        setTrades(d.trades || []);
        setUsersWithTrades(d.usersWithTrades || []);
        setSummary(d.summary || { totalTrades: 0, closedCount: 0, openCount: 0, totalPnl: 0 });
        setPagination(d.pagination || { page: 1, limit: 25, total: 0, totalPages: 1 });
      })
      .catch((err) => {
        setTrades([]);
        setError(err?.message || "Failed to load trade history");
        setPagination({ page: 1, limit: 25, total: 0, totalPages: 1 });
      })
      .finally(() => setLoading(false));
  }, [selectedUserId, searchTerm, statusFilter, segmentFilter]);

  useEffect(() => {
    fetchTrades(1);
  }, [fetchTrades]);

  const handleSearch = (e) => {
    e?.preventDefault?.();
    setSearchTerm(searchInput);
  };

  const goToPage = (page) => {
    if (page < 1 || page > pagination.totalPages) return;
    fetchTrades(page);
  };

  const { page, totalPages, total, limit } = pagination;

  const qtyLabel = (t) => {
    if (t.quantity == null) return "—";
    if (t.segment === "stock") return `${fmtNum(t.quantity, 0)} shares`;
    const ls = t.lotSize ? ` × ${t.lotSize}` : "";
    return `${fmtNum(t.quantity, t.quantity % 1 ? 2 : 0)} lot${Number(t.quantity) !== 1 ? "s" : ""}${ls}`;
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">Trade History</h1>
          <p className="text-sm text-zinc-500 mt-1">Read-only trade history for your referred users</p>
        </div>
        <button
          onClick={() => fetchTrades(page)}
          disabled={loading}
          className="flex items-center gap-2 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60"
        >
          <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-card p-4">
          <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">Total trades</p>
          <p className="mt-1 text-2xl font-bold text-zinc-900 tabular-nums">{summary.totalTrades}</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-card p-4">
          <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">Open</p>
          <p className="mt-1 text-2xl font-bold text-amber-600 tabular-nums">{summary.openCount}</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-card p-4">
          <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">Closed</p>
          <p className="mt-1 text-2xl font-bold text-zinc-800 tabular-nums">{summary.closedCount}</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-card p-4">
          <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">Filtered P&amp;L</p>
          <p className={`mt-1 text-2xl font-bold tabular-nums ${pnlColor(summary.totalPnl)}`}>{fmt(summary.totalPnl)}</p>
        </div>
      </div>

      <div className="mb-6 space-y-4">
        <UserFilterBar
          users={usersWithTrades}
          selectedUserId={selectedUserId}
          onSelect={setSelectedUserId}
          allLabel="All users"
        />

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Filter className="size-4 text-zinc-400" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-800 outline-none focus:border-primary"
            >
              <option value="all">All status</option>
              <option value="open">Open only</option>
              <option value="closed">Closed only</option>
            </select>
            <select
              value={segmentFilter}
              onChange={(e) => setSegmentFilter(e.target.value)}
              className="rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-800 outline-none focus:border-primary"
            >
              <option value="all">All segments</option>
              <option value="stock">Stocks</option>
              <option value="option">Options</option>
              <option value="future">Futures</option>
              <option value="mcx">MCX</option>
            </select>
          </div>
        </div>

        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2 w-full max-w-lg">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-zinc-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search instrument, user, description…"
              className="w-full rounded-lg border border-zinc-200 pl-9 pr-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
          </div>
          <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:opacity-90">
            Search
          </button>
        </form>
      </div>

      <div className="rounded-xl bg-card border border-zinc-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : trades.length === 0 ? (
          <div className="py-16 text-center text-zinc-500">
            <History className="size-12 mx-auto mb-3 text-zinc-300" />
            <p>No trades found</p>
          </div>
        ) : (
          <>
            <div className="hidden xl:block overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/80">
                    <th className="text-left px-3 py-3 font-semibold text-zinc-700">User</th>
                    <th className="text-left px-3 py-3 font-semibold text-zinc-700">Instrument</th>
                    <th className="text-left px-3 py-3 font-semibold text-zinc-700">Side</th>
                    <th className="text-left px-3 py-3 font-semibold text-zinc-700">Qty</th>
                    <th className="text-right px-3 py-3 font-semibold text-zinc-700">Entry</th>
                    <th className="text-right px-3 py-3 font-semibold text-zinc-700">Exit</th>
                    <th className="text-left px-3 py-3 font-semibold text-zinc-700">Entry time</th>
                    <th className="text-left px-3 py-3 font-semibold text-zinc-700">Exit time</th>
                    <th className="text-left px-3 py-3 font-semibold text-zinc-700">Open for</th>
                    <th className="text-right px-3 py-3 font-semibold text-zinc-700">Margin</th>
                    <th className="text-right px-3 py-3 font-semibold text-zinc-700">P&amp;L</th>
                    <th className="text-left px-3 py-3 font-semibold text-zinc-700">Closed by</th>
                    <th className="text-left px-3 py-3 font-semibold text-zinc-700">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {trades.map((t) => (
                    <Fragment key={t.id}>
                      <tr
                        className="border-b border-zinc-100 hover:bg-zinc-50/50 cursor-pointer"
                        onClick={() => setExpandedId(expandedId === t.id ? null : t.id)}
                      >
                        <td className="px-3 py-3">
                          <span className="font-medium text-zinc-900">{t.userName || t.userEmail}</span>
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-medium text-zinc-900 max-w-[200px] truncate">{t.instrumentName}</p>
                          <p className="text-xs text-zinc-500">{SEGMENT_LABELS[t.segment] || t.segment}</p>
                        </td>
                        <td className="px-3 py-3">
                          <span className={`text-xs font-semibold ${t.side === "SELL" ? "text-red-600" : "text-emerald-700"}`}>
                            {t.side || "—"}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-zinc-700 text-xs">{qtyLabel(t)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{fmtNum(t.entryPrice)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{t.exitPrice != null ? fmtNum(t.exitPrice) : "—"}</td>
                        <td className="px-3 py-3 text-xs text-zinc-600 whitespace-nowrap">{fmtDate(t.entryTime)}</td>
                        <td className="px-3 py-3 text-xs text-zinc-600 whitespace-nowrap">{fmtDate(t.exitTime)}</td>
                        <td className="px-3 py-3">
                          <span className="inline-flex items-center gap-1 text-xs text-zinc-600">
                            <Clock className="size-3" />
                            {t.holdingLabel}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-zinc-700">{fmt(t.marginUsed)}</td>
                        <td className={`px-3 py-3 text-right tabular-nums font-semibold ${pnlColor(t.pnl)}`}>
                          {t.pnl != null ? (
                            <span className="inline-flex items-center gap-0.5 justify-end">
                              {Number(t.pnl) > 0 ? <TrendingUp className="size-3.5" /> : Number(t.pnl) < 0 ? <TrendingDown className="size-3.5" /> : null}
                              {fmt(t.pnl)}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <CloseReasonBadge
                            closeReason={t.closeReason}
                            closeReasonLabel={t.closeReasonLabel}
                            status={t.status}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <span className={`rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLES[t.status] || ""}`}>
                            {t.status}
                          </span>
                        </td>
                      </tr>
                      {expandedId === t.id && (
                        <tr className="bg-zinc-50/80 border-b border-zinc-100">
                          <td colSpan={13} className="px-4 py-3 text-xs text-zinc-600 space-y-1">
                            {t.entryDescription && <p><span className="font-semibold text-zinc-700">Entry:</span> {t.entryDescription}</p>}
                            {t.exitDescription && <p><span className="font-semibold text-zinc-700">Exit:</span> {t.exitDescription}</p>}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="xl:hidden divide-y divide-zinc-100">
              {trades.map((t) => (
                <div
                  key={t.id}
                  className="p-4 space-y-2 text-sm"
                  onClick={() => setExpandedId(expandedId === t.id ? null : t.id)}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-zinc-900 truncate">{t.instrumentName}</p>
                      <p className="text-xs text-zinc-500">{t.userName || t.userEmail}</p>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLES[t.status] || ""}`}>
                      {t.status}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                    <span className="text-zinc-500">P&amp;L</span>
                    <span className={`text-right tabular-nums font-semibold ${pnlColor(t.pnl)}`}>{fmt(t.pnl)}</span>
                    <span className="text-zinc-500">Open for</span>
                    <span className="text-right">{t.holdingLabel}</span>
                  </div>
                </div>
              ))}
            </div>

            {totalPages > 1 && (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-zinc-200 px-4 py-3">
                <p className="text-sm text-zinc-500">
                  Showing {(page - 1) * limit + 1}–{Math.min(page * limit, total)} of {total}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => goToPage(page - 1)}
                    disabled={page <= 1}
                    className="flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                  >
                    <ChevronLeft className="size-4" />
                    Previous
                  </button>
                  <span className="text-sm text-zinc-600 px-2">Page {page} of {totalPages}</span>
                  <button
                    onClick={() => goToPage(page + 1)}
                    disabled={page >= totalPages}
                    className="flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                  >
                    Next
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

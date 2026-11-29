"use client";

import { useEffect, useState, useCallback, useRef, Fragment } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  History,
  RefreshCw,
  Search,
  TrendingUp,
  TrendingDown,
  Clock,
  Receipt,
  Filter,
  X,
  ListTree,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import AdminOrdersSection from "@/components/admin/AdminOrdersSection";
import PositionTimelineDrawer from "@/components/admin/PositionTimelineDrawer";
import CloseReasonBadge from "@/components/admin/CloseReasonBadge";
import UserFilterBar from "@/components/admin/UserFilterBar";
import ClientIdBadge from "@/components/ClientIdBadge";

const API_BASE = "";
const CHUNK_SIZE = 40;
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num)
    ? "—"
    : "₹" + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

function fmtDate(s) {
  if (!s) return "—";
  try {
    return new Date(s).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return String(s);
  }
}

function fmtEntryTime(t) {
  return fmtDate(t?.entryTime);
}

function fmtExitPrice(t) {
  if (t?.exitPrice == null) return "—";
  return (
    <span className="inline-flex items-center gap-1 justify-end">
      {fmt(t.exitPrice)}
      {t.liveMark && (
        <span className="rounded bg-emerald-100 px-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
          live
        </span>
      )}
    </span>
  );
}

function fmtExitTime(t) {
  if (t?.status === "open") return "Still open";
  if (!t?.exitTime) return "—";
  return fmtDate(t.exitTime);
}

/** Today's date in IST as YYYY-MM-DD */
function todayIst() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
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
  crypto: "Crypto",
  forex: "Forex",
  comex: "COMEX",
  indices: "Indices",
  us_stock: "US Stock",
};

const SEGMENT_FILTERS = [
  { id: "all", label: "All markets" },
  { id: "stock", label: "Stocks" },
  { id: "option", label: "Options" },
  { id: "future", label: "Futures" },
  { id: "mcx", label: "MCX" },
  { id: "crypto", label: "Crypto" },
  { id: "forex", label: "Forex" },
  { id: "comex", label: "COMEX" },
  { id: "indices", label: "Indices" },
  { id: "us_stock", label: "US Stocks" },
];

const STATUS_FILTERS = [
  { id: "all", label: "All status" },
  { id: "open", label: "Open" },
  { id: "closed", label: "Closed" },
];

const STATUS_STYLES = {
  open: "bg-amber-50 text-amber-700 border-amber-200",
  closed: "bg-zinc-100 text-zinc-700 border-zinc-200",
};

function pillClass(active, dark = false) {
  if (dark) {
    return `shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
      active
        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
        : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300"
    }`;
  }
  return `shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
    active
      ? "bg-primary text-white"
      : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300"
  }`;
}

export default function AdminTradeHistoryPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState("trades");
  const [trades, setTrades] = useState([]);
  const [usersWithTrades, setUsersWithTrades] = useState([]);
  const [summary, setSummary] = useState({ totalTrades: 0, closedCount: 0, openCount: 0, totalPnl: 0 });
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [selectedUserLabel, setSelectedUserLabel] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [segmentFilter, setSegmentFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState(todayIst);
  const [dateTo, setDateTo] = useState(todayIst);
  const [expandedId, setExpandedId] = useState(null);
  const [timelineTarget, setTimelineTarget] = useState(null);
  const [error, setError] = useState("");
  const scrollRef = useRef(null);
  const mobileScrollRef = useRef(null);
  const sentinelRef = useRef(null);
  const mobileSentinelRef = useRef(null);
  const loadingMoreRef = useRef(false);
  const pageRef = useRef(1);
  const hasMoreRef = useRef(true);
  const fetchGenRef = useRef(0);

  useEffect(() => {
    const tab = searchParams.get("tab");
    if (tab === "orders") setActiveTab("orders");
    else setActiveTab("trades");
    const uid = searchParams.get("user_id");
    if (uid) {
      const n = Number(uid);
      setSelectedUserId(Number.isFinite(n) && n > 0 ? n : uid);
    } else {
      setSelectedUserId(null);
      setSelectedUserLabel("");
    }
  }, [searchParams]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    const params = new URLSearchParams();
    if (tab === "orders") params.set("tab", "orders");
    if (selectedUserId) params.set("user_id", String(selectedUserId));
    const q = params.toString();
    router.replace(q ? `/admin/trade-history?${q}` : "/admin/trade-history", { scroll: false });
  };

  const clearUserFilter = () => {
    setSelectedUserId(null);
    setSelectedUserLabel("");
    const params = new URLSearchParams();
    if (activeTab === "orders") params.set("tab", "orders");
    const q = params.toString();
    router.replace(q ? `/admin/trade-history?${q}` : "/admin/trade-history", { scroll: false });
  };

  const filterByUser = (userId, label) => {
    if (!userId) {
      clearUserFilter();
      return;
    }
    setSelectedUserId(userId);
    if (label) setSelectedUserLabel(label);
    else {
      const u = usersWithTrades.find((x) => String(x.userId) === String(userId));
      if (u) {
        setSelectedUserLabel(
          [u.userName, u.clientId].filter(Boolean).join(" · ") || u.userEmail || ""
        );
      }
    }
    const params = new URLSearchParams();
    if (activeTab === "orders") params.set("tab", "orders");
    params.set("user_id", String(userId));
    router.replace(`/admin/trade-history?${params.toString()}`, { scroll: false });
  };

  const onSelectUserPill = (userId) => {
    if (userId == null) clearUserFilter();
    else filterByUser(userId);
  };

  const loadChunk = useCallback(
    async (pageNum, { append = false } = {}) => {
      if (append) {
        if (loadingMoreRef.current || !hasMoreRef.current) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
      } else {
        fetchGenRef.current += 1;
        setLoading(true);
        setError("");
      }
      const gen = fetchGenRef.current;

      const params = new URLSearchParams();
      params.set("page", String(pageNum));
      params.set("limit", String(CHUNK_SIZE));
      if (selectedUserId) params.set("user_id", selectedUserId);
      if (searchTerm.trim()) params.set("search", searchTerm.trim());
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (segmentFilter !== "all") params.set("segment", segmentFilter);
      if (dateFrom) params.set("date_from", dateFrom);
      if (dateTo) params.set("date_to", dateTo);

      try {
        const r = await fetch(`${API_BASE}/api/admin/trade-history?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token()}` },
        });
        const d = (await safeJson(r, null)) || {};
        if (!r.ok) throw new Error(d?.error || `Request failed (${r.status})`);
        if (gen !== fetchGenRef.current) return;

        const chunk = d.trades || [];
        const pag = d.pagination || {};
        const nextTotal = Number(pag.total) || 0;
        setTotal(nextTotal);
        setUsersWithTrades(d.usersWithTrades || []);
        if (!append) {
          setSummary(d.summary || { totalTrades: 0, closedCount: 0, openCount: 0, totalPnl: 0 });
          if (selectedUserId && !selectedUserLabel) {
            const fromList = (d.usersWithTrades || []).find(
              (u) => String(u.userId) === String(selectedUserId)
            );
            if (fromList) {
              setSelectedUserLabel(
                [fromList.userName, fromList.clientId].filter(Boolean).join(" · ") ||
                  fromList.userEmail ||
                  ""
              );
            } else {
              const first = (d.trades || [])[0];
              if (first?.userName || first?.userEmail || first?.clientId) {
                setSelectedUserLabel(
                  [first.userName, first.clientId].filter(Boolean).join(" · ") || first.userEmail || ""
                );
              }
            }
          }
        }

        setTrades((prev) => {
          const merged = append ? [...prev, ...chunk] : chunk;
          const seen = new Set();
          const deduped = merged.filter((t) => {
            if (seen.has(t.id)) return false;
            seen.add(t.id);
            return true;
          });
          const more = deduped.length < nextTotal && chunk.length > 0;
          hasMoreRef.current = more;
          setHasMore(more);
          return deduped;
        });
        pageRef.current = pageNum;
      } catch (err) {
        if (gen !== fetchGenRef.current) return;
        if (!append) {
          setTrades([]);
          setTotal(0);
          setError(err?.message || "Failed to load trade history");
        }
        hasMoreRef.current = false;
        setHasMore(false);
      } finally {
        if (append) {
          loadingMoreRef.current = false;
          setLoadingMore(false);
        } else if (gen === fetchGenRef.current) {
          setLoading(false);
        }
      }
    },
    [selectedUserId, searchTerm, statusFilter, segmentFilter, dateFrom, dateTo]
  );

  const refresh = useCallback(() => {
    hasMoreRef.current = true;
    setHasMore(true);
    pageRef.current = 1;
    setTrades([]);
    loadChunk(1, { append: false });
  }, [loadChunk]);

  useEffect(() => {
    if (activeTab !== "trades") return;
    hasMoreRef.current = true;
    setHasMore(true);
    pageRef.current = 1;
    setTrades([]);
    loadChunk(1, { append: false });
  }, [loadChunk, activeTab]);

  useEffect(() => {
    if (activeTab !== "trades" || loading) return;
    const roots = [
      { root: scrollRef.current, sentinel: sentinelRef.current },
      { root: mobileScrollRef.current, sentinel: mobileSentinelRef.current },
    ];
    const observers = [];
    for (const { root, sentinel } of roots) {
      if (!root || !sentinel) continue;
      const io = new IntersectionObserver(
        (entries) => {
          if (!entries[0]?.isIntersecting) return;
          if (!hasMoreRef.current || loadingMoreRef.current) return;
          loadChunk(pageRef.current + 1, { append: true });
        },
        { root, rootMargin: "160px", threshold: 0 }
      );
      io.observe(sentinel);
      observers.push(io);
    }
    return () => observers.forEach((o) => o.disconnect());
  }, [activeTab, loading, trades.length, hasMore, loadChunk]);

  const handleSearch = (e) => {
    e?.preventDefault?.();
    setSearchTerm(searchInput);
  };

  const qtyLabel = (t) => {
    if (t.quantity == null) return "—";
    if (t.segment === "stock") return `${Number(t.quantity).toLocaleString("en-IN")} shares`;
    const ls = t.lotSize ? ` × ${t.lotSize}` : "";
    const q = Number(t.quantity);
    const qStr = Number.isFinite(q)
      ? q.toLocaleString("en-IN", { maximumFractionDigits: q % 1 ? 2 : 0 })
      : String(t.quantity);
    return `${qStr} lot${q !== 1 ? "s" : ""}${ls}`;
  };

  const renderTradeRow = (t) => (
    <Fragment key={t.id}>
      <tr
        className="border-b border-zinc-100 hover:bg-zinc-50/50 cursor-pointer"
        onClick={() => setExpandedId(expandedId === t.id ? null : t.id)}
      >
        {selectedUserId == null && (
          <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-1.5">
              <div className="min-w-0">
                <span className="font-medium text-zinc-900">{t.userName || t.userEmail}</span>
                <ClientIdBadge
                  clientId={t.clientId}
                  className="mt-0.5"
                  textClassName="font-mono text-[11px] font-semibold text-primary"
                />
                {t.userEmail && t.userName && (
                  <p className="text-xs text-zinc-500 truncate max-w-[140px]">{t.userEmail}</p>
                )}
              </div>
              <button
                type="button"
                title="Show only this user's trades"
                onClick={() =>
                  filterByUser(t.userId, [t.userName, t.clientId].filter(Boolean).join(" · ") || t.userEmail)
                }
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-600 hover:border-primary hover:text-primary"
              >
                <Filter className="size-3.5" />
              </button>
            </div>
          </td>
        )}
        <td className="px-3 py-3">
          <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-600">
            {SEGMENT_LABELS[t.segment] || t.segment}
          </span>
        </td>
        <td className="px-3 py-3">
          <p className="font-medium text-zinc-900 max-w-[200px] truncate" title={t.instrumentName}>
            {t.instrumentName}
          </p>
        </td>
        <td className="px-3 py-3">
          <span
            className={`text-xs font-semibold ${
              t.side === "SELL" ? "text-red-600" : "text-emerald-700"
            }`}
          >
            {t.side || "—"}
          </span>
        </td>
        <td className="px-3 py-3 text-zinc-700 text-xs">{qtyLabel(t)}</td>
        <td className="px-3 py-3 text-right tabular-nums">{fmt(t.entryPrice)}</td>
        <td className="px-3 py-3 text-right tabular-nums">
          {fmtExitPrice(t)}
        </td>
        <td className="px-3 py-3 text-xs text-zinc-600 whitespace-nowrap">{fmtEntryTime(t)}</td>
        <td className="px-3 py-3 text-xs text-zinc-600 whitespace-nowrap">{fmtExitTime(t)}</td>
        <td className="px-3 py-3">
          <span className="inline-flex items-center gap-1 text-xs text-zinc-600">
            <Clock className="size-3" />
            {t.holdingLabel || "—"}
          </span>
        </td>
        <td className="px-3 py-3 text-right tabular-nums text-zinc-700">{fmt(t.marginUsed)}</td>
        <td className={`px-3 py-3 text-right tabular-nums font-semibold ${pnlColor(t.pnl)}`}>
          {t.pnl != null ? (
            <span className="inline-flex items-center gap-0.5 justify-end">
              {Number(t.pnl) > 0 ? (
                <TrendingUp className="size-3.5" />
              ) : Number(t.pnl) < 0 ? (
                <TrendingDown className="size-3.5" />
              ) : null}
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
          <span
            className={`rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${
              STATUS_STYLES[t.status] || ""
            }`}
          >
            {t.status}
          </span>
        </td>
      </tr>
      {expandedId === t.id && (
        <tr className="bg-zinc-50/80 border-b border-zinc-100">
          <td colSpan={selectedUserId == null ? 13 : 12} className="px-4 py-3 text-xs text-zinc-600 space-y-1">
            <p className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-zinc-700">Client ID:</span>{" "}
              {t.clientId ? <ClientIdBadge clientId={t.clientId} /> : "—"}
            </p>
            <p>
              <span className="font-semibold text-zinc-700">Product:</span> {t.productType || "intraday"}
            </p>
            {t.leverage != null && (
              <p>
                <span className="font-semibold text-zinc-700">Leverage:</span> {t.leverage}x
              </p>
            )}
            {t.amountUsed != null && (
              <p>
                <span className="font-semibold text-zinc-700">Amount used:</span> {fmt(t.amountUsed)}
              </p>
            )}
            {t.turnover != null && (
              <p>
                <span className="font-semibold text-zinc-700">Turnover:</span> {fmt(t.turnover)}
              </p>
            )}
            {t.entryTitle && (
              <p>
                <span className="font-semibold text-zinc-700">Entry:</span> {t.entryTitle} — {t.entryDescription}
              </p>
            )}
            {t.exitTitle && (
              <p>
                <span className="font-semibold text-zinc-700">Exit:</span> {t.exitTitle} — {t.exitDescription}
              </p>
            )}
            <p>
              <span className="font-semibold text-zinc-700">Position ID:</span> {t.positionId} ({t.refType})
            </p>
            {t.userId && (
              <p className="pt-1 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    filterByUser(t.userId, [t.userName, t.clientId].filter(Boolean).join(" · ") || t.userEmail)
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:border-primary hover:text-primary"
                >
                  <Filter className="size-3" /> Filter this user
                </button>
                {t.positionId && t.refType && (
                  <button
                    type="button"
                    onClick={() =>
                      setTimelineTarget({
                        refType: t.refType,
                        refId: t.positionId,
                        userId: t.userId,
                        title: t.instrument || t.displayName,
                        subtitle: [t.userName, t.side].filter(Boolean).join(" · "),
                        clientId: t.clientId,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/5 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10"
                  >
                    <ListTree className="size-3" /> View position timeline
                  </button>
                )}
              </p>
            )}
          </td>
        </tr>
      )}
    </Fragment>
  );

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">Trade History</h1>
          <p className="text-sm text-zinc-500 mt-1">
            Trade lifecycle, P&amp;L, and executed orders across all users
          </p>
        </div>
        {activeTab === "trades" && (
          <button
            onClick={refresh}
            disabled={loading}
            className="flex items-center gap-2 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        )}
      </div>

      {/* Row 1: Trades/Orders + selection filters */}
      <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex gap-1 rounded-xl border border-zinc-200 dark:border-border bg-zinc-50 dark:bg-zinc-900/50 p-1 w-fit shrink-0">
          <button
            type="button"
            onClick={() => switchTab("trades")}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              activeTab === "trades"
                ? "bg-white dark:bg-zinc-800 text-zinc-900 shadow-sm"
                : "text-zinc-500 hover:text-zinc-800"
            }`}
          >
            <History className="size-4" />
            Trades
          </button>
          <button
            type="button"
            onClick={() => switchTab("orders")}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              activeTab === "orders"
                ? "bg-white dark:bg-zinc-800 text-zinc-900 shadow-sm"
                : "text-zinc-500 hover:text-zinc-800"
            }`}
          >
            <Receipt className="size-4" />
            Orders
          </button>
        </div>

        {activeTab === "trades" && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-sm dark:border-border dark:bg-zinc-900/80"
              title="From"
            />
            <span className="text-xs text-zinc-400">→</span>
            <input
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-sm dark:border-border dark:bg-zinc-900/80"
              title="To"
            />
            <button
              type="button"
              onClick={() => {
                const d = todayIst();
                setDateFrom(d);
                setDateTo(d);
              }}
              className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => {
                setDateFrom("");
                setDateTo("");
              }}
              className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-semibold text-zinc-500 hover:bg-zinc-50"
            >
              All dates
            </button>
            <select
              value={segmentFilter}
              onChange={(e) => setSegmentFilter(e.target.value)}
              className="rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-xs font-semibold text-zinc-700 dark:border-border dark:bg-zinc-900/80"
            >
              {SEGMENT_FILTERS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-xs font-semibold text-zinc-700 dark:border-border dark:bg-zinc-900/80"
            >
              {STATUS_FILTERS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {activeTab === "orders" ? (
        <AdminOrdersSection />
      ) : (
        <>
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {/* Row 2: Search + user name tabs */}
          <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-start">
            <form onSubmit={handleSearch} className="relative w-full lg:max-w-sm shrink-0">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search user, client ID, instrument…"
                className="w-full rounded-lg border border-zinc-200 bg-white py-2 pl-10 pr-20 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-900/80"
              />
              <button
                type="submit"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-white"
              >
                Go
              </button>
            </form>
            <div className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:thin]">
              <UserFilterBar
                className="!mb-0"
                users={usersWithTrades}
                selectedUserId={selectedUserId}
                onSelect={onSelectUserPill}
                allLabel="All users"
                label=""
                emptyMessage="No users with trades"
                loading={loading}
                alwaysShowSearch={false}
                showSearchThreshold={12}
              />
            </div>
          </div>

          {selectedUserId != null && (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                <Filter className="size-3" />
                Filtered: {selectedUserLabel || `#${selectedUserId}`}
              </span>
              <button
                type="button"
                onClick={clearUserFilter}
                className="inline-flex items-center gap-1 rounded-full border border-zinc-200 px-2.5 py-1 text-xs font-semibold text-zinc-600 hover:bg-zinc-50"
              >
                <X className="size-3" /> Clear
              </button>
            </div>
          )}

          {/* Slim stats strip */}
          <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-zinc-200 bg-zinc-50/80 px-3 py-2 text-xs dark:border-border dark:bg-zinc-900/40">
            <span className="text-zinc-500">
              Trades <strong className="tabular-nums text-zinc-900">{summary.totalTrades || total}</strong>
            </span>
            <span className="text-zinc-300">|</span>
            <span className="text-zinc-500">
              Open <strong className="tabular-nums text-amber-600">{summary.openCount}</strong>
            </span>
            <span className="text-zinc-300">|</span>
            <span className="text-zinc-500">
              Closed <strong className="tabular-nums text-zinc-800">{summary.closedCount}</strong>
            </span>
            <span className="text-zinc-300">|</span>
            <span className="text-zinc-500">
              P&amp;L{" "}
              <strong className={`tabular-nums ${pnlColor(summary.totalPnl)}`}>{fmt(summary.totalPnl)}</strong>
            </span>
          </div>

          <div className="rounded-xl bg-card border border-zinc-200 dark:border-border shadow-sm overflow-hidden flex flex-col">
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              </div>
            ) : trades.length === 0 ? (
              <div className="py-16 text-center text-zinc-500">
                <History className="size-12 mx-auto mb-3 text-zinc-300" />
                <p>No trades match your filters</p>
              </div>
            ) : (
              <>
                <div
                  ref={scrollRef}
                  className="hidden xl:block max-h-[min(70vh,720px)] overflow-auto [scrollbar-width:thin]"
                >
                  <table className="min-w-full text-sm">
                    <thead className="sticky top-0 z-10">
                      <tr className="border-b border-zinc-200 bg-zinc-50 shadow-sm">
                        {selectedUserId == null && (
                          <th className="text-left px-3 py-3 font-semibold text-zinc-700 bg-zinc-50">User</th>
                        )}
                        <th className="text-left px-3 py-3 font-semibold text-zinc-700 bg-zinc-50">Market</th>
                        <th className="text-left px-3 py-3 font-semibold text-zinc-700 bg-zinc-50">Instrument</th>
                        <th className="text-left px-3 py-3 font-semibold text-zinc-700 bg-zinc-50">Side</th>
                        <th className="text-left px-3 py-3 font-semibold text-zinc-700 bg-zinc-50">Qty</th>
                        <th className="text-right px-3 py-3 font-semibold text-zinc-700 bg-zinc-50">Entry</th>
                        <th className="text-right px-3 py-3 font-semibold text-zinc-700 bg-zinc-50">Exit</th>
                        <th className="text-left px-3 py-3 font-semibold text-zinc-700 bg-zinc-50">Entry time</th>
                        <th className="text-left px-3 py-3 font-semibold text-zinc-700 bg-zinc-50">Exit time</th>
                        <th className="text-left px-3 py-3 font-semibold text-zinc-700 bg-zinc-50">Open for</th>
                        <th className="text-right px-3 py-3 font-semibold text-zinc-700 bg-zinc-50">Margin</th>
                        <th className="text-right px-3 py-3 font-semibold text-zinc-700 bg-zinc-50">P&amp;L</th>
                        <th className="text-left px-3 py-3 font-semibold text-zinc-700 bg-zinc-50">Closed by</th>
                        <th className="text-left px-3 py-3 font-semibold text-zinc-700 bg-zinc-50">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {trades.map(renderTradeRow)}
                      <tr>
                        <td colSpan={selectedUserId == null ? 13 : 12} className="p-0">
                          <div ref={sentinelRef} className="h-4" />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <div className="sticky bottom-0 border-t border-zinc-100 bg-white/95 px-4 py-2 text-center text-xs text-zinc-500">
                    {loadingMore
                      ? "Loading more…"
                      : hasMore
                        ? `Showing ${trades.length} of ${total} — scroll for more`
                        : `Showing all ${trades.length} trades`}
                  </div>
                </div>

                <div
                  ref={mobileScrollRef}
                  className="xl:hidden max-h-[min(70vh,720px)] overflow-y-auto divide-y divide-zinc-100 [scrollbar-width:thin]"
                >
                  {trades.map((t) => (
                    <div
                      key={t.id}
                      className="p-4 space-y-2 text-sm"
                      onClick={() => setExpandedId(expandedId === t.id ? null : t.id)}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-zinc-900 truncate">{t.instrumentName}</p>
                          {selectedUserId == null && (
                            <div className="text-xs text-zinc-500 flex flex-wrap items-center gap-x-1.5 gap-y-1 mt-0.5">
                              <span>{t.userName || t.userEmail}</span>
                              <ClientIdBadge
                                clientId={t.clientId}
                                textClassName="font-mono text-[10px] font-semibold text-primary"
                              />
                              <button
                                type="button"
                                title="Filter this user"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  filterByUser(
                                    t.userId,
                                    [t.userName, t.clientId].filter(Boolean).join(" · ") || t.userEmail
                                  );
                                }}
                                className="inline-flex items-center gap-0.5 rounded border border-zinc-200 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600"
                              >
                                <Filter className="size-2.5" /> Filter
                              </button>
                            </div>
                          )}
                          <p className="text-[11px] text-zinc-500 mt-0.5">
                            {SEGMENT_LABELS[t.segment] || t.segment} · {t.side} · {qtyLabel(t)}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${
                            STATUS_STYLES[t.status] || ""
                          }`}
                        >
                          {t.status}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                        <span className="text-zinc-500">Entry</span>
                        <span className="text-right tabular-nums">
                          {fmt(t.entryPrice)} @ {fmtEntryTime(t)}
                        </span>
                        <span className="text-zinc-500">Exit</span>
                        <span className="text-right tabular-nums">
                          {t.status === "open" ? (
                            t.liveMark ? (
                              <span className="inline-flex items-center gap-1 justify-end">
                                {fmtExitPrice(t)} @ {fmtExitTime(t)}
                              </span>
                            ) : (
                              fmtExitTime(t)
                            )
                          ) : t.exitPrice != null ? (
                            `${fmt(t.exitPrice)} @ ${fmtExitTime(t)}`
                          ) : (
                            fmtExitTime(t)
                          )}
                        </span>
                        <span className="text-zinc-500">Open for</span>
                        <span className="text-right">{t.holdingLabel || "—"}</span>
                        <span className="text-zinc-500">Margin</span>
                        <span className="text-right tabular-nums">{fmt(t.marginUsed)}</span>
                        <span className="text-zinc-500">P&amp;L</span>
                        <span className={`text-right tabular-nums font-semibold ${pnlColor(t.pnl)}`}>
                          {fmt(t.pnl)}
                        </span>
                        <span className="text-zinc-500">Closed by</span>
                        <span className="text-right">
                          <CloseReasonBadge
                            closeReason={t.closeReason}
                            closeReasonLabel={t.closeReasonLabel}
                            status={t.status}
                            compact
                          />
                        </span>
                      </div>
                      {expandedId === t.id && (
                        <div className="mt-2 rounded-lg bg-zinc-50 p-3 text-xs text-zinc-600 space-y-1">
                          {t.entryDescription && <p>Entry: {t.entryDescription}</p>}
                          {t.exitDescription && <p>Exit: {t.exitDescription}</p>}
                          {t.positionId && t.refType && (
                            <button
                              type="button"
                              onClick={() =>
                                setTimelineTarget({
                                  refType: t.refType,
                                  refId: t.positionId,
                                  userId: t.userId,
                                  title: t.instrument || t.displayName,
                                  subtitle: [t.userName, t.side].filter(Boolean).join(" · "),
                                  clientId: t.clientId,
                                })
                              }
                              className="mt-1 inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/5 px-2 py-1 text-[11px] font-semibold text-primary"
                            >
                              <ListTree className="size-3" /> View position timeline
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                  <div ref={mobileSentinelRef} className="h-4" />
                  <div className="px-4 py-3 text-center text-xs text-zinc-500">
                    {loadingMore
                      ? "Loading more…"
                      : hasMore
                        ? `Showing ${trades.length} of ${total} — scroll for more`
                        : `Showing all ${trades.length} trades`}
                  </div>
                </div>
              </>
            )}
          </div>
        </>
      )}
      <PositionTimelineDrawer
        open={!!timelineTarget}
        onClose={() => setTimelineTarget(null)}
        refType={timelineTarget?.refType}
        refId={timelineTarget?.refId}
        userId={timelineTarget?.userId}
        title={timelineTarget?.title}
        subtitle={timelineTarget?.subtitle}
        clientId={timelineTarget?.clientId}
      />
    </div>
  );
}

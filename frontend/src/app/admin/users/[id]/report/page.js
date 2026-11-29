"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft, Download, Loader2, RefreshCw, AlertTriangle, TrendingDown,
  TrendingUp, FileText, XCircle, Wallet, Flame, CalendarRange,
} from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

const SEVERITY_STYLES = {
  high: "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300",
  medium: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300",
  info: "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300",
};

const CATEGORY_STYLES = {
  trade: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
  liquidation: "bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300",
  deposit: "bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300",
  withdrawal: "bg-violet-100 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300",
  failed_order: "bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300",
  order_unfilled: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  risk: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
  admin: "bg-cyan-100 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300",
  other: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400",
};

function fmtDate(d) {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function SummaryCard({ label, value, icon: Icon, tone }) {
  const tones = {
    danger: "text-red-600 dark:text-red-400",
    success: "text-emerald-600 dark:text-emerald-400",
    default: "text-zinc-900 dark:text-foreground",
  };
  return (
    <div className="rounded-xl border border-zinc-200 dark:border-border bg-card p-4">
      <div className="flex items-center gap-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
        {Icon && <Icon className="size-3.5" />}{label}
      </div>
      <p className={`mt-2 text-xl font-bold font-mono ${tones[tone] || tones.default}`}>{value}</p>
    </div>
  );
}

export default function AdminUserReportPage() {
  const params = useParams();
  const userId = params?.id;
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";

  const [report, setReport] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0, hasMore: false });
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [scope, setScope] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const loadMoreRef = useRef(null);

  const reportQuery = useCallback((page, category = filter) => {
    const query = new URLSearchParams({
      scope,
      page: String(page),
      limit: "50",
      category,
    });
    if (scope === "range") {
      query.set("from", from);
      query.set("to", to);
    }
    return query;
  }, [scope, from, to, filter]);

  const load = useCallback(async ({ append = false, page = 1, category = filter } = {}) => {
    if (!userId || !token) return;
    if (scope === "range" && (!from || !to || from > to)) {
      setError(!from || !to ? "Choose both From and To dates" : "From date cannot be after To date");
      return;
    }
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError("");
    try {
      const query = reportQuery(page, category);
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/report?${query}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load report");
      setReport(data);
      setTimeline((previous) => {
        if (!append) return data.timeline || [];
        const seen = new Set(previous.map((event) => event.id));
        return [...previous, ...(data.timeline || []).filter((event) => !seen.has(event.id))];
      });
      setPagination(data.timelinePagination || { page, total: 0, hasMore: false });
    } catch (e) {
      setError(e.message || "Load failed");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [userId, token, scope, from, to, filter, reportQuery]);

  const loadMore = useCallback(() => {
    if (!report || !pagination.hasMore || loadingMore || loading) return;
    load({ append: true, page: pagination.page + 1 });
  }, [report, pagination, loadingMore, loading, load]);

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || !pagination.hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) loadMore();
      },
      { rootMargin: "160px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [loadMore, pagination.hasMore]);

  const downloadCsvAuth = async () => {
    try {
      const query = reportQuery(1);
      query.set("format", "csv");
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/report?${query}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("CSV download failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `user-${userId}-report.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      alert(e.message);
    }
  };

  const changeFilter = (next) => {
    setFilter(next);
    if (report) load({ page: 1, category: next });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!report) {
    return (
      <div className="mx-auto max-w-xl py-10">
        <Link href={`/admin/users/${userId}`} className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200">
          <ArrowLeft className="size-4" /> Back to manage user
        </Link>
        <div className="mt-5 rounded-2xl border border-zinc-200 bg-card p-6 shadow-sm dark:border-border">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-primary/10 p-2.5 text-primary"><CalendarRange className="size-6" /></div>
            <div>
              <h1 className="text-xl font-bold text-zinc-900 dark:text-foreground">Choose report period</h1>
              <p className="text-sm text-zinc-500">Select all activity or a specific date range before loading.</p>
            </div>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setScope("all")}
              className={`rounded-xl border p-4 text-left ${scope === "all" ? "border-primary bg-primary/5" : "border-zinc-200 dark:border-border"}`}
            >
              <span className="font-semibold text-zinc-900 dark:text-foreground">All-time report</span>
              <span className="mt-1 block text-xs text-zinc-500">Complete history from account creation.</span>
            </button>
            <button
              type="button"
              onClick={() => setScope("range")}
              className={`rounded-xl border p-4 text-left ${scope === "range" ? "border-primary bg-primary/5" : "border-zinc-200 dark:border-border"}`}
            >
              <span className="font-semibold text-zinc-900 dark:text-foreground">Custom date range</span>
              <span className="mt-1 block text-xs text-zinc-500">Only activity between selected dates.</span>
            </button>
          </div>

          {scope === "range" && (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-zinc-500">
                From date
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-border dark:bg-zinc-900" />
              </label>
              <label className="text-xs font-medium text-zinc-500">
                To date
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-border dark:bg-zinc-900" />
              </label>
            </div>
          )}

          {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
          <button
            type="button"
            onClick={() => load({ page: 1 })}
            disabled={scope === "range" && (!from || !to)}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            <FileText className="size-4" /> Generate report
          </button>
        </div>
      </div>
    );
  }

  const s = report.summary;

  return (
    <div className="max-w-6xl mx-auto pb-16">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href={`/admin/users/${userId}`} className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 mb-3">
            <ArrowLeft className="size-4" /> Back to manage user
          </Link>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-foreground flex items-center gap-2">
            <FileText className="size-6 text-primary" /> Full User Report
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            {report.user.name} · Generated {fmtDate(report.generatedAt)}
          </p>
          <p className="mt-1 text-xs font-medium text-primary">
            {report.range?.scope === "range"
              ? `${report.range.from} to ${report.range.to}`
              : "All-time activity"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => {
              setReport(null);
              setTimeline([]);
              setError("");
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-border px-3 py-2 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800"
          >
            <CalendarRange className="size-4" /> Change period
          </button>
          <button onClick={() => load({ page: 1 })} className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-border px-3 py-2 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800">
            <RefreshCw className="size-4" /> Refresh
          </button>
          <button onClick={downloadCsvAuth} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
            <Download className="size-4" /> Download CSV
          </button>
        </div>
      </div>

      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">{error}</div>}

      {/* Summary cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-6">
        <SummaryCard label="Trades executed" value={s.tradesExecuted} icon={TrendingUp} />
        <SummaryCard label="Liquidations (blew)" value={s.liquidations} icon={Flame} tone={s.liquidations > 0 ? "danger" : "default"} />
        <SummaryCard label="Trades didn't open" value={s.failedOrders} icon={XCircle} tone={s.failedOrders > 0 ? "danger" : "default"} />
        <SummaryCard label="GTT never triggered" value={s.gttNeverTriggered} icon={AlertTriangle} />
        <SummaryCard label="Total deposited" value={`₹${s.totalDeposited}`} icon={Wallet} />
        <SummaryCard label="Total withdrawn" value={`₹${s.totalWithdrawn}`} icon={Wallet} />
        <SummaryCard label="Net funding" value={`₹${s.netFunding}`} icon={Wallet} />
        <SummaryCard label="Closed trade P&L" value={`₹${s.closedTradePnl}`} icon={TrendingDown} tone={Number(s.closedTradePnl) < 0 ? "danger" : "success"} />
      </div>

      {/* Insights */}
      {report.insights?.length > 0 && (
        <div className="mb-6 rounded-xl border border-zinc-200 dark:border-border bg-card p-5">
          <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground mb-3">Key insights</h2>
          <div className="space-y-2">
            {report.insights.map((ins, i) => (
              <div key={i} className={`rounded-lg border px-4 py-3 text-sm ${SEVERITY_STYLES[ins.severity] || SEVERITY_STYLES.info}`}>
                {ins.text}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Timeline filters */}
      <div className="mb-4 flex flex-wrap gap-2">
        {[
          { id: "all", label: "All events" },
          { id: "trades", label: "Trades" },
          { id: "funding", label: "Deposits & withdrawals" },
          { id: "risk", label: "Blew / failed / unfilled" },
          { id: "admin", label: "Admin adjustments" },
        ].map(({ id, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => changeFilter(id)}
            className={`rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
              filter === id ? "bg-primary text-white" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Timeline */}
      <div className="rounded-xl border border-zinc-200 dark:border-border bg-card shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-border">
          <h2 className="font-bold text-zinc-900 dark:text-foreground">Activity timeline</h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Showing {timeline.length} of {pagination.total} events · loading 50 at a time
          </p>
        </div>
        <div className="divide-y divide-zinc-100 dark:divide-border">
          {timeline.length === 0 ? (
            <p className="py-12 text-center text-sm text-zinc-400">No events in this filter</p>
          ) : timeline.map((e) => (
            <div key={e.id} className="px-5 py-4 hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${CATEGORY_STYLES[e.category] || CATEGORY_STYLES.other}`}>
                      {e.category.replace(/_/g, " ")}
                    </span>
                    <span className="text-xs text-zinc-400">{fmtDate(e.at)}</span>
                    {e.status && e.status !== "completed" && (
                      <span className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400">{e.status}</span>
                    )}
                  </div>
                  <p className="font-semibold text-sm text-zinc-900 dark:text-foreground">{e.label}</p>
                  {e.details && <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 break-words">{e.details}</p>}
                </div>
                <div className="text-right shrink-0">
                  {e.amount != null && (
                    <p className={`font-mono text-sm font-bold ${Number(e.amount) < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                      {Number(e.amount) < 0 ? "" : "+"}₹{Math.abs(Number(e.amount)).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </p>
                  )}
                  {e.pnl != null && e.category === "trade" && (
                    <p className={`font-mono text-xs ${Number(e.pnl) < 0 ? "text-red-500" : "text-emerald-500"}`}>
                      P&L ₹{Number(e.pnl).toFixed(2)}
                    </p>
                  )}
                </div>
              </div>
            </div>
          ))}
          {pagination.hasMore && (
            <div ref={loadMoreRef} className="flex justify-center p-4">
              <button
                type="button"
                onClick={loadMore}
                disabled={loadingMore}
                className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 px-4 py-2 text-xs font-semibold disabled:opacity-50 dark:border-border"
              >
                {loadingMore && <Loader2 className="size-4 animate-spin" />}
                {loadingMore ? "Loading next 50…" : "Load next 50"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

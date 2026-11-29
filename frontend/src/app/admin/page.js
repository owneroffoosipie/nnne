"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Users,
  Clock,
  CheckCircle2,
  Wallet,
  ArrowRight,
  Activity,
  Play,
  Square,
  Loader2,
  AlertCircle,
  Target,
  ShieldAlert,
  DollarSign,
  ArrowDownToLine,
  Moon,
  Coins,
  Globe,
  CircleDot,
  Flag,
  IdCard,
  BarChart3,
  UserPlus,
  RefreshCw,
  XCircle,
  Trash2,
  ScrollText,
  TrendingUp,
  TrendingDown,
  MapPin,
  Store,
  Receipt,
  Scale,
  CandlestickChart,
  Layers,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import OnlineDot from "@/components/OnlineDot";
import KiteTokenPanel from "@/components/admin/KiteTokenPanel";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

function fmtMoney(n) {
  if (typeof n !== "number" || Number.isNaN(n)) return "—";
  return "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 0, minimumFractionDigits: 0 });
}

function fmtMoneyDec(n) {
  if (typeof n !== "number" || Number.isNaN(n)) return "—";
  return "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function Kpi({ href, icon: Icon, label, value, tone = "zinc", sub }) {
  const tones = {
    zinc: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300",
    blue: "bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300",
    amber: "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300",
    emerald: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300",
    violet: "bg-violet-50 text-violet-600 dark:bg-violet-950/40 dark:text-violet-300",
    rose: "bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300",
    orange: "bg-orange-50 text-orange-600 dark:bg-orange-950/40 dark:text-orange-300",
    teal: "bg-teal-50 text-teal-600 dark:bg-teal-950/40 dark:text-teal-300",
    indigo: "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-300",
  };
  const body = (
    <div className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-card px-3.5 py-3 shadow-sm transition-colors hover:border-zinc-300 dark:border-border dark:hover:border-zinc-600">
      <div className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${tones[tone]}`}>
        <Icon className="size-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-zinc-400">{label}</p>
        <p className="truncate text-lg font-bold leading-tight text-zinc-900 dark:text-foreground">{value}</p>
        {sub && <p className="truncate text-[10px] text-zinc-400">{sub}</p>}
      </div>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

function ServiceRow({
  title,
  detail,
  icon: Icon,
  status,
  action,
  onStart,
  onStop,
  extra,
  accent = "emerald",
}) {
  const running = !!status?.running;
  const accentMap = {
    emerald: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40",
    amber: "bg-amber-50 text-amber-600 dark:bg-amber-950/40",
    violet: "bg-violet-50 text-violet-600 dark:bg-violet-950/40",
    indigo: "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40",
  };
  return (
    <div className="flex items-center gap-3 border-b border-zinc-100 px-3 py-2.5 last:border-0 dark:border-border">
      <div className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${running ? accentMap[accent] : "bg-zinc-100 text-zinc-400 dark:bg-zinc-800"}`}>
        <Icon className="size-3.5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-semibold text-zinc-900 dark:text-foreground">{title}</p>
          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${running ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300" : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800"}`}>
            {running ? "On" : "Off"}
          </span>
        </div>
        <p className="truncate text-[11px] text-zinc-500">{detail}</p>
        {status?.lastError && (
          <p className="truncate text-[10px] text-red-600">{status.lastError}</p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {extra}
        {running ? (
          <button
            type="button"
            onClick={onStop}
            disabled={!!action}
            className="inline-flex size-8 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-900/50 dark:hover:bg-red-950/30"
            title="Stop"
          >
            {action === "stop" ? <Loader2 className="size-3.5 animate-spin" /> : <Square className="size-3.5" />}
          </button>
        ) : (
          <button
            type="button"
            onClick={onStart}
            disabled={!!action}
            className="inline-flex size-8 items-center justify-center rounded-lg bg-primary text-white hover:opacity-90 disabled:opacity-50"
            title="Start"
          >
            {action === "start" ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
          </button>
        )}
      </div>
    </div>
  );
}

function lseServiceDetail(status) {
  if (!status?.running) return "Forex · COMEX · Indices · US";
  const sub = status.subscribedSymbolCount ?? 0;
  const total = status.instrumentCount ?? 0;
  const ltp = status.ltpCount ?? 0;
  if (total > 0) return `${sub}/${total} subscribed · ${ltp} live LTP`;
  return `${ltp} live LTP`;
}

function fmtLogTime(iso) {
  try {
    return new Date(iso).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
  } catch {
    return iso;
  }
}

function SystemLogsPanel({ logs, loading, onClear, clearing }) {
  const levelClass = {
    error: "text-red-600 dark:text-red-400",
    warn: "text-amber-700 dark:text-amber-400",
    info: "text-zinc-600 dark:text-zinc-300",
  };

  return (
    <section className="rounded-xl border border-zinc-200 bg-card shadow-sm dark:border-border">
      <div className="flex items-center justify-between border-b border-zinc-100 px-3.5 py-2.5 dark:border-border">
        <div className="flex items-center gap-2">
          <ScrollText className="size-4 text-zinc-400" />
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-foreground">Service logs</h2>
        </div>
        <button
          type="button"
          onClick={onClear}
          disabled={clearing || !logs?.length}
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2 py-1 text-[10px] font-semibold text-zinc-600 hover:bg-zinc-50 disabled:opacity-50 dark:border-border dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          {clearing ? <Loader2 className="size-3 animate-spin" /> : <Trash2 className="size-3" />}
          Clear logs
        </button>
      </div>
      <div className="max-h-[220px] overflow-y-auto divide-y divide-zinc-100 dark:divide-border">
        {loading && !logs?.length ? (
          <p className="px-3.5 py-6 text-center text-sm text-zinc-400">Loading logs…</p>
        ) : !logs?.length ? (
          <p className="px-3.5 py-6 text-center text-sm text-zinc-400">No service errors or warnings yet.</p>
        ) : (
          logs.map((log) => (
            <div key={log.id} className="px-3.5 py-2 text-[11px] leading-relaxed">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-mono text-[10px] text-zinc-400">{fmtLogTime(log.ts)}</span>
                <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-zinc-500 dark:bg-zinc-800">
                  {log.service}
                </span>
                <span className={`font-semibold uppercase ${levelClass[log.level] || levelClass.info}`}>
                  {log.level}
                </span>
              </div>
              <p className={`mt-0.5 break-words ${levelClass[log.level] || levelClass.info}`}>{log.message}</p>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

const CHART_BARS = [
  { key: "platformBrokerage", label: "Platform brokerage", color: "#6366f1" },
  { key: "distributorEarnings", label: "Distributor earnings", color: "#0ea5e9" },
  { key: "userProfit", label: "User profit", color: "#22c55e" },
  { key: "userLoss", label: "User loss", color: "#ef4444" },
];

function last7DayKeysIst() {
  const keys = [];
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  for (let i = 6; i >= 0; i -= 1) {
    keys.push(fmt.format(new Date(Date.now() - i * 24 * 60 * 60 * 1000)));
  }
  return keys;
}

function fillLast7Days(raw) {
  const map = new Map();
  for (const r of raw || []) {
    let key = String(r.day ?? "").slice(0, 10);
    // Normalize ISO timestamps that shift off the calendar day
    if (/^\d{4}-\d{2}-\d{2}T/.test(String(r.day))) {
      try {
        key = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Kolkata",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(r.day));
      } catch {
        key = String(r.day).slice(0, 10);
      }
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
    map.set(key, r);
  }
  return last7DayKeysIst().map((day) => {
    const row = map.get(day);
    return {
      day,
      platformBrokerage: Number(row?.platformBrokerage) || 0,
      distributorEarnings: Number(row?.distributorEarnings) || 0,
      userProfit: Number(row?.userProfit) || 0,
      userLoss: Number(row?.userLoss) || 0,
    };
  });
}

function fmtAxis(n) {
  const v = Number(n) || 0;
  if (v >= 10000000) return `₹${(v / 10000000).toFixed(1)}Cr`;
  if (v >= 100000) return `₹${(v / 100000).toFixed(1)}L`;
  if (v >= 1000) return `₹${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`;
  return `₹${Math.round(v)}`;
}

function dayLabel(day) {
  try {
    const d = new Date(`${day}T12:00:00+05:30`);
    return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", timeZone: "Asia/Kolkata" });
  } catch {
    return String(day).slice(5);
  }
}

function WeekChart({ data, bars }) {
  const [hover, setHover] = useState(null);
  const rows = useMemo(() => fillLast7Days(data), [data]);
  const max = useMemo(() => {
    let m = 0;
    for (const row of rows) {
      for (const b of bars) m = Math.max(m, Number(row[b.key]) || 0);
    }
    return m > 0 ? m : 1;
  }, [rows, bars]);

  const totals = useMemo(() => {
    const t = {};
    for (const b of bars) t[b.key] = 0;
    for (const row of rows) {
      for (const b of bars) t[b.key] += Number(row[b.key]) || 0;
    }
    return t;
  }, [rows, bars]);

  const hasAny = Object.values(totals).some((v) => v > 0);
  const yTicks = [1, 0.75, 0.5, 0.25, 0].map((p) => ({
    p,
    label: fmtAxis(max * p),
  }));

  return (
    <div className="space-y-4">
      <div className="relative">
        <div className="flex gap-2">
          {/* Y axis */}
          <div className="flex w-12 shrink-0 flex-col justify-between pb-8 pt-1 text-right">
            {yTicks.map(({ p, label }) => (
              <span key={p} className="text-[10px] font-medium tabular-nums text-zinc-400 leading-none">
                {label}
              </span>
            ))}
          </div>

          {/* Plot */}
          <div className="relative min-w-0 flex-1">
            {/* Grid lines */}
            <div className="pointer-events-none absolute inset-x-0 top-0 bottom-8">
              {yTicks.map(({ p }) => (
                <div
                  key={p}
                  className="absolute inset-x-0 border-t border-dashed border-zinc-200 dark:border-zinc-700"
                  style={{ top: `${(1 - p) * 100}%` }}
                />
              ))}
              <div className="absolute inset-x-0 bottom-0 border-t-2 border-zinc-300 dark:border-zinc-600" />
            </div>

            <div className="relative flex h-[220px] items-end gap-1 sm:gap-2 pb-8">
              {rows.map((row, i) => (
                <div
                  key={row.day}
                  className={`relative flex h-full min-w-0 flex-1 flex-col justify-end rounded-md px-0.5 transition-colors ${
                    hover === i ? "bg-zinc-100/80 dark:bg-zinc-800/50" : ""
                  }`}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                >
                  <div className="flex h-[calc(100%-0px)] items-end justify-center gap-[2px] sm:gap-1">
                    {bars.map((b) => {
                      const v = Number(row[b.key]) || 0;
                      const pct = max > 0 ? (v / max) * 100 : 0;
                      const h = v > 0 ? Math.max(pct, 4) : 0;
                      return (
                        <div
                          key={b.key}
                          className="w-full max-w-[14px] rounded-t-sm transition-opacity"
                          style={{
                            height: `${h}%`,
                            backgroundColor: b.color,
                            opacity: hover == null || hover === i ? 1 : 0.35,
                            minHeight: v > 0 ? 4 : 0,
                          }}
                          title={`${b.label}: ${fmtMoneyDec(v)}`}
                        />
                      );
                    })}
                  </div>
                  <p className="absolute bottom-0 left-0 right-0 truncate text-center text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                    {dayLabel(row.day)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {hover != null && rows[hover] && (
          <div className="pointer-events-none absolute left-1/2 top-2 z-10 w-[240px] -translate-x-1/2 rounded-xl border border-zinc-200 bg-white p-3 shadow-xl dark:border-border dark:bg-zinc-900">
            <p className="mb-2 text-xs font-bold text-zinc-900 dark:text-foreground">
              {dayLabel(rows[hover].day)} · {rows[hover].day}
            </p>
            <div className="space-y-1.5">
              {bars.map((b) => (
                <div key={b.key} className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
                    <span className="size-2.5 rounded-sm" style={{ backgroundColor: b.color }} />
                    {b.label}
                  </span>
                  <span className="font-bold tabular-nums text-zinc-900 dark:text-foreground">
                    {fmtMoneyDec(rows[hover][b.key])}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {!hasAny && (
          <p className="mt-2 text-center text-xs text-zinc-400">
            No brokerage / P&amp;L activity in the last 7 days — grid shows empty days.
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {bars.map((b) => (
          <div key={b.key} className="rounded-lg border border-zinc-100 bg-zinc-50/80 px-3 py-2 dark:border-border dark:bg-zinc-800/40">
            <div className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ backgroundColor: b.color }} />
              <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-zinc-400">{b.label}</p>
            </div>
            <p className="mt-1 text-sm font-bold tabular-nums text-zinc-900 dark:text-foreground">{fmtMoney(totals[b.key])}</p>
            <p className="text-[10px] text-zinc-400">7-day total</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function UserPnlList({ title, users, variant = "profit", dayLabel = "Today · IST" }) {
  const isProfit = variant === "profit";
  return (
    <section className="rounded-xl border border-zinc-200 bg-card shadow-sm dark:border-border">
      <div className="flex items-center justify-between border-b border-zinc-100 px-3.5 py-2.5 dark:border-border">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-foreground">{title}</h2>
        <span className="text-[10px] font-medium text-zinc-400">{dayLabel}</span>
      </div>
      <div className="max-h-[220px] overflow-y-auto divide-y divide-zinc-100 dark:divide-border">
        {(users || []).length === 0 ? (
          <p className="px-3.5 py-6 text-center text-sm text-zinc-400">No {isProfit ? "profit" : "loss"} today</p>
        ) : (
          users.map((u, i) => (
            <Link
              key={u.id}
              href={`/admin/users/${u.id}`}
              className="flex items-center gap-2 px-3.5 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
            >
              <span
                className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                  isProfit ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
                }`}
              >
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-zinc-800 dark:text-zinc-200">{u.name}</p>
                <p className="truncate text-[10px] text-zinc-400">{u.email || u.phone || "—"}</p>
              </div>
              <span className={`text-sm font-bold tabular-nums ${isProfit ? "text-emerald-600" : "text-rose-600"}`}>
                {isProfit ? "+" : ""}{fmtMoneyDec(u.pnl)}
              </span>
            </Link>
          ))
        )}
      </div>
    </section>
  );
}

async function postAction(path) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token()}` },
  });
  return safeJson(res, { ok: false, error: "Request failed" });
}

const PERIODS = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
];

const LOCATION_ROW_OPTIONS = [10, 20, 50, 100];

export default function AdminOverviewPage() {
  const [stats, setStats] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [period, setPeriod] = useState("today");
  const [statsDate, setStatsDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [tickStatus, setTickStatus] = useState(null);
  const [tickAction, setTickAction] = useState(null);
  const [cryptoTickStatus, setCryptoTickStatus] = useState(null);
  const [cryptoTickAction, setCryptoTickAction] = useState(null);
  const [lseTickStatus, setLseTickStatus] = useState(null);
  const [lseTickAction, setLseTickAction] = useState(null);
  const [gttStatus, setGttStatus] = useState(null);
  const [gttAction, setGttAction] = useState(null);
  const [portfolioMonitorStatus, setPortfolioMonitorStatus] = useState(null);
  const [portfolioMonitorAction, setPortfolioMonitorAction] = useState(null);
  const [carryForwardStatus, setCarryForwardStatus] = useState(null);
  const [carryForwardAction, setCarryForwardAction] = useState(null);
  const [instrumentMaintainStatus, setInstrumentMaintainStatus] = useState(null);
  const [instrumentMaintainAction, setInstrumentMaintainAction] = useState(null);
  const [ohlcStatus, setOhlcStatus] = useState(null);
  const [ohlcSyncing, setOhlcSyncing] = useState(false);
  const [ohlcMsg, setOhlcMsg] = useState(null);
  const [systemLogs, setSystemLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [clearingLogs, setClearingLogs] = useState(false);
  const [stateRanklist, setStateRanklist] = useState(null);
  const [locationRankLimit, setLocationRankLimit] = useState(20);

  const loadStats = useCallback(() => {
    return fetch(`${API_BASE}/api/admin/stats`, { headers: { Authorization: `Bearer ${token()}` } })
      .then((r) => safeJson(r, {}))
      .then((d) => setStats(d))
      .catch(() => {});
  }, []);

  const loadAnalytics = useCallback((p, dateVal) => {
    const params = new URLSearchParams({ period: p });
    if (dateVal && /^\d{4}-\d{2}-\d{2}$/.test(dateVal)) params.set("date", dateVal);
    return fetch(`${API_BASE}/api/admin/analytics/financial?${params}`, {
      headers: { Authorization: `Bearer ${token()}` },
    })
      .then((r) => safeJson(r, {}))
      .then((d) => { if (d.ok !== false) setAnalytics(d); })
      .catch(() => {});
  }, []);

  const loadServices = useCallback(() => {
    const headers = { Authorization: `Bearer ${token()}` };
    const get = (path, fallback) =>
      fetch(`${API_BASE}${path}`, { headers })
        .then((r) => safeJson(r, fallback))
        .catch(() => fallback);

    return Promise.all([
      get("/api/admin/tick-service/status", { running: false }).then(setTickStatus),
      get("/api/admin/crypto-tick-service/status", { running: false }).then(setCryptoTickStatus),
      get("/api/admin/lse-tick-service/status", { running: false }).then(setLseTickStatus),
      get("/api/admin/gtt-service/status", { running: false }).then(setGttStatus),
      get("/api/admin/portfolio-monitor/status", { running: false }).then(setPortfolioMonitorStatus),
      get("/api/admin/carry-forward-monitor/status", { running: false }).then(setCarryForwardStatus),
      get("/api/admin/instrument-maintain-monitor/status", { running: false }).then(setInstrumentMaintainStatus),
      get("/api/admin/ohlc/status", { storedToday: 0, lastSynced: null }).then(setOhlcStatus),
    ]);
  }, []);

  const loadStateRanklist = useCallback(() => {
    return fetch(`${API_BASE}/api/admin/analytics/users-by-state?limit=${locationRankLimit}`, {
      headers: { Authorization: `Bearer ${token()}` },
    })
      .then((r) => safeJson(r, {}))
      .then((d) => setStateRanklist(d))
      .catch(() => {});
  }, [locationRankLimit]);

  const loadSystemLogs = useCallback(() => {
    return fetch(`${API_BASE}/api/admin/system-logs?limit=80`, {
      headers: { Authorization: `Bearer ${token()}` },
    })
      .then((r) => safeJson(r, { logs: [] }))
      .then((d) => setSystemLogs(Array.isArray(d.logs) ? d.logs : []))
      .catch(() => {})
      .finally(() => setLogsLoading(false));
  }, []);

  const clearSystemLogs = async () => {
    setClearingLogs(true);
    try {
      await fetch(`${API_BASE}/api/admin/system-logs`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token()}` },
      });
      setSystemLogs([]);
    } catch {
      /* ignore */
    } finally {
      setClearingLogs(false);
    }
  };

  const refreshAll = useCallback(() => {
    loadStats();
    loadAnalytics(period, statsDate);
    loadServices();
    loadSystemLogs();
    loadStateRanklist();
  }, [loadStats, loadAnalytics, loadServices, loadSystemLogs, loadStateRanklist, period, statsDate]);

  useEffect(() => {
    Promise.all([loadStats(), loadAnalytics(period, statsDate), loadServices(), loadSystemLogs(), loadStateRanklist()]).finally(() => setLoading(false));
    const t = setInterval(refreshAll, 15000);
    return () => clearInterval(t);
  }, [loadStats, loadAnalytics, loadServices, loadSystemLogs, period, refreshAll]);

  useEffect(() => {
    if (!loading) loadStateRanklist();
  }, [locationRankLimit, loadStateRanklist, loading]);

  useEffect(() => {
    if (!loading) loadAnalytics(period, statsDate);
  }, [period, statsDate, loadAnalytics, loading]);

  const runToggle = async (running, startPath, stopPath, setAction, setStatus) => {
    setAction(running ? "stop" : "start");
    try {
      const d = await postAction(running ? stopPath : startPath);
      if (d.ok) setStatus((p) => ({ ...p, running: !running, lastError: null }));
      else {
        setStatus((p) => ({ ...p, lastError: d.error }));
        alert(d.error || "Action failed");
      }
    } catch (e) {
      alert(e.message || "Action failed");
    } finally {
      setAction(null);
    }
  };

  const runCarryNow = async () => {
    setCarryForwardAction("run");
    try {
      const res = await fetch(`${API_BASE}/api/admin/carry-forward-monitor/run-now`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ force: true }),
      });
      const d = await safeJson(res, { ok: false });
      if (d.ok) {
        setCarryForwardStatus((p) => ({ ...p, lastRun: d.lastRun, lastError: null }));
        const lr = d.lastRun;
        const msg = lr
          ? `Done: ${lr.usersChecked ?? 0} user(s) checked — ${lr.carried ?? 0} carried, ${lr.partial ?? 0} partial, ${lr.liquidated ?? 0} liquidated. See System logs or Carry Forward page.`
          : "Carry forward check completed.";
        alert(msg);
      } else {
        alert(d.message || d.skipReason || d.error || "Check failed");
      }
    } catch (e) {
      alert(e.message || "Failed");
    } finally {
      setCarryForwardAction(null);
    }
  };

  const runInstrumentMaintainNow = async () => {
    setInstrumentMaintainAction("run");
    try {
      const res = await fetch(`${API_BASE}/api/admin/instrument-maintain-monitor/run-now`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ force: true }),
      });
      const d = await safeJson(res, { ok: false });
      if (d.ok) {
        setInstrumentMaintainStatus((p) => ({ ...p, lastRun: d.lastRun, lastError: null }));
        const lr = d.lastRun;
        const msg = lr
          ? `Done: ${lr.instrumentCount ?? 0} instrument(s) — cleaned ${lr.cleaned ?? 0}, added ${lr.added ?? 0}, futures ${lr.futuresSynced ?? 0}, strikes ${lr.strikesUpdated ?? 0}.`
          : "Instrument maintain completed.";
        alert(msg);
      } else {
        alert(d.message || d.skipReason || d.error || "Maintain failed");
      }
    } catch (e) {
      alert(e.message || "Failed");
    } finally {
      setInstrumentMaintainAction(null);
    }
  };

  const runOhlcSync = async () => {
    setOhlcSyncing(true);
    setOhlcMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/admin/ohlc/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ includeHistorical: true, maxHistorical: 300 }),
      });
      const d = await safeJson(res, { ok: false });
      if (d.ok) {
        setOhlcStatus({
          tradeDate: d.tradeDate,
          storedToday: d.storedToday,
          lastSynced: new Date().toISOString(),
        });
        setOhlcMsg(
          `Synced ${d.storedToday ?? 0} symbols (${d.fromTicks ?? 0} from ticks, ${d.fromHistorical ?? 0} historical).`
        );
      } else {
        setOhlcMsg(d.error || "OHLC sync failed");
      }
    } catch (e) {
      setOhlcMsg(e.message || "OHLC sync failed");
    } finally {
      setOhlcSyncing(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const servicesRunning = [
    tickStatus,
    cryptoTickStatus,
    lseTickStatus,
    gttStatus,
    portfolioMonitorStatus,
    carryForwardStatus,
  ].filter((s) => s?.running).length;

  const queueItems = [
    { href: "/admin/users?status=pending", label: "Pending users", count: stats?.pending ?? 0, icon: Clock, tone: "text-amber-600" },
    { href: "/admin/deposit-requests", label: "Deposits", count: stats?.pendingDeposits ?? 0, icon: DollarSign, tone: "text-emerald-600" },
    { href: "/admin/withdrawal-requests", label: "Withdrawals", count: stats?.pendingWithdrawals ?? 0, icon: ArrowDownToLine, tone: "text-violet-600" },
    { href: "/admin/kyc-requests", label: "KYC", count: stats?.pendingKyc ?? 0, icon: IdCard, tone: "text-blue-600" },
    { href: "/admin/users?status=flagged", label: "Flagged IP", count: stats?.flagged ?? 0, icon: Flag, tone: "text-orange-600" },
  ];

  const periodLabel = analytics?.date
    ? new Date(`${analytics.date}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    : PERIODS.find((p) => p.id === period)?.label || "Today";
  const pnlDayLabel = analytics?.date ? `${periodLabel} · IST` : period === "today" ? "Today · IST" : periodLabel;

  const monitorSection = (
    <section className="rounded-xl border border-zinc-200 bg-card shadow-sm dark:border-border">
      <div className="flex items-center justify-between border-b border-zinc-100 px-3.5 py-2.5 dark:border-border">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-foreground">Streaming &amp; monitors</h2>
        <p className="text-[11px] text-zinc-400">{servicesRunning}/6 running</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
        <ServiceRow
          title="Kite ticks"
          detail={tickStatus?.running ? `${tickStatus.ltpCount ?? 0} symbols · NSE/MCX` : "NSE / MCX live prices"}
          icon={Activity}
          status={tickStatus}
          action={tickAction}
          onStart={() => runToggle(false, "/api/admin/tick-service/start", "/api/admin/tick-service/stop", setTickAction, setTickStatus)}
          onStop={() => runToggle(true, "/api/admin/tick-service/start", "/api/admin/tick-service/stop", setTickAction, setTickStatus)}
        />
        <ServiceRow
          title="Binance crypto"
          detail={cryptoTickStatus?.running ? `${cryptoTickStatus.ltpCount ?? 0} symbols` : "Crypto bookTicker"}
          icon={Coins}
          status={cryptoTickStatus}
          action={cryptoTickAction}
          accent="amber"
          onStart={() => runToggle(false, "/api/admin/crypto-tick-service/start", "/api/admin/crypto-tick-service/stop", setCryptoTickAction, setCryptoTickStatus)}
          onStop={() => runToggle(true, "/api/admin/crypto-tick-service/start", "/api/admin/crypto-tick-service/stop", setCryptoTickAction, setCryptoTickStatus)}
        />
        <ServiceRow
          title="LSE feeds"
          detail={lseServiceDetail(lseTickStatus)}
          icon={Globe}
          status={lseTickStatus}
          action={lseTickAction}
          accent="violet"
          onStart={() => runToggle(false, "/api/admin/lse-tick-service/start", "/api/admin/lse-tick-service/stop", setLseTickAction, setLseTickStatus)}
          onStop={() => runToggle(true, "/api/admin/lse-tick-service/start", "/api/admin/lse-tick-service/stop", setLseTickAction, setLseTickStatus)}
        />
        <ServiceRow
          title="GTT engine"
          detail={`${gttStatus?.pendingCount ?? 0} pending triggers`}
          icon={Target}
          status={gttStatus}
          action={gttAction}
          onStart={() => runToggle(false, "/api/admin/gtt-service/start", "/api/admin/gtt-service/stop", setGttAction, setGttStatus)}
          onStop={() => runToggle(true, "/api/admin/gtt-service/start", "/api/admin/gtt-service/stop", setGttAction, setGttStatus)}
        />
        <ServiceRow
          title="Portfolio monitor"
          detail="Auto square-off on loss limit"
          icon={ShieldAlert}
          status={portfolioMonitorStatus}
          action={portfolioMonitorAction}
          accent="amber"
          onStart={() => runToggle(false, "/api/admin/portfolio-monitor/start", "/api/admin/portfolio-monitor/stop", setPortfolioMonitorAction, setPortfolioMonitorStatus)}
          onStop={() => runToggle(true, "/api/admin/portfolio-monitor/start", "/api/admin/portfolio-monitor/stop", setPortfolioMonitorAction, setPortfolioMonitorStatus)}
        />
        <ServiceRow
          title="Carry forward"
          detail={carryForwardStatus?.checkTime ? `${carryForwardStatus.checkTime} IST` : "Daily MIS → NRML"}
          icon={Moon}
          status={carryForwardStatus}
          action={carryForwardAction}
          accent="indigo"
          onStart={() => runToggle(false, "/api/admin/carry-forward-monitor/start", "/api/admin/carry-forward-monitor/stop", setCarryForwardAction, setCarryForwardStatus)}
          onStop={() => runToggle(true, "/api/admin/carry-forward-monitor/start", "/api/admin/carry-forward-monitor/stop", setCarryForwardAction, setCarryForwardStatus)}
          extra={
            <button type="button" onClick={runCarryNow} disabled={!!carryForwardAction} className="rounded-lg border border-zinc-200 px-2 py-1 text-[10px] font-semibold text-zinc-600 hover:bg-zinc-50 disabled:opacity-50">
              {carryForwardAction === "run" ? <Loader2 className="size-3 animate-spin" /> : "Run"}
            </button>
          }
        />
        <ServiceRow
          title="Instrument maintain"
          detail={instrumentMaintainStatus?.checkTime ? `${instrumentMaintainStatus.checkTime} IST` : "Expiries + ATM strikes"}
          icon={Layers}
          status={instrumentMaintainStatus}
          action={instrumentMaintainAction}
          accent="violet"
          onStart={() => runToggle(false, "/api/admin/instrument-maintain-monitor/start", "/api/admin/instrument-maintain-monitor/stop", setInstrumentMaintainAction, setInstrumentMaintainStatus)}
          onStop={() => runToggle(true, "/api/admin/instrument-maintain-monitor/start", "/api/admin/instrument-maintain-monitor/stop", setInstrumentMaintainAction, setInstrumentMaintainStatus)}
          extra={
            <button type="button" onClick={runInstrumentMaintainNow} disabled={!!instrumentMaintainAction} className="rounded-lg border border-zinc-200 px-2 py-1 text-[10px] font-semibold text-zinc-600 hover:bg-zinc-50 disabled:opacity-50">
              {instrumentMaintainAction === "run" ? <Loader2 className="size-3 animate-spin" /> : "Run"}
            </button>
          }
        />
      </div>
      {(tickStatus?.running === false || !tickStatus) && (
        <p className="flex items-start gap-1.5 border-t border-zinc-100 px-3.5 py-2 text-[11px] text-amber-700 dark:border-border dark:text-amber-400">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          Kite token expires daily at 6:00 AM IST — refresh via the panel below.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 px-3.5 py-2.5 dark:border-border">
        <div className="flex min-w-0 items-start gap-2">
          <CandlestickChart className="mt-0.5 size-4 shrink-0 text-[#0052FF]" />
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-zinc-900 dark:text-foreground">Daily OHLC</p>
            <p className="text-[11px] text-zinc-500">
              {ohlcStatus?.storedToday
                ? `${ohlcStatus.storedToday} stored · ${ohlcStatus.tradeDate || "today"}`
                : "Prev close + day range for sparkline / % change"}
              {ohlcStatus?.lastSynced
                ? ` · last ${new Date(ohlcStatus.lastSynced).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`
                : ""}
            </p>
            {ohlcMsg && <p className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">{ohlcMsg}</p>}
          </div>
        </div>
        <button
          type="button"
          onClick={runOhlcSync}
          disabled={ohlcSyncing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#0052FF]/25 bg-[#0052FF]/8 px-3 py-1.5 text-[11px] font-semibold text-[#0052FF] hover:bg-[#0052FF]/12 disabled:opacity-50"
        >
          {ohlcSyncing ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
          Sync OHLC
        </button>
      </div>
    </section>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-zinc-900 dark:text-foreground">Dashboard</h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            {servicesRunning}/6 services · {stats?.onlineUsers ?? 0} online · IST
          </p>
        </div>
        <button
          type="button"
          onClick={refreshAll}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-card px-3 py-1.5 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 dark:border-border dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <RefreshCw className="size-3.5" />
          Refresh
        </button>
      </div>

      {monitorSection}

      <SystemLogsPanel
        logs={systemLogs}
        loading={logsLoading}
        onClear={clearSystemLogs}
        clearing={clearingLogs}
      />

      <KiteTokenPanel compact />

      {/* Financial period tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-foreground">Financial overview</h2>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={statsDate}
            onChange={(e) => {
              setStatsDate(e.target.value);
              if (e.target.value) setPeriod("today");
            }}
            className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 dark:border-border dark:bg-zinc-900 dark:text-zinc-200"
            title="Pick a specific IST day (overrides Today when set)"
          />
          {statsDate && (
            <button
              type="button"
              onClick={() => setStatsDate("")}
              className="rounded-lg border border-zinc-200 px-2 py-1 text-[10px] font-semibold text-zinc-500 hover:bg-zinc-50 dark:border-border"
            >
              Clear date
            </button>
          )}
          <div className="flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-border dark:bg-zinc-800">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPeriod(p.id);
                  if (p.id !== "today") setStatsDate("");
                }}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                  period === p.id
                    ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-50"
                    : "text-zinc-500 hover:text-zinc-800"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
        <Kpi icon={Receipt} label={`Brokerage (${periodLabel})`} value={fmtMoney(analytics?.brokerage?.platformBrokerage)} tone="indigo" sub={`${analytics?.brokerage?.tradeCount ?? 0} trades`} />
        <Kpi href="/admin/distributors" icon={Store} label={`Distributor earn. (${periodLabel})`} value={fmtMoney(analytics?.distributor?.total)} tone="teal" sub={`Br. ${fmtMoney(analytics?.distributor?.brokerage)}`} />
        <Kpi icon={TrendingUp} label="User profit paid" value={fmtMoney(analytics?.userPnl?.profitPaidToUsers)} tone="emerald" sub={periodLabel} />
        <Kpi icon={TrendingDown} label="User loss collected" value={fmtMoney(analytics?.userPnl?.lossCollectedFromUsers)} tone="rose" sub={periodLabel} />
        <Kpi icon={Scale} label="Platform vs users" value={fmtMoney(analytics?.userPnl?.platformVsUsers)} tone={analytics?.userPnl?.platformVsUsers >= 0 ? "emerald" : "rose"} sub="Loss − profit" />
        <Kpi icon={DollarSign} label="Deposits approved" value={fmtMoney(analytics?.funding?.depositsApproved)} tone="violet" sub={`${analytics?.funding?.depositsCount ?? 0} txns`} />
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Kpi href="/admin/users" icon={Users} label="Users" value={stats?.totalUsers ?? "—"} tone="blue" />
        <Kpi href="/admin/users?online=1" icon={CircleDot} label="Online" value={stats?.onlineUsers ?? 0} tone="emerald" />
        <Kpi icon={Wallet} label="Wallet sum" value={fmtMoney(stats?.totalWallet)} tone="violet" />
        <Kpi href="/admin/positions" icon={BarChart3} label="Open positions" value={stats?.openPositions ?? 0} tone="orange" />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section className="rounded-xl border border-zinc-200 bg-card p-4 shadow-sm xl:col-span-12 dark:border-border">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-foreground">Last 7 days</h2>
              <p className="text-[11px] text-zinc-400">Grouped bar chart · IST calendar days</p>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-[11px] font-medium">
              {CHART_BARS.map((b) => (
                <span key={b.key} className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                  <span className="size-3 rounded-sm" style={{ backgroundColor: b.color }} />
                  {b.label}
                </span>
              ))}
            </div>
          </div>
          <WeekChart data={analytics?.chart || []} bars={CHART_BARS} />
        </section>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
        <div className="md:col-span-1 xl:col-span-4">
          <UserPnlList title="Top 5 profit" users={analytics?.topProfitUsersToday} variant="profit" dayLabel={pnlDayLabel} />
        </div>
        <div className="md:col-span-1 xl:col-span-4">
          <UserPnlList title="Top 5 loss" users={analytics?.topLossUsersToday} variant="loss" dayLabel={pnlDayLabel} />
        </div>

        {/* Top distributors */}
        <section className="rounded-xl border border-zinc-200 bg-card shadow-sm md:col-span-2 xl:col-span-4 dark:border-border">
          <div className="flex items-center justify-between border-b border-zinc-100 px-3.5 py-2.5 dark:border-border">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-foreground">Top distributors</h2>
            <span className="text-[10px] text-zinc-400">{periodLabel}</span>
          </div>
          <div className="max-h-[200px] overflow-y-auto divide-y divide-zinc-100 dark:divide-border">
            {(analytics?.distributor?.top || []).length === 0 ? (
              <p className="px-3.5 py-6 text-center text-sm text-zinc-400">No earnings in period</p>
            ) : (
              analytics.distributor.top.map((d, i) => (
                <Link
                  key={d.id}
                  href={`/admin/distributors`}
                  className="flex items-center gap-2 px-3.5 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-teal-100 text-[10px] font-bold text-teal-700">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-zinc-800 dark:text-zinc-200">{d.name}</p>
                    <p className="text-[10px] text-zinc-400">{d.code}</p>
                  </div>
                  <span className="text-sm font-bold tabular-nums text-teal-700">{fmtMoney(d.earnings)}</span>
                </Link>
              ))
            )}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* User PnL vs platform card */}
        <section className="rounded-xl border border-zinc-200 bg-card p-4 shadow-sm xl:col-span-4 dark:border-border">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-foreground">User P&amp;L vs platform ({periodLabel})</h2>
          <p className="mt-1 text-[11px] text-zinc-500">Realized closes from real users only — demo accounts excluded.</p>
          <div className="mt-4 space-y-3">
            <div>
              <div className="flex justify-between text-xs">
                <span className="text-emerald-600 font-medium">Profit to users</span>
                <span className="font-bold tabular-nums">{fmtMoneyDec(analytics?.userPnl?.profitPaidToUsers)}</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                <div
                  className="h-full rounded-full bg-emerald-500"
                  style={{
                    width: `${Math.min(100, ((analytics?.userPnl?.profitPaidToUsers || 0) / Math.max(analytics?.userPnl?.profitPaidToUsers || 0, analytics?.userPnl?.lossCollectedFromUsers || 1, 1)) * 100)}%`,
                  }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs">
                <span className="text-rose-600 font-medium">Loss from users</span>
                <span className="font-bold tabular-nums">{fmtMoneyDec(analytics?.userPnl?.lossCollectedFromUsers)}</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                <div
                  className="h-full rounded-full bg-rose-500"
                  style={{
                    width: `${Math.min(100, ((analytics?.userPnl?.lossCollectedFromUsers || 0) / Math.max(analytics?.userPnl?.profitPaidToUsers || 0, analytics?.userPnl?.lossCollectedFromUsers || 1, 1)) * 100)}%`,
                  }}
                />
              </div>
            </div>
            <div className="rounded-lg bg-zinc-50 px-3 py-2 dark:bg-zinc-800/50">
              <p className="text-[10px] uppercase text-zinc-400">Net user P&amp;L</p>
              <p className={`text-lg font-bold tabular-nums ${(analytics?.userPnl?.netUserPnl ?? 0) >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                {fmtMoneyDec(analytics?.userPnl?.netUserPnl)}
              </p>
            </div>
            <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 px-3 py-2 dark:border-indigo-900/40 dark:bg-indigo-950/20">
              <p className="text-[10px] uppercase text-indigo-500">Distributor deposit comm.</p>
              <p className="text-sm font-bold tabular-nums text-indigo-700">{fmtMoney(analytics?.distributor?.deposit)}</p>
            </div>
          </div>
        </section>

        {/* Recent PnL trades */}
        <section className="rounded-xl border border-zinc-200 bg-card shadow-sm xl:col-span-4 dark:border-border">
          <div className="flex items-center justify-between border-b border-zinc-100 px-3.5 py-2.5 dark:border-border">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-foreground">Recent closes</h2>
            <Link href="/admin/trade-history" className="text-[11px] font-semibold text-primary hover:underline">All trades</Link>
          </div>
          <div className="max-h-[280px] overflow-y-auto">
            {(analytics?.recentPnlTrades || []).length === 0 ? (
              <p className="px-3.5 py-8 text-center text-sm text-zinc-400">No closes yet</p>
            ) : (
              analytics.recentPnlTrades.map((t) => (
                <div key={t.id} className="flex items-center gap-2 border-b border-zinc-50 px-3.5 py-2 last:border-0 dark:border-zinc-800/50">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-zinc-800 dark:text-zinc-200">{t.title}</p>
                    <p className="truncate text-[10px] text-zinc-400">{t.userName}</p>
                  </div>
                  <span className={`shrink-0 text-sm font-bold tabular-nums ${t.amount >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                    {t.amount >= 0 ? "+" : ""}{fmtMoneyDec(t.amount)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Action queue */}
        <section className="rounded-xl border border-zinc-200 bg-card shadow-sm xl:col-span-4 dark:border-border">
          <div className="flex items-center justify-between border-b border-zinc-100 px-3.5 py-2.5 dark:border-border">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-foreground">Action queue</h2>
          </div>
          <div className="divide-y divide-zinc-100 dark:divide-border">
            {queueItems.map(({ href, label, count, icon: Icon, tone }) => (
              <Link
                key={href}
                href={href}
                className="flex items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
              >
                <Icon className={`size-4 ${tone}`} />
                <span className="flex-1 text-sm font-medium text-zinc-700 dark:text-zinc-200">{label}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${count > 0 ? "bg-amber-100 text-amber-800" : "bg-zinc-100 text-zinc-500"}`}>
                  {count}
                </span>
                <ArrowRight className="size-3.5 text-zinc-300" />
              </Link>
            ))}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section className="rounded-xl border border-zinc-200 bg-card shadow-sm xl:col-span-6 dark:border-border">
          <div className="flex items-center justify-between border-b border-zinc-100 px-3.5 py-2.5 dark:border-border">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-foreground">
              <OnlineDot online size="md" />
              Online now
            </h2>
            <Link href="/admin/users?online=1" className="text-[11px] font-semibold text-primary hover:underline">View all</Link>
          </div>
          <div className="max-h-[220px] overflow-y-auto">
            {(stats?.onlinePreview || []).length === 0 ? (
              <p className="px-3.5 py-8 text-center text-sm text-zinc-400">No users online</p>
            ) : (
              stats.onlinePreview.map((u) => (
                <Link key={u.id} href={`/admin/users/${u.id}`} className="flex items-center gap-2.5 px-3.5 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  <OnlineDot online />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{u.name}</p>
                    <p className="truncate text-[11px] text-zinc-400">{u.email || u.phone}</p>
                  </div>
                </Link>
              ))
            )}
          </div>
        </section>

        <section className="rounded-xl border border-zinc-200 bg-card shadow-sm xl:col-span-6 dark:border-border">
          <div className="border-b border-zinc-100 px-3.5 py-2.5 dark:border-border">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-foreground">Snapshot</h2>
          </div>
          <div className="grid grid-cols-3 gap-px bg-zinc-100 dark:bg-border">
            {[
              { label: "Approved", value: stats?.approved ?? 0, icon: CheckCircle2, color: "text-emerald-600" },
              { label: "Banned", value: stats?.rejected ?? 0, icon: XCircle, color: "text-rose-600" },
              { label: "New today", value: stats?.newUsersToday ?? 0, icon: UserPlus, color: "text-blue-600" },
              { label: "Withdrawals", value: fmtMoney(analytics?.funding?.withdrawalsApproved), icon: ArrowDownToLine, color: "text-violet-600" },
              { label: "KYC", value: stats?.pendingKyc ?? 0, icon: IdCard, color: "text-blue-600" },
              { label: "Flagged", value: stats?.flagged ?? 0, icon: Flag, color: "text-orange-600" },
            ].map(({ label, value, icon: Icon, color }) => (
              <div key={label} className="bg-card px-3 py-3">
                <div className="flex items-center gap-1 text-[10px] font-semibold uppercase text-zinc-400">
                  <Icon className={`size-3 ${color}`} />
                  {label}
                </div>
                <p className="mt-1 text-lg font-bold text-zinc-900 dark:text-foreground">{value}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Signup location ranklists</p>
        <label className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          Rows per list
          <select
            value={locationRankLimit}
            onChange={(e) => setLocationRankLimit(Number(e.target.value))}
            className="rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-800 outline-none focus:border-primary dark:border-border dark:bg-zinc-900 dark:text-zinc-200"
          >
            {LOCATION_ROW_OPTIONS.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <section className="rounded-xl border border-zinc-200 bg-card shadow-sm dark:border-border">
        <div className="flex items-center justify-between border-b border-zinc-100 px-3.5 py-2.5 dark:border-border">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-foreground">
            <MapPin className="size-4 text-primary" />
            Users by state
          </h2>
          <span className="text-[11px] text-zinc-400">
            Top {(stateRanklist?.ranklist || []).length} of {stateRanklist?.totalStateGroups ?? 0}
          </span>
        </div>
        <div className="max-h-[520px] overflow-y-auto divide-y divide-zinc-100 dark:divide-border">
          {(stateRanklist?.ranklist || []).length === 0 ? (
            <p className="px-3.5 py-8 text-center text-sm text-zinc-400">
              No state data yet. Captured automatically on signup.
            </p>
          ) : (
            stateRanklist.ranklist.map((row, index) => {
              const max = stateRanklist.ranklist[0]?.userCount || 1;
              const pct = Math.max(4, Math.round((row.userCount / max) * 100));
              return (
                <div key={row.state} className="px-3.5 py-2.5">
                  <div className="flex items-center gap-3">
                    <span className="w-5 shrink-0 text-xs font-bold text-zinc-400">{index + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/admin/users?state=${encodeURIComponent(row.state)}`}
                          className="truncate text-sm font-medium text-zinc-800 hover:text-primary dark:text-zinc-200"
                        >
                          {row.state}
                        </Link>
                        <span className="shrink-0 text-sm font-bold tabular-nums text-zinc-900 dark:text-foreground">
                          {row.userCount}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                        <div className="h-full rounded-full bg-primary/70" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      <section className="rounded-xl border border-zinc-200 bg-card shadow-sm dark:border-border">
        <div className="flex items-center justify-between border-b border-zinc-100 px-3.5 py-2.5 dark:border-border">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-foreground">
            <MapPin className="size-4 text-violet-500" />
            Users by city
          </h2>
          <span className="text-[11px] text-zinc-400">
            Top {(stateRanklist?.cityRanklist || []).length} of {stateRanklist?.totalCityGroups ?? 0}
          </span>
        </div>
        <div className="max-h-[520px] overflow-y-auto divide-y divide-zinc-100 dark:divide-border">
          {(stateRanklist?.cityRanklist || []).length === 0 ? (
            <p className="px-3.5 py-8 text-center text-sm text-zinc-400">
              No city data yet. Captured automatically on signup.
            </p>
          ) : (
            stateRanklist.cityRanklist.map((row, index) => {
              const max = stateRanklist.cityRanklist[0]?.userCount || 1;
              const pct = Math.max(4, Math.round((row.userCount / max) * 100));
              return (
                <div key={`${row.city}-${row.state || ""}`} className="px-3.5 py-2.5">
                  <div className="flex items-center gap-3">
                    <span className="w-5 shrink-0 text-xs font-bold text-zinc-400">{index + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/admin/users?city=${encodeURIComponent(row.city)}${row.state ? `&state=${encodeURIComponent(row.state)}` : ""}`}
                          className="truncate text-sm font-medium text-zinc-800 hover:text-primary dark:text-zinc-200"
                        >
                          {row.label}
                        </Link>
                        <span className="shrink-0 text-sm font-bold tabular-nums text-zinc-900 dark:text-foreground">
                          {row.userCount}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                        <div className="h-full rounded-full bg-violet-500/70" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
      </div>
    </div>
  );
}

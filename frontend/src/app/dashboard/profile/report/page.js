"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Calendar,
  Loader2,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import {
  FeatureAlert,
  FeatureCard,
  FeatureLoader,
  FeaturePageBody,
  FeaturePageShell,
  TradePageHeader,
} from "@/components/FeaturePageUi";
import { DASH_UP_TEXT, DASH_DOWN_TEXT } from "@/lib/dashboardUi";
import { fmt } from "@/lib/walletUi";

const API_BASE = "";
const PERIODS = [
  { key: "day", label: "Today" },
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
  { key: "custom", label: "Custom" },
];

function authHeaders() {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function fmtPnl(n) {
  const num = Number(n);
  if (Number.isNaN(num)) return "—";
  return `${num >= 0 ? "+" : ""}₹${fmt(num)}`;
}

function fmtRangeLabel(from, to, period) {
  if (!from || !to) return "";
  const fmtDate = (iso) => {
    const d = new Date(`${iso}T12:00:00+05:30`);
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  };
  if (period === "day" || from === to) return fmtDate(from);
  return `${fmtDate(from)} – ${fmtDate(to)}`;
}

function pnlClass(n) {
  const num = Number(n);
  if (Number.isNaN(num) || num === 0) return "text-zinc-600 dark:text-zinc-300";
  return num > 0 ? DASH_UP_TEXT : DASH_DOWN_TEXT;
}

export default function PnlReportPage() {
  const [period, setPeriod] = useState("day");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const query = useMemo(() => {
    const p = new URLSearchParams({ period });
    if (period === "custom" && customFrom && customTo) {
      p.set("from", customFrom);
      p.set("to", customTo);
    }
    return p.toString();
  }, [period, customFrom, customTo]);

  const load = useCallback(() => {
    if (period === "custom" && (!customFrom || !customTo)) {
      setData(null);
      setLoading(false);
      setError("");
      return;
    }
    setLoading(true);
    setError("");
    fetch(`${API_BASE}/api/user/pnl-report?${query}`, { headers: authHeaders() })
      .then((r) => safeJson(r, { error: "Failed to load" }).then((body) => ({ ok: r.ok, body })))
      .then(({ ok, body }) => {
        if (!ok) {
          setError(body.error || "Could not load report");
          setData(null);
          return;
        }
        setData(body);
      })
      .catch(() => {
        setError("Network error");
        setData(null);
      })
      .finally(() => setLoading(false));
  }, [query, period, customFrom, customTo]);

  useEffect(() => {
    load();
  }, [load]);

  const rangeLabel = data ? fmtRangeLabel(data.dateFrom, data.dateTo, data.period) : "";

  return (
    <FeaturePageShell>
      <TradePageHeader
        title="P&L Report"
        subtitle="Realized profit & loss from closed trades (IST)"
        backHref="/dashboard/profile"
      />
      <FeaturePageBody>
        <div className="flex flex-wrap gap-2">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setPeriod(p.key)}
              className={`rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-colors ${
                period === p.key
                  ? "bg-primary text-primary-foreground"
                  : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
              }`}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-zinc-200 px-3 py-1.5 text-[12px] font-semibold text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Refresh
          </button>
        </div>

        {period === "custom" ? (
          <FeatureCard className="mt-3 p-3">
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              <Calendar className="size-3.5" />
              Custom range
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-[11px] text-zinc-500">
                From
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                />
              </label>
              <label className="block text-[11px] text-zinc-500">
                To
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                />
              </label>
            </div>
            {customFrom && customTo ? (
              <button
                type="button"
                onClick={load}
                className="mt-3 w-full rounded-xl bg-primary py-2.5 text-sm font-bold text-primary-foreground"
              >
                Apply range
              </button>
            ) : (
              <p className="mt-2 text-[11px] text-zinc-400">Pick start and end dates, then apply.</p>
            )}
          </FeatureCard>
        ) : null}

        {error ? (
          <div className="mt-3">
            <FeatureAlert>{error}</FeatureAlert>
          </div>
        ) : null}

        {loading && !data ? <FeatureLoader label="Loading report…" /> : null}

        {data ? (
          <>
            <FeatureCard className="mt-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-400">Net realized P&L</p>
                  <p className={`mt-1 text-2xl font-bold tabular-nums tracking-[-0.03em] ${pnlClass(data.totalPnl)}`}>
                    {fmtPnl(data.totalPnl)}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500">{rangeLabel}</p>
                </div>
                <span className="flex size-10 items-center justify-center rounded-xl bg-zinc-100 text-zinc-600 dark:bg-zinc-800">
                  <BarChart3 className="size-5" />
                </span>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2">
                <motionStat label="Trades" value={String(data.tradeCount ?? 0)} />
                <motionStat
                  label="Wins"
                  value={String(data.wins ?? 0)}
                  icon={TrendingUp}
                  tone="text-emerald-600 dark:text-emerald-400"
                />
                <motionStat
                  label="Losses"
                  value={String(data.losses ?? 0)}
                  icon={TrendingDown}
                  tone="text-rose-600 dark:text-rose-400"
                />
              </div>
              {data.tradeCount > 0 ? (
                <p className="mt-3 text-[11px] text-zinc-500">
                  Win rate{" "}
                  <span className="font-semibold text-zinc-700 dark:text-zinc-200">{data.winRate ?? 0}%</span>
                </p>
              ) : null}
            </FeatureCard>

            {data.byDay?.length > 1 ? (
              <section className="mt-4">
                <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                  Daily breakdown
                </p>
                <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-100 dark:bg-zinc-900/50 dark:ring-zinc-800">
                  {data.byDay.map((row) => (
                    <div
                      key={row.date}
                      className="flex items-center justify-between border-b border-zinc-100 px-3.5 py-3 last:border-b-0 dark:border-zinc-800"
                    >
                      <div>
                        <p className="text-[13px] font-medium text-zinc-800 dark:text-zinc-100">
                          {new Date(`${row.date}T12:00:00+05:30`).toLocaleDateString("en-IN", {
                            weekday: "short",
                            day: "numeric",
                            month: "short",
                          })}
                        </p>
                        <p className="text-[10px] text-zinc-500">
                          {row.trades} trade{row.trades === 1 ? "" : "s"}
                          {row.wins || row.losses ? ` · ${row.wins}W / ${row.losses}L` : ""}
                        </p>
                      </div>
                      <p className={`text-[14px] font-bold tabular-nums ${pnlClass(row.pnl)}`}>{fmtPnl(row.pnl)}</p>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="mt-4">
              <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                Closed trades
              </p>
              {data.trades?.length === 0 ? (
                <p className="rounded-2xl bg-zinc-50 px-4 py-8 text-center text-sm text-zinc-500 dark:bg-zinc-900/40">
                  No closed trades in this period.
                </p>
              ) : (
                <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-100 dark:bg-zinc-900/50 dark:ring-zinc-800">
                  {data.trades.map((t) => (
                    <div
                      key={t.id}
                      className="border-b border-zinc-100 px-3.5 py-3 last:border-b-0 dark:border-zinc-800"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-semibold text-zinc-900 dark:text-zinc-50">
                            {t.instrumentName}
                          </p>
                          <p className="mt-0.5 text-[10px] uppercase tracking-wide text-zinc-400">
                            {t.segment} · {t.side}
                            {t.closeReasonLabel ? ` · ${t.closeReasonLabel}` : ""}
                          </p>
                        </div>
                        <p className={`shrink-0 text-[14px] font-bold tabular-nums ${pnlClass(t.pnl)}`}>
                          {t.pnl != null ? fmtPnl(t.pnl) : "—"}
                        </p>
                      </div>
                      {t.exitTime ? (
                        <p className="mt-1 text-[10px] tabular-nums text-zinc-400">
                          {new Date(t.exitTime).toLocaleString("en-IN", {
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}
      </FeaturePageBody>
    </FeaturePageShell>
  );
}

function motionStat({ label, value, icon: Icon, tone = "text-zinc-900 dark:text-zinc-50" }) {
  return (
    <div className="rounded-xl bg-[var(--dash-bg)] px-2.5 py-2 dark:bg-zinc-800/50">
      <p className="text-[9px] font-bold uppercase tracking-[0.08em] text-zinc-500">{label}</p>
      <p className={`mt-0.5 flex items-center gap-1 text-[15px] font-bold tabular-nums ${tone}`}>
        {Icon ? <Icon className="size-3.5 opacity-80" /> : null}
        {value}
      </p>
    </div>
  );
}
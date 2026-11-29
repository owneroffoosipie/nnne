"use client";

import { FUNDING_PERIODS, fmtFundingMoney } from "@/lib/fundingPeriod";

export default function FundingPeriodSummary({
  kind = "deposit",
  period,
  onPeriodChange,
  customFrom,
  customTo,
  onCustomFromChange,
  onCustomToChange,
  periodLabel,
  periodSummary,
}) {
  const label = kind === "deposit" ? "Deposits" : "Withdrawals";
  const summary = periodSummary || {};
  const completed = summary.completed || { count: 0, total: 0 };
  const pending = summary.pending || { count: 0, total: 0 };
  const rejected = summary.rejected || { count: 0, total: 0 };
  const all = summary.all || { count: 0, total: 0 };

  return (
    <div className="mb-4 space-y-3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wide text-zinc-400 mr-1">Period</span>
          {FUNDING_PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onPeriodChange(p.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                period === p.id
                  ? "bg-primary text-white shadow-sm"
                  : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        {period === "custom" && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={customFrom}
              max={customTo || undefined}
              onChange={(e) => onCustomFromChange(e.target.value)}
              className="rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-sm dark:border-border dark:bg-zinc-900/80"
            />
            <span className="text-xs text-zinc-400">→</span>
            <input
              type="date"
              value={customTo}
              min={customFrom || undefined}
              onChange={(e) => onCustomToChange(e.target.value)}
              className="rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-sm dark:border-border dark:bg-zinc-900/80"
            />
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 dark:bg-emerald-950/20 dark:border-emerald-900/50 p-3">
          <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
            Completed {label}
          </p>
          <p className="mt-1 text-lg font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">
            {fmtFundingMoney(completed.total)}
          </p>
          <p className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80">
            {completed.count} approved
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 dark:bg-amber-950/20 dark:border-amber-900/50 p-3">
          <p className="text-[10px] font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400">
            Pending {label}
          </p>
          <p className="mt-1 text-lg font-bold text-amber-800 dark:text-amber-300 tabular-nums">
            {fmtFundingMoney(pending.total)}
          </p>
          <p className="text-[11px] text-amber-700/80 dark:text-amber-400/80">
            {pending.count} awaiting
          </p>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50/80 dark:bg-rose-950/20 dark:border-rose-900/50 p-3">
          <p className="text-[10px] font-bold uppercase tracking-wide text-rose-600 dark:text-rose-400">
            Rejected {label}
          </p>
          <p className="mt-1 text-lg font-bold text-rose-800 dark:text-rose-300 tabular-nums">
            {fmtFundingMoney(rejected.total)}
          </p>
          <p className="text-[11px] text-rose-700/80 dark:text-rose-400/80">
            {rejected.count} rejected
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 dark:bg-zinc-900/40 dark:border-border p-3">
          <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">
            Net approved ({periodLabel || "period"})
          </p>
          <p className="mt-1 text-lg font-bold text-zinc-900 dark:text-foreground tabular-nums">
            {fmtFundingMoney(completed.total)}
          </p>
          <p className="text-[11px] text-zinc-500">
            {all.count} total request{all.count === 1 ? "" : "s"} in range
          </p>
        </div>
      </div>
    </div>
  );
}

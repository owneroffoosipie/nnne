"use client";

import Link from "next/link";
import { formatMarginLevel } from "@/lib/marginLevel";

function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num) ? "—" : num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function MarginEquityGrid({
  summary,
  currency = "₹",
  compact = false,
  showHoldingBlock = true,
  showWalletLink = false,
}) {
  if (!summary) return null;

  const {
    equity,
    marginUsed,
    positionMarginUsed,
    gttMarginReserved,
    freeMargin,
    marginLevel,
    holdingMargin,
    intradayMarginUsed,
    unrealizedPnl,
    inMarginCall,
    atLiquidationRisk,
    liquidationLevel,
    canCarryForward,
  } = summary;

  const cellPad = compact ? "px-2.5 py-2" : "px-3 py-2.5";
  const valueSize = compact ? "text-sm" : "text-base";

  return (
    <div className="space-y-3">
      {(inMarginCall || atLiquidationRisk) && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs ${
            atLiquidationRisk
              ? "border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-400"
              : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-400"
          }`}
        >
          {atLiquidationRisk
            ? `Liquidation risk: margin level below ${liquidationLevel}%.`
            : "Margin call: add funds or reduce exposure."}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div className={`rounded-lg border border-blue-100 bg-blue-50/60 dark:border-blue-800 dark:bg-blue-950/40 ${cellPad}`}>
          <p className="text-[10px] font-medium uppercase tracking-wide text-blue-700 dark:text-blue-400">Equity</p>
          <p className={`mt-0.5 font-bold tabular-nums text-blue-900 dark:text-blue-300 ${valueSize}`}>
            {currency}{fmt(equity)}
          </p>
          {!compact && <p className="mt-0.5 text-[10px] text-blue-600/80 dark:text-blue-400/70">Wallet + open P&amp;L</p>}
        </div>
        <div className={`rounded-lg border border-amber-100 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/40 ${cellPad}`}>
          <p className="text-[10px] font-medium uppercase tracking-wide text-amber-700 dark:text-amber-400">Used Margin</p>
          <p className={`mt-0.5 font-bold tabular-nums text-amber-800 dark:text-amber-300 ${valueSize}`}>
            {currency}{fmt(marginUsed)}
          </p>
          {gttMarginReserved > 0 && (
            <p className="mt-0.5 text-[10px] leading-snug text-amber-700/90 dark:text-amber-400/80">
              Positions {currency}{fmt(positionMarginUsed)} · Pending {currency}{fmt(gttMarginReserved)}
            </p>
          )}
        </div>
        <div className={`rounded-lg border border-emerald-100 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/50 ${cellPad}`}>
          <p className="text-[10px] font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">Free Margin</p>
          <p
            className={`mt-0.5 font-bold tabular-nums ${valueSize} ${
              freeMargin >= 0 ? "text-emerald-800 dark:text-emerald-300" : "text-red-600 dark:text-red-400"
            }`}
          >
            {currency}{fmt(freeMargin)}
          </p>
          {!compact && (
            <p className="mt-0.5 text-[10px] text-emerald-600/80 dark:text-emerald-400/70">Available for new trades</p>
          )}
        </div>
        <div
          className={`rounded-lg border ${cellPad} ${
            marginLevel == null
              ? "border-zinc-100 bg-zinc-50/60 dark:border-border dark:bg-zinc-900/40"
              : atLiquidationRisk
                ? "border-red-100 bg-red-50/60 dark:border-red-800 dark:bg-red-950/40"
                : inMarginCall
                  ? "border-amber-100 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/40"
                  : "border-violet-100 bg-violet-50/60 dark:border-violet-800 dark:bg-violet-950/40"
          }`}
        >
          <p className="text-[10px] font-medium uppercase tracking-wide text-zinc-600 dark:text-muted-foreground">
            Margin Level
          </p>
          <p
            className={`mt-0.5 font-bold tabular-nums ${valueSize} ${
              marginLevel == null
                ? "text-zinc-500"
                : atLiquidationRisk
                  ? "text-red-700 dark:text-red-400"
                  : inMarginCall
                    ? "text-amber-800 dark:text-amber-400"
                    : "text-violet-800 dark:text-violet-300"
            }`}
          >
            {formatMarginLevel(marginLevel)}
          </p>
        </div>
      </div>

      {unrealizedPnl !== 0 && (
        <p
          className={`text-xs tabular-nums ${unrealizedPnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}
        >
          Open P&amp;L: {unrealizedPnl >= 0 ? "+" : ""}{currency}{fmt(unrealizedPnl)}
        </p>
      )}

      {gttMarginReserved > 0 && (
        <div className="rounded-lg border border-orange-100 bg-orange-50/60 dark:border-orange-800 dark:bg-orange-950/40 px-3 py-2.5">
          <p className="text-[10px] font-medium uppercase tracking-wide text-orange-700 dark:text-orange-400">
            Reserved for pending orders
          </p>
          <p className="mt-1 text-sm font-bold tabular-nums text-orange-900 dark:text-orange-300">
            {currency}{fmt(gttMarginReserved)}
          </p>
          <p className="mt-1 text-[10px] text-orange-700/90 dark:text-orange-400/80 leading-relaxed">
            Margin held for open limit orders until they execute or are cancelled.
          </p>
          <Link
            href="/dashboard/portfolio?tab=pending"
            className="mt-1.5 inline-block text-[10px] font-semibold text-orange-800 underline dark:text-orange-300"
          >
            View pending orders →
          </Link>
        </div>
      )}

      {showHoldingBlock && intradayMarginUsed > 0 && holdingMargin > 0 && (
        <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 dark:border-indigo-800 dark:bg-indigo-950/40 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wide text-indigo-700 dark:text-indigo-400">
                Holding Margin (MIS → NRML)
              </p>
              <p className="mt-1 text-sm font-bold tabular-nums text-indigo-900 dark:text-indigo-300">
                {currency}{fmt(holdingMargin)}
              </p>
            </div>
            <span
              className={`text-[10px] font-semibold px-2 py-1 rounded-full ${
                canCarryForward
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-400"
                  : "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-400"
              }`}
            >
              {canCarryForward ? "Eligible" : "Shortfall"}
            </span>
          </div>
          <p className="mt-1 text-[10px] text-indigo-600/90 dark:text-indigo-400/80 leading-relaxed">
            Carry margin for open MIS positions. Equity must cover this to hold overnight.
          </p>
        </div>
      )}

      {showWalletLink && (
        <Link
          href="/dashboard/wallet"
          className="block text-center text-xs font-semibold text-primary hover:underline"
        >
          Open full wallet →
        </Link>
      )}
    </div>
  );
}

export { fmt };

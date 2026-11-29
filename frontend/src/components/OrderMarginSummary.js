"use client";

import { useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { useAppSettings } from "@/context/AppSettingsContext";
import {
  isBelowMinFreeMarginToTrade,
  parseMinFreeMarginToTrade,
} from "@/lib/minFreeMarginTrade";
import { MARGIN_PANEL } from "@/lib/tradeUi";

function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num) ? "—" : num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Broker-style margin block. Collapsible by default — total + free margin shown when closed.
 */
export default function OrderMarginSummary({
  rows = [],
  brokerage,
  otherTaxes,
  totalMargin,
  mainRequired,
  bonusUsed,
  bonusWalletBalance,
  bonusUsagePercent,
  leverage,
  freeMargin,
  freeMarginLoading,
  loading,
  loadingText = "Calculating…",
  holdingMargin,
  marginUsedLabel,
  currency = "₹",
  collapsible = true,
  defaultOpen = false,
}) {
  const [open, setOpen] = useState(defaultOpen);
  const panelClass = MARGIN_PANEL;

  const effectiveMainRequired =
    mainRequired != null && !Number.isNaN(Number(mainRequired))
      ? Number(mainRequired)
      : totalMargin != null && !Number.isNaN(Number(totalMargin))
        ? Number(totalMargin)
        : null;
  const bonusApplied = Number(bonusUsed) > 0 ? Number(bonusUsed) : 0;
  const remaining =
    freeMargin != null && effectiveMainRequired != null
      ? freeMargin - effectiveMainRequired
      : null;

  if (loading) {
    return (
      <div className={panelClass}>
        {(freeMarginLoading || freeMargin != null) && (
          <FreeMarginRow freeMargin={freeMargin} loading={freeMarginLoading} currency={currency} compact />
        )}
        <div className="flex items-center gap-2 text-zinc-500 dark:text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          <span className="text-[12px]">{loadingText}</span>
        </div>
      </div>
    );
  }

  const shortfall =
    freeMargin != null &&
    effectiveMainRequired != null &&
    Number(freeMargin) < Number(effectiveMainRequired);

  const header = (
    <div className="flex w-full items-center gap-2">
      <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
        <div className="min-w-0 rounded-xl bg-zinc-100/80 px-2.5 py-2 dark:bg-zinc-800/60">
          <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-zinc-400">
            Required
          </p>
          <p className="mt-0.5 truncate text-[15px] font-bold tabular-nums tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
            {currency}{fmt(totalMargin)}
          </p>
        </div>
        <div
          className={`min-w-0 rounded-xl px-2.5 py-2 ${
            freeMarginLoading
              ? "bg-zinc-100/80 dark:bg-zinc-800/60"
              : shortfall
                ? "bg-red-50 dark:bg-red-950/40"
                : "bg-emerald-50 dark:bg-emerald-950/30"
          }`}
        >
          <p
            className={`text-[10px] font-bold uppercase tracking-[0.06em] ${
              shortfall ? "text-red-400" : "text-zinc-400"
            }`}
          >
            Available
          </p>
          <p
            className={`mt-0.5 truncate text-[15px] font-bold tabular-nums tracking-[-0.02em] ${
              freeMarginLoading
                ? "text-zinc-400"
                : shortfall
                  ? "text-red-600 dark:text-red-400"
                  : "text-emerald-700 dark:text-emerald-400"
            }`}
          >
            {freeMarginLoading ? "…" : `${currency}${fmt(freeMargin)}`}
          </p>
        </div>
      </div>
      {collapsible ? (
        <ChevronDown
          className={`size-4 shrink-0 text-zinc-400 transition-transform ${open ? "rotate-180" : ""}`}
          strokeWidth={2.25}
        />
      ) : null}
    </div>
  );

  const details = (
    <div className={collapsible ? "mt-2.5 border-t border-zinc-100 pt-2.5 dark:border-zinc-800" : ""}>
      <FreeMarginRow freeMargin={freeMargin} loading={freeMarginLoading} currency={currency} compact />
      {bonusWalletBalance != null && (
        <div className="mb-1.5 flex justify-between border-b border-zinc-100 pb-1.5 text-[12px] font-medium text-violet-700 dark:border-zinc-800 dark:text-violet-300">
          <span>Bonus wallet</span>
          <span className="tabular-nums">{currency}{fmt(bonusWalletBalance)}</span>
        </div>
      )}
      {rows.map((row, i) => (
        <div
          key={i}
          className={`flex justify-between text-[12px] text-zinc-600 dark:text-muted-foreground ${i > 0 ? "mt-1" : ""}`}
        >
          <span>{row.label}</span>
          <span className="max-w-[65%] text-right tabular-nums">
            {typeof row.value === "number" ? `${currency}${fmt(row.value)}` : row.value}
          </span>
        </div>
      ))}
      {leverage != null && Number(leverage) > 1 && (
        <div className="mt-1 flex justify-between text-[12px] text-zinc-600 dark:text-muted-foreground">
          <span>Leverage</span>
          <span className="tabular-nums">{leverage}x</span>
        </div>
      )}
      <div className="mt-1 flex justify-between text-[12px] text-zinc-600 dark:text-muted-foreground">
        <span>Brokerage</span>
        <span className="tabular-nums">{currency}{fmt(brokerage)}</span>
      </div>
      {otherTaxes != null && Number(otherTaxes) > 0 && (
        <div className="mt-1 flex justify-between text-[12px] text-zinc-600 dark:text-muted-foreground">
          <span>Other taxes</span>
          <span className="tabular-nums">{currency}{fmt(otherTaxes)}</span>
        </div>
      )}
      <div className="mt-1.5 flex justify-between border-t border-zinc-100 pt-1.5 text-[13px] font-bold text-zinc-900 dark:border-zinc-800 dark:text-foreground">
        <span>Total Margin</span>
        <span className="tabular-nums">{currency}{fmt(totalMargin)}</span>
      </div>
      {bonusApplied > 0 && (
        <>
          <div className="mt-1 flex justify-between text-[12px] font-medium text-violet-700 dark:text-violet-300">
            <span>Bonus ({bonusUsagePercent ?? "—"}%)</span>
            <span className="tabular-nums">−{currency}{fmt(bonusApplied)}</span>
          </div>
          <div className="mt-1 flex justify-between text-[12px] font-semibold text-zinc-900 dark:text-foreground">
            <span>From main wallet</span>
            <span className="tabular-nums">{currency}{fmt(effectiveMainRequired)}</span>
          </div>
        </>
      )}
      {remaining != null && (
        <div
          className={`mt-1 flex justify-between text-[11px] font-medium ${
            remaining >= 0 ? "text-zinc-500" : "text-red-600 dark:text-red-400"
          }`}
        >
          <span>Free after order</span>
          <span className="tabular-nums">{currency}{fmt(remaining)}</span>
        </div>
      )}
      {marginUsedLabel != null && (
        <div className="mt-1 flex justify-between text-[11px] text-zinc-500">
          <span>Margin used</span>
          <span className="tabular-nums font-medium">{currency}{fmt(marginUsedLabel)}</span>
        </div>
      )}
      {holdingMargin != null && holdingMargin > 0 && (
        <div className="mt-2 rounded-lg border border-indigo-100 bg-indigo-50/50 px-2.5 py-1.5 text-[11px] dark:border-indigo-800 dark:bg-indigo-950/40">
          <div className="flex justify-between gap-2">
            <span className="font-medium text-indigo-700 dark:text-indigo-400">Holding margin</span>
            <span className="shrink-0 font-bold tabular-nums text-indigo-900 dark:text-indigo-300">
              {currency}{fmt(holdingMargin)}
            </span>
          </div>
        </div>
      )}
    </div>
  );

  if (!collapsible) {
    return <div className={panelClass}>{details}</div>;
  }

  return (
    <div className={panelClass}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 text-left"
        aria-expanded={open}
      >
        {header}
      </button>
      {open ? details : null}
    </div>
  );
}

function FreeMarginRow({ freeMargin, loading, currency = "₹", compact = false }) {
  if (loading) {
    return (
      <div className={`flex items-center justify-between text-zinc-500 ${compact ? "mb-1.5 pb-1.5" : "mb-2 pb-2"} border-b border-zinc-100 dark:border-zinc-800`}>
        <span className="text-[12px] font-medium">Available free margin</span>
        <Loader2 className="size-3.5 animate-spin" />
      </div>
    );
  }
  if (freeMargin == null) return null;
  return (
    <div className={`flex items-center justify-between ${compact ? "mb-1.5 pb-1.5" : "mb-2 pb-2"} border-b border-zinc-100 dark:border-zinc-800`}>
      <span className="text-[12px] font-medium text-primary">Available free margin</span>
      <span className="text-[12px] font-bold tabular-nums text-primary">
        {currency}{fmt(freeMargin)}
      </span>
    </div>
  );
}

export function FreeMarginStrip({ freeMargin, loading, currency = "₹" }) {
  const settings = useAppSettings();
  const minRequired = parseMinFreeMarginToTrade(settings);
  const belowMin = !loading && minRequired > 0 && isBelowMinFreeMarginToTrade(freeMargin, settings);
  const stripClass =
    "rounded-xl bg-primary/[0.06] px-3 py-2 text-[13px] ring-1 ring-primary/12 dark:bg-primary/10";

  if (loading) {
    return (
      <div className={`${stripClass} flex items-center justify-between`}>
        <span className="font-medium text-primary">Available free margin</span>
        <Loader2 className="size-3.5 animate-spin text-primary" />
      </div>
    );
  }
  if (freeMargin == null) return null;
  return (
    <div className={`${stripClass} ${belowMin ? "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40" : ""}`}>
      <div className="flex items-center justify-between">
        <span className={`font-medium ${belowMin ? "text-red-800 dark:text-red-300" : "text-primary"}`}>
          Available free margin
        </span>
        <span className={`font-bold tabular-nums ${belowMin ? "text-red-700 dark:text-red-300" : "text-primary"}`}>
          {currency}{fmt(freeMargin)}
        </span>
      </div>
      {minRequired > 0 && (
        <p className={`mt-1 text-[11px] ${belowMin ? "text-red-600 dark:text-red-400" : "text-zinc-400"}`}>
          Min free margin to open trade: {currency}{fmt(minRequired)}
          {belowMin ? " — add funds or close positions to trade." : ""}
        </p>
      )}
    </div>
  );
}

export { fmt };

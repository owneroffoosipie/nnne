"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import {
  BADGE_BUY,
  BADGE_SELL,
  ORDER_TAB_ACTIVE,
  ORDER_TAB_INACTIVE,
  ORDER_TAB_WRAP,
  TRADE_HEADER,
} from "@/lib/tradeUi";

export function TradePageHeader({ title, subtitle, backHref, badge }) {
  const badgeKey = badge?.toLowerCase?.() ?? "";
  const badgeClass =
    badgeKey === "buy" ? BADGE_BUY : badgeKey === "sell" ? BADGE_SELL : null;

  return (
    <div className={TRADE_HEADER}>
      <div className="flex items-center gap-3">
        <Link
          href={backHref}
          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--dash-muted)] text-zinc-600 transition-colors hover:text-zinc-900 dark:bg-zinc-900 dark:text-zinc-300"
          aria-label="Back"
        >
          <ArrowLeft className="size-5" strokeWidth={2.25} />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-[16px] font-bold tracking-[-0.03em] text-[#0B1220] dark:text-zinc-50">
              {title}
            </h1>
            {badge ? (
              <span
                className={
                  badgeClass ??
                  "shrink-0 rounded-lg bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary"
                }
              >
                {badge}
              </span>
            ) : null}
          </div>
          {subtitle ? (
            <p className="mt-0.5 truncate text-[11px] font-medium text-zinc-400">{subtitle}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function TradeOrderTabs({ tabs, activeTab, onChange }) {
  return (
    <div className={ORDER_TAB_WRAP} role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab}
          type="button"
          role="tab"
          aria-selected={activeTab === tab}
          onClick={() => onChange(tab)}
          className={activeTab === tab ? ORDER_TAB_ACTIVE : ORDER_TAB_INACTIVE}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}

/** Large qty / lots field with − / + steppers. */
export function TradeQtyStepper({
  label,
  value,
  onChange,
  onDecrement,
  onIncrement,
  hint,
  required,
  inputMode = "decimal",
  disabled,
}) {
  return (
    <div>
      {label ? (
        <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.08em] text-zinc-400">
          {label}
          {required ? <span className="text-rose-500"> *</span> : null}
        </label>
      ) : null}
      <div className="flex items-stretch gap-2">
        <button
          type="button"
          onClick={onDecrement}
          disabled={disabled}
          className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white text-lg font-semibold text-zinc-600 ring-1 ring-zinc-200/80 transition active:scale-95 disabled:opacity-40 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-700"
          aria-label="Decrease"
        >
          −
        </button>
        <input
          type="text"
          inputMode={inputMode}
          autoComplete="off"
          value={value}
          onChange={(e) => onChange?.(e)}
          disabled={disabled}
          className="min-w-0 flex-1 rounded-xl border-0 bg-white px-3 text-center text-[18px] font-bold tabular-nums tracking-[-0.03em] text-[#0B1220] outline-none ring-1 ring-zinc-200/80 focus:ring-2 focus:ring-primary/30 disabled:opacity-50 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-zinc-700"
        />
        <button
          type="button"
          onClick={onIncrement}
          disabled={disabled}
          className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white text-lg font-semibold text-zinc-600 ring-1 ring-zinc-200/80 transition active:scale-95 disabled:opacity-40 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-700"
          aria-label="Increase"
        >
          +
        </button>
      </div>
      {hint ? <p className="mt-1 text-[11px] font-medium text-zinc-400">{hint}</p> : null}
    </div>
  );
}

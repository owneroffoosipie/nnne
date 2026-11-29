"use client";

import { ChevronDown, ChevronUp, X } from "lucide-react";
import InstrumentAvatar from "@/components/InstrumentAvatar";
import { fmt, fmtPct } from "@/lib/formatQuote";
import { DASH_DOWN_TEXT, DASH_UP_TEXT } from "@/lib/dashboardUi";
import { BTN_BUY, BTN_SELL } from "@/lib/tradeUi";

export function SheetDragHandle() {
  return (
    <div className="flex shrink-0 justify-center pt-2.5 pb-1">
      <span className="h-1 w-10 rounded-full bg-zinc-300/90 dark:bg-zinc-600" aria-hidden />
    </div>
  );
}

/**
 * Header: avatar · title · exchange + badge · optional watchlist star · close
 */
export function SheetHeader({
  symbol,
  logoUrl,
  title,
  subtitle,
  badge,
  badgeTone = "success",
  onClose,
  trailing,
}) {
  const badgeClass =
    badgeTone === "primary"
      ? "bg-primary/10 text-primary"
      : badgeTone === "amber"
        ? "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400"
        : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400";

  return (
    <div className="shrink-0 px-4 pb-1 pt-0">
      <div className="flex items-center gap-3">
        <InstrumentAvatar
          symbol={symbol || title}
          logoUrl={logoUrl}
          size="lg"
          rounded="rounded-[14px]"
          className="shrink-0 shadow-sm ring-1 ring-zinc-100 dark:ring-zinc-700"
        />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[17px] font-bold leading-tight tracking-[-0.02em] text-[#0A0A0A] dark:text-zinc-50">
            {title}
          </h2>
          {(subtitle || badge) && (
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {subtitle ? (
                <span className="text-[12px] font-medium text-[#8E95A1] dark:text-zinc-500">
                  {subtitle}
                  {badge ? " •" : ""}
                </span>
              ) : null}
              {badge ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${badgeClass}`}
                >
                  {badge}
                </span>
              ) : null}
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {trailing}
          <button
            type="button"
            onClick={onClose}
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 transition-transform active:scale-95 dark:bg-zinc-800 dark:text-zinc-300"
            aria-label="Close"
          >
            <X className="size-4" strokeWidth={2.25} />
          </button>
        </div>
      </div>
    </div>
  );
}

/** Large LTP with inline day change + chevron (matches mock). */
export function SheetPriceBlock({ ltp, change, changePct, currency = "₹" }) {
  const price =
    ltp != null && Number.isFinite(Number(ltp)) && Number(ltp) > 0
      ? `${currency}${fmt(ltp)}`
      : "—";
  const hasChange = change != null && !Number.isNaN(Number(change));
  const up = hasChange && Number(change) >= 0;
  const Chevron = up ? ChevronUp : ChevronDown;

  return (
    <div className="flex flex-wrap items-end gap-x-2.5 gap-y-1">
      <p className="text-[28px] font-bold leading-none tabular-nums tracking-[-0.03em] text-[#0B1220] dark:text-zinc-50">
        {price}
      </p>
      {hasChange ? (
        <span
          className={`mb-0.5 inline-flex items-center gap-0.5 text-[13px] font-semibold tabular-nums ${
            up ? DASH_UP_TEXT : DASH_DOWN_TEXT
          }`}
        >
          {up ? "+" : ""}
          {fmt(change)} ({fmtPct(changePct)})
          <Chevron className="size-3.5 shrink-0" strokeWidth={2.5} />
        </span>
      ) : null}
    </div>
  );
}

/**
 * O · H · L row. Returns null when no values — hide silently.
 * Accepts ohlc: { open, high, low, close }
 */
export function SheetOhlcRow({ ohlc }) {
  if (!ohlc || typeof ohlc !== "object") return null;
  const open = ohlc.open != null ? Number(ohlc.open) : null;
  const high = ohlc.high != null ? Number(ohlc.high) : null;
  const low = ohlc.low != null ? Number(ohlc.low) : null;
  const hasOpen = Number.isFinite(open) && open > 0;
  const hasHigh = Number.isFinite(high) && high > 0;
  const hasLow = Number.isFinite(low) && low > 0;
  if (!hasOpen && !hasHigh && !hasLow) return null;

  const cells = [
    hasOpen ? { label: "O", value: open } : null,
    hasHigh ? { label: "H", value: high } : null,
    hasLow ? { label: "L", value: low } : null,
  ].filter(Boolean);

  return (
    <div className="border-y border-zinc-100 py-3 dark:border-zinc-800">
      <div className="flex items-center">
        {cells.map((c, i) => (
          <div key={c.label} className="flex min-w-0 flex-1 items-baseline gap-1.5">
            {i > 0 ? (
              <span className="mr-2 h-3.5 w-px shrink-0 self-center bg-zinc-200 dark:bg-zinc-700" aria-hidden />
            ) : null}
            <span className="text-[12px] font-bold text-zinc-400 dark:text-zinc-500">{c.label}</span>
            <span className="truncate text-[13px] font-semibold tabular-nums text-[#0B1220] dark:text-zinc-100">
              {fmt(c.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Equal-width action chips in one row (Remove / Chart / Alert). */
export function SheetActionRow({ children }) {
  const items = Array.isArray(children) ? children.filter(Boolean) : [children].filter(Boolean);
  if (!items.length) return null;
  const cols =
    items.length >= 3 ? "grid-cols-3" : items.length === 2 ? "grid-cols-2" : "grid-cols-1";
  return <div className={`grid ${cols} gap-2`}>{items}</div>;
}

export function SheetActionButton({
  onClick,
  disabled,
  icon: Icon,
  label,
  tone = "neutral",
  className = "",
}) {
  const tones = {
    danger:
      "bg-rose-50 text-rose-600 ring-1 ring-rose-100/80 dark:bg-rose-950/35 dark:text-rose-400 dark:ring-rose-900/40",
    neutral:
      "bg-zinc-100 text-zinc-800 ring-1 ring-zinc-100/80 dark:bg-zinc-800 dark:text-zinc-100 dark:ring-zinc-700/60",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-[13px] font-semibold transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 ${
        tones[tone] || tones.neutral
      } ${className}`}
    >
      {Icon ? <Icon className="size-4 shrink-0" strokeWidth={2.1} /> : null}
      <span className="leading-none">{label}</span>
    </button>
  );
}

/** Circular header control (watchlist star, etc.). */
export function SheetHeaderIconButton({ onClick, disabled, children, className = "", "aria-label": ariaLabel }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={`flex size-9 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-600 transition-transform active:scale-95 disabled:opacity-40 dark:bg-zinc-800 dark:text-zinc-300 ${className}`}
    >
      {children}
    </button>
  );
}

/** Content hugs height — no flex-1 void between price and actions. */
export function SheetScaffold({ header, children, footer }) {
  return (
    <>
      {header}
      <div className="overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]">
        <div className="space-y-4 px-4 py-3">{children}</div>
      </div>
      {footer ? (
        <div className="shrink-0 bg-white px-4 pt-1 pb-[max(0.85rem,env(safe-area-inset-bottom,0px))] dark:bg-[#111318]">
          {footer}
        </div>
      ) : null}
    </>
  );
}

export function SheetBuySellRow({ onBuy, onSell, buyLabel = "Buy", sellLabel = "Sell", buyDisabled, sellDisabled }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <button type="button" onClick={onBuy} disabled={buyDisabled} className={BTN_BUY}>
        {buyLabel}
      </button>
      <button type="button" onClick={onSell} disabled={sellDisabled} className={BTN_SELL}>
        {sellLabel}
      </button>
    </div>
  );
}

export function SheetPrimaryButton({ onClick, disabled, icon: Icon, children, className = "" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3.5 text-[15px] font-bold text-primary-foreground transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
    >
      {Icon && <Icon className="size-4" />}
      {children}
    </button>
  );
}

export function SheetLinkButton({ onClick, disabled, icon: Icon, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-primary/30 bg-primary/[0.04] py-3 text-[13px] font-semibold text-primary transition-colors hover:bg-primary/10 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
    >
      {Icon && <Icon className="size-4" />}
      {children}
    </button>
  );
}

export function SheetFootnote({ children }) {
  return (
    <p className="text-center text-[11px] font-medium leading-relaxed text-zinc-400 dark:text-zinc-500">
      {children}
    </p>
  );
}

export function SheetTextLink({ onClick, icon: Icon, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary/[0.06] py-2.5 text-[12px] font-semibold text-primary transition-colors hover:bg-primary/10 active:scale-[0.99]"
    >
      {Icon && <Icon className="size-3.5" />}
      {children}
    </button>
  );
}

/** @deprecated Prefer SheetActionRow + SheetActionButton */
export function SheetQuickActions({ children }) {
  return <SheetActionRow>{children}</SheetActionRow>;
}

/** @deprecated Prefer SheetActionButton */
export function SheetQuickAction({ onClick, disabled, icon, label, active = false }) {
  return (
    <SheetActionButton
      onClick={onClick}
      disabled={disabled}
      icon={icon}
      label={label}
      tone={active ? "danger" : "neutral"}
      className={active ? "" : ""}
    />
  );
}

export function SheetOutlineButton({ onClick, disabled, icon, children }) {
  return <SheetActionButton onClick={onClick} disabled={disabled} icon={icon} label={children} />;
}

/** @deprecated Watchlist star lives in SheetHeader trailing now */
export function SheetWatchlistSlot({ children }) {
  return (
    <div className="flex size-9 items-center justify-center overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800 [&>button]:flex [&>button]:size-full [&>button]:items-center [&>button]:justify-center [&>button]:rounded-full [&>button]:border-0 [&>button]:bg-transparent [&>button]:p-0 [&>button]:shadow-none [&>button]:ring-0">
      {children}
    </div>
  );
}

export function SheetToolbar({ children }) {
  return <SheetActionRow>{children}</SheetActionRow>;
}

/** @deprecated Use SheetScaffold */
export function SheetBody({ children, className = "" }) {
  return <div className={`space-y-3 px-4 pb-6 ${className}`}>{children}</div>;
}

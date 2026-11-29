"use client";

import { memo, useMemo } from "react";
import { MoreVertical, PencilLine } from "lucide-react";
import InstrumentAvatar from "@/components/InstrumentAvatar";
import { useLtpToken } from "@/hooks/useLtp";
import BidAskStack from "@/components/BidAskStack";
import { resolveQuoteSpread } from "@/lib/spreadQuote";
import { useAppSettings, useIsLtpTradingMode } from "@/context/AppSettingsContext";
import { formatSpreadValue } from "@/lib/bidAskSpread";
import { DASH_DOWN_TEXT, DASH_FLASH_DOWN, DASH_FLASH_UP, DASH_UP_TEXT } from "@/lib/dashboardUi";

export const MARKET_BLUE = "var(--primary)";

function formatDayMove(pts, pct) {
  const parts = [];
  if (pts != null && Number.isFinite(pts)) {
    const abs = Math.abs(pts) >= 100 ? pts.toFixed(0) : pts.toFixed(2);
    parts.push(`${pts >= 0 ? "+" : ""}${abs}`);
  }
  if (pct != null && Number.isFinite(pct)) {
    parts.push(`${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`);
  }
  return parts.join(" ");
}

export const MarketQuoteRow = memo(function MarketQuoteRow({
  token,
  symbol,
  subtitle,
  logoUrl,
  currency = "₹",
  decimals = 2,
  spreadDeviation,
  spreadInstrument,
  onClick,
  trailing,
  priceSlot,
  className = "",
  /** `true` = always compact; `"lg"` = compact on desktop only */
  compact = false,
  showMenu = false,
  showAvatar = true,
}) {
  const appSettings = useAppSettings();
  const ltpMode = useIsLtpTradingMode();
  const { ltp, bid, ask, ohlc, changePct, change, direction } = useLtpToken(
    token ? String(token) : null
  );

  const spread = useMemo(() => {
    if (spreadInstrument) {
      return resolveQuoteSpread({
        ltp,
        instrument: spreadInstrument,
        option: {
          type: spreadInstrument.optionType ?? spreadInstrument.type,
          optionType: spreadInstrument.optionType ?? spreadInstrument.type,
          strikeId: spreadInstrument.strikeId,
        },
        appSettings,
      });
    }
    const n = Number(spreadDeviation);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }, [ltp, spreadInstrument, spreadDeviation, appSettings]);

  const compactLg = compact === "lg";
  const compactAll = compact === true;

  const dayMove = useMemo(() => {
    const prev = ohlc?.close != null ? Number(ohlc.close) : null;
    const cur = ltp != null ? Number(ltp) : null;
    let pts = null;
    let pct = null;
    if (prev != null && prev > 0 && cur != null) {
      pts = cur - prev;
      pct = (pts / prev) * 100;
    } else if (change != null && Number.isFinite(Number(change))) {
      pts = Number(change);
      if (prev != null && prev > 0) pct = (pts / prev) * 100;
      else if (changePct != null && Number.isFinite(Number(changePct))) pct = Number(changePct);
    } else if (changePct != null && Number.isFinite(Number(changePct))) {
      pct = Number(changePct);
    }
    return { pts, pct };
  }, [ohlc, ltp, change, changePct]);

  const isUp =
    dayMove.pts == null && dayMove.pct == null ? null : (dayMove.pts ?? dayMove.pct) >= 0;

  const ltpLabel =
    ltp != null && Number(ltp) > 0
      ? formatSpreadValue(Number(ltp), currency, decimals)
      : "—";

  // Price: flash green/red only on tick; day pts/% stay permanently green/red
  const priceFlash =
    direction === "up" ? DASH_FLASH_UP : direction === "down" ? DASH_FLASH_DOWN : "text-[#0B1220] dark:text-zinc-50";

  const priceContent =
    priceSlot ??
    (ltpMode || !token ? (
      <div className="min-w-[4.5rem] text-right tabular-nums">
        <p
          className={`font-bold leading-none tracking-[-0.02em] transition-colors duration-300 ${priceFlash} ${
            compactLg ? "text-[14px] lg:text-[13px]" : "text-[15px]"
          }`}
        >
          {ltpLabel}
        </p>
        {(dayMove.pts != null || dayMove.pct != null) && (
          <p
            className={`mt-1 text-[11px] font-semibold leading-none ${
              isUp ? DASH_UP_TEXT : DASH_DOWN_TEXT
            }`}
          >
            {formatDayMove(dayMove.pts, dayMove.pct)}
          </p>
        )}
      </div>
    ) : (
      <BidAskStack
        ltp={ltp}
        spreadDeviation={spread}
        bid={bid}
        ask={ask}
        currency={currency}
        decimals={decimals}
        compact={compactAll ? true : compactLg ? "lg" : true}
      />
    ));

  const rowClass = `group flex w-full items-center border-b border-zinc-100/70 bg-transparent px-4 py-3.5 text-left transition-colors last:border-b-0 dark:border-zinc-800/60 ${
    showAvatar ? "gap-3" : "gap-2"
  } ${
    compactLg ? "lg:gap-2.5 lg:px-3 lg:py-2.5" : ""
  } ${
    onClick
      ? "active:bg-zinc-50/80 dark:active:bg-zinc-900/40 hover:bg-zinc-50/50 dark:hover:bg-zinc-900/25"
      : ""
  } ${className}`;

  const body = (
    <>
      {showAvatar ? (
        <InstrumentAvatar
          symbol={symbol}
          logoUrl={logoUrl}
          size="sm"
          rounded="rounded-xl"
          className="shrink-0"
        />
      ) : null}

      <div className="min-w-0 flex-1 basis-0">
        <p
          className={`font-bold leading-snug tracking-[-0.02em] text-[#0B1220] dark:text-zinc-50 break-words [overflow-wrap:anywhere] line-clamp-1 ${
            compactLg ? "text-[14px] lg:text-[13px]" : "text-[14px]"
          }`}
          title={symbol}
        >
          {symbol}
        </p>
        {subtitle ? (
          <p className="mt-0.5 truncate text-[11px] font-medium text-zinc-400">{subtitle}</p>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {priceContent}
        {trailing}
        {showMenu ? (
          <span className="flex size-8 items-center justify-center text-zinc-300 dark:text-zinc-600">
            <MoreVertical className="size-4" />
          </span>
        ) : null}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={rowClass}>
        {body}
      </button>
    );
  }

  return <div className={rowClass}>{body}</div>;
});

export function MarketQuoteListShell({
  header = false,
  children,
  footer,
  className = "",
  variant = "default",
  compact = false,
  ...rest
}) {
  // "cards" kept as alias — instruments render as a free edge-to-edge list (no boxed container).
  return (
    <div
      className={`${
        variant === "cards" || variant === "list"
          ? "bg-transparent pt-0.5 pb-2"
          : "bg-transparent"
      } ${className}`}
      {...rest}
    >
      {children}
      {footer}
    </div>
  );
}

export function EditWatchlistButton({ onClick, label = "Edit Watchlist" }) {
  return (
    <div className="flex justify-center px-4 py-5">
      <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-5 py-2.5 text-[13px] font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-card dark:text-zinc-200"
      >
        <PencilLine className="size-4 text-zinc-500" />
        {label}
      </button>
    </div>
  );
}

/** Horizontal index / benchmark strip cards (Watchlist / Markets hero). */
export function IndexTickerCard({
  token,
  label,
  currency = "₹",
  decimals = 2,
  onClick,
  className = "",
}) {
  const { ltp, ohlc, change, changePct } = useLtpToken(token ? String(token) : null);
  const prev = ohlc?.close != null ? Number(ohlc.close) : null;
  const cur = ltp != null ? Number(ltp) : null;
  let pts = null;
  let pct = null;
  if (prev != null && prev > 0 && cur != null) {
    pts = cur - prev;
    pct = (pts / prev) * 100;
  } else if (change != null && Number.isFinite(Number(change))) {
    pts = Number(change);
    pct = changePct != null ? Number(changePct) : null;
  } else if (changePct != null) {
    pct = Number(changePct);
  }
  const isUp = (pts ?? pct ?? 0) >= 0;
  const price =
    cur != null && cur > 0 ? formatSpreadValue(cur, currency, decimals) : "—";

  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={`min-w-[156px] shrink-0 rounded-xl bg-white px-3.5 py-3 text-left shadow-[0_1px_3px_rgba(15,23,42,0.05)] ring-1 ring-zinc-100 dark:bg-zinc-900/60 dark:ring-zinc-800 ${className}`}
    >
      <p className="truncate text-[11px] font-bold tracking-[-0.01em] text-[#0B1220] dark:text-zinc-100">
        {label}
      </p>
      <p className="mt-1.5 text-[16px] font-bold tabular-nums tracking-[-0.02em] text-[#0B1220] dark:text-zinc-50">
        {price}
      </p>
      {(pts != null || pct != null) && (
        <p className={`mt-1 text-[12px] font-semibold tabular-nums ${isUp ? DASH_UP_TEXT : DASH_DOWN_TEXT}`}>
          {formatDayMove(pts, pct)}
        </p>
      )}
    </Comp>
  );
}

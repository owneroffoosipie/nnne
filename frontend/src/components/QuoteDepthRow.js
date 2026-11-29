"use client";

import { useShowBidAskUi, useShowLtpUi } from "@/context/AppSettingsContext";
import { fmt, fmtPct } from "@/lib/formatQuote";
import { formatSpreadValue } from "@/lib/bidAskSpread";
import { syntheticQuote } from "@/lib/spreadQuote";

/** Bid / LTP / ask — or LTP-only when admin trading mode is LTP. */
export default function QuoteDepthRow({
  ltp,
  spreadDeviation = 0,
  bid,
  ask,
  change,
  changePct,
  feedOnly = false,
  currency = "₹",
  variant = "light",
}) {
  const showBidAsk = useShowBidAskUi();
  const showLtp = useShowLtpUi();
  const feedBid = bid != null ? Number(bid) : null;
  const feedAsk = ask != null ? Number(ask) : null;
  const hasFeedBid = Number.isFinite(feedBid) && feedBid > 0;
  const hasFeedAsk = Number.isFinite(feedAsk) && feedAsk > 0;
  const l = Number(ltp);

  let quote;
  if (feedOnly) {
    quote = {
      ltp: Number.isFinite(l) && l > 0 ? l : null,
      bid: hasFeedBid ? feedBid : null,
      ask: hasFeedAsk ? feedAsk : null,
    };
  } else {
    quote = syntheticQuote(ltp, spreadDeviation);
  }

  const hasChange = change != null && !isNaN(Number(change));
  const isPositive = hasChange && Number(change) >= 0;

  if (!quote) return null;

  const fmtPrice = (n) => (n == null || Number(n) === 0 ? "—" : formatSpreadValue(n, currency));
  const cols = (showBidAsk ? 2 : 0) + (showLtp ? 1 : 0);
  const gridClass = cols <= 1 ? "grid-cols-1" : cols === 2 ? "grid-cols-2" : "grid-cols-3";

  const changeBadge = hasChange ? (
    <div className="mt-3 flex justify-center">
      <span
        className={`inline-flex rounded-full px-3 py-1 text-[12px] font-semibold tabular-nums ${
          isPositive
            ? variant === "light"
              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              : "bg-emerald-500/20 text-emerald-300"
            : variant === "light"
              ? "bg-red-500/10 text-red-600 dark:text-red-400"
              : "bg-red-500/20 text-red-300"
        }`}
      >
        {isPositive ? "+" : ""}
        {fmt(change)} ({fmtPct(changePct)})
      </span>
    </div>
  ) : null;

  if (!showBidAsk && showLtp) {
    // LTP-only mode
    if (variant === "hero") {
      return (
        <div>
          <div className="text-center">
            <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-white/40">LTP</p>
            <p
              className={`mt-1 text-[28px] font-bold leading-none tabular-nums tracking-[-0.04em] ${
                isPositive ? "text-emerald-400" : hasChange ? "text-red-400" : "text-white"
              }`}
            >
              {fmtPrice(quote.ltp)}
            </p>
          </div>
          {changeBadge}
        </div>
      );
    }
    if (variant === "light") {
      return (
        <div className="py-0.5 text-left">
          <p className="text-[28px] font-bold leading-none tabular-nums tracking-[-0.03em] text-[#0B1220] dark:text-zinc-50">
            {fmtPrice(quote.ltp)}
          </p>
          {hasChange ? (
            <p className={`mt-1.5 text-[13px] font-semibold tabular-nums ${isPositive ? "text-emerald-600" : "text-red-500"}`}>
              {isPositive ? "+" : ""}
              {fmt(change)} ({fmtPct(changePct)})
            </p>
          ) : null}
        </div>
      );
    }
    return (
      <div className="py-1 text-center">
        <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-zinc-400">LTP</p>
        <p
          className={`mt-1.5 text-[20px] font-bold leading-none tabular-nums tracking-[-0.02em] ${
            isPositive ? "text-emerald-400" : hasChange ? "text-red-400" : "text-white"
          }`}
        >
          {fmtPrice(quote.ltp)}
        </p>
        {changeBadge}
      </div>
    );
  }

  if (variant === "hero") {
    return (
      <div>
        <div className={`grid items-end gap-1 ${gridClass}`}>
          {showBidAsk && (
            <div className="text-center">
              <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-red-400/75">Bid</p>
              <p className="mt-1 text-[21px] font-bold leading-none tabular-nums tracking-[-0.03em] text-red-400">
                {fmtPrice(quote.bid)}
              </p>
            </div>
          )}
          {showLtp && (
            <div className={`${showBidAsk ? "border-x border-white/10 px-1" : ""} text-center`}>
              <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-white/40">LTP</p>
              <p
                className={`mt-1 text-[28px] font-bold leading-none tabular-nums tracking-[-0.04em] ${
                  isPositive ? "text-emerald-400" : hasChange ? "text-red-400" : "text-white"
                }`}
              >
                {fmtPrice(quote.ltp)}
              </p>
            </div>
          )}
          {showBidAsk && (
            <div className="text-center">
              <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-emerald-400/75">Ask</p>
              <p className="mt-1 text-[21px] font-bold leading-none tabular-nums tracking-[-0.03em] text-emerald-400">
                {fmtPrice(quote.ask)}
              </p>
            </div>
          )}
        </div>
        {changeBadge}
      </div>
    );
  }

  if (variant === "light") {
    return (
      <div className="rounded-2xl bg-zinc-50 p-3.5 ring-1 ring-zinc-100 dark:bg-zinc-900/50 dark:ring-zinc-800">
        <div className={`grid gap-2.5 ${gridClass}`}>
          {showBidAsk && (
            <div className="rounded-xl bg-red-500/[0.08] px-2.5 py-2.5 text-center dark:bg-red-500/10">
              <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-red-500/80">Bid</p>
              <p className="mt-1 text-[17px] font-bold tabular-nums tracking-[-0.02em] text-red-600 dark:text-red-400">{fmtPrice(quote.bid)}</p>
            </div>
          )}
          {showLtp && (
            <div className="rounded-xl bg-white px-2.5 py-2.5 text-center shadow-sm ring-1 ring-zinc-100 dark:bg-zinc-800/80 dark:ring-zinc-700">
              <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-zinc-400">LTP</p>
              <p
                className={`mt-1 text-[17px] font-bold tabular-nums tracking-[-0.02em] ${
                  isPositive ? "text-emerald-600 dark:text-emerald-400" : hasChange ? "text-red-500 dark:text-red-400" : "text-[#0A0A0A] dark:text-zinc-50"
                }`}
              >
                {fmtPrice(quote.ltp)}
              </p>
            </div>
          )}
          {showBidAsk && (
            <div className="rounded-xl bg-emerald-500/[0.08] px-2.5 py-2.5 text-center dark:bg-emerald-500/10">
              <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-emerald-600/80">Ask</p>
              <p className="mt-1 text-[17px] font-bold tabular-nums tracking-[-0.02em] text-emerald-600 dark:text-emerald-400">{fmtPrice(quote.ask)}</p>
            </div>
          )}
        </div>
        {changeBadge}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-[20px] bg-gradient-to-br from-[#0f172a] via-[#111827] to-[#0f172a] p-4 shadow-[0_8px_32px_rgba(15,23,42,0.35)] ring-1 ring-white/10">
      <div className={`grid gap-2 ${gridClass}`}>
        {showBidAsk && (
          <div className="rounded-xl bg-white/[0.06] px-3 py-3 text-center backdrop-blur-sm">
            <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-red-400/90">Bid</p>
            <p className="mt-1.5 text-[20px] font-bold leading-none tabular-nums tracking-[-0.02em] text-red-400">
              {fmtPrice(quote.bid)}
            </p>
          </div>
        )}
        {showLtp && (
          <div className="rounded-xl bg-white/[0.06] px-3 py-3 text-center backdrop-blur-sm">
            <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-zinc-400">LTP</p>
            <p
              className={`mt-1.5 text-[20px] font-bold leading-none tabular-nums tracking-[-0.02em] ${
                isPositive ? "text-emerald-400" : hasChange ? "text-red-400" : "text-white"
              }`}
            >
              {fmtPrice(quote.ltp)}
            </p>
          </div>
        )}
        {showBidAsk && (
          <div className="rounded-xl bg-white/[0.06] px-3 py-3 text-center backdrop-blur-sm">
            <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-emerald-400/90">Ask</p>
            <p className="mt-1.5 text-[20px] font-bold leading-none tabular-nums tracking-[-0.02em] text-emerald-400">
              {fmtPrice(quote.ask)}
            </p>
          </div>
        )}
      </div>
      {changeBadge}
    </div>
  );
}

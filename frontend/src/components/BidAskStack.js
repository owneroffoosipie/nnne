"use client";

import { useShowBidAskUi } from "@/context/AppSettingsContext";
import { syntheticQuote } from "@/lib/spreadQuote";
import { formatSpreadValue } from "@/lib/bidAskSpread";

/** List-row bid/ask — or LTP-only when admin trading mode is LTP. */
export default function BidAskStack({
  ltp,
  spreadDeviation = 0,
  bid,
  ask,
  currency = "",
  decimals = 2,
  className = "",
  feedOnly = false,
  /** `true` = always compact; `"lg"` = compact on desktop only */
  compact = false,
}) {
  const showBidAsk = useShowBidAskUi();
  const feedBid = bid != null ? Number(bid) : null;
  const feedAsk = ask != null ? Number(ask) : null;
  const hasFeedBid = Number.isFinite(feedBid) && feedBid > 0;
  const hasFeedAsk = Number.isFinite(feedAsk) && feedAsk > 0;
  const l = Number(ltp);

  let quote;
  if (feedOnly && (hasFeedBid || hasFeedAsk)) {
    quote = {
      ltp: Number.isFinite(l) && l > 0 ? l : null,
      bid: hasFeedBid ? feedBid : null,
      ask: hasFeedAsk ? feedAsk : null,
    };
  } else {
    quote = syntheticQuote(ltp, spreadDeviation);
    if (quote && Number.isFinite(l) && l > 0) quote.ltp = l;
  }

  if (!quote) {
    return <p className={`text-sm font-semibold tabular-nums text-zinc-400 ${className}`}>—</p>;
  }

  const fmt = (n) => (n == null || Number(n) === 0 ? "—" : formatSpreadValue(n, currency, decimals));

  const compactLg = compact === "lg";
  const compactAll = compact === true;

  const chipClass = compactAll
    ? "inline-flex items-center gap-1 rounded-md px-1.5 py-px"
    : compactLg
      ? "inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 lg:gap-1 lg:rounded-md lg:px-1.5 lg:py-px"
      : "inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5";

  const labelClass = compactAll
    ? "text-[8px] font-semibold uppercase tracking-[0.05em]"
    : compactLg
      ? "text-[9px] font-semibold uppercase tracking-[0.06em] lg:text-[8px] lg:tracking-[0.05em]"
      : "text-[9px] font-semibold uppercase tracking-[0.06em]";

  const priceClass = compactAll
    ? "text-[11px] font-semibold leading-none"
    : compactLg
      ? "text-[13px] font-semibold leading-none lg:text-[11px]"
      : "text-[13px] font-semibold leading-none";

  const gapClass = compactAll ? "gap-0.5" : compactLg ? "gap-1 lg:gap-0.5" : "gap-1";

  if (!showBidAsk) {
    const ltpVal = quote.ltp ?? (Number.isFinite(l) && l > 0 ? l : null);
    return (
      <div className={`flex flex-col items-end text-right tabular-nums ${gapClass} ${className}`}>
        <div className="inline-flex items-center gap-1">
          <span className={`${labelClass} text-zinc-500`}>LTP</span>
          <span className={`${priceClass} text-zinc-800 dark:text-zinc-100`}>{fmt(ltpVal)}</span>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex flex-col items-end text-right tabular-nums ${gapClass} ${className}`}>
      <div className={`${chipClass} bg-red-500/[0.07] dark:bg-red-500/10`}>
        <span className={`${labelClass} text-red-400/90`}>Bid</span>
        <span className={`${priceClass} text-red-600 dark:text-red-400`}>{fmt(quote.bid)}</span>
      </div>
      <div className={`${chipClass} bg-emerald-500/[0.07] dark:bg-emerald-500/10`}>
        <span className={`${labelClass} text-emerald-500/90`}>Ask</span>
        <span className={`${priceClass} text-emerald-600 dark:text-emerald-400`}>{fmt(quote.ask)}</span>
      </div>
    </div>
  );
}

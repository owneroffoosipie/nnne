"use client";

import { useShowBidAskUi, useShowLtpUi } from "@/context/AppSettingsContext";
import { syntheticQuote } from "@/lib/spreadQuote";
import { formatSpreadValue } from "@/lib/bidAskSpread";

/**
 * Shows LTP-based bid/ask using admin spread deviation (or live feed bid/ask).
 * In LTP trading mode, shows LTP only.
 */
export default function BidAskSpreadLine({
  ltp,
  spreadDeviation = 0,
  bid,
  ask,
  currency = "₹",
  decimals = 2,
  compact = true,
  className = "",
  feedOnly = false,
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
      spread: hasFeedBid && hasFeedAsk ? feedAsk - feedBid : 0,
    };
  } else {
    quote = syntheticQuote(ltp, spreadDeviation);
  }
  if (!quote) return null;

  const fmt = (n) => (n == null || Number(n) === 0 ? "—" : formatSpreadValue(n, currency, decimals));

  if (!showBidAsk && showLtp) {
    return (
      <p className={`text-[10px] tabular-nums text-zinc-500 sm:text-[11px] ${className}`}>
        <span className="font-medium text-zinc-700 dark:text-zinc-300">{fmt(quote.ltp)}</span>
      </p>
    );
  }

  if (compact) {
    return (
      <p className={`text-[10px] tabular-nums text-zinc-500 sm:text-[11px] ${className}`}>
        {showBidAsk && <span className="text-red-600 dark:text-red-400">{fmt(quote.bid)}</span>}
        {showLtp && (
          <>
            {showBidAsk && <span className="mx-1 text-zinc-300">·</span>}
            <span className="font-medium text-zinc-700 dark:text-zinc-300">{fmt(quote.ltp)}</span>
          </>
        )}
        {showBidAsk && (
          <>
            <span className="mx-1 text-zinc-300">·</span>
            <span className="text-emerald-600 dark:text-emerald-400">{fmt(quote.ask)}</span>
          </>
        )}
      </p>
    );
  }

  const cols = (showBidAsk ? 2 : 0) + (showLtp ? 1 : 0);
  const gridClass = cols <= 1 ? "grid-cols-1" : cols === 2 ? "grid-cols-2" : "grid-cols-3";

  return (
    <div className={`grid gap-2 rounded-lg border border-zinc-100 bg-zinc-50/80 px-2 py-1.5 dark:border-border dark:bg-zinc-800/40 ${gridClass} ${className}`}>
      {showBidAsk && (
        <div className="text-center">
          <p className="text-[9px] font-semibold uppercase text-zinc-400">Bid</p>
          <p className="text-xs font-bold tabular-nums text-red-600">{fmt(quote.bid)}</p>
        </div>
      )}
      {showLtp && (
        <div className={`text-center ${showBidAsk ? "border-x border-zinc-200 px-1 dark:border-zinc-700" : ""}`}>
          <p className="text-[9px] font-semibold uppercase text-zinc-400">LTP</p>
          <p className="text-xs font-bold tabular-nums text-zinc-800 dark:text-zinc-200">{fmt(quote.ltp)}</p>
        </div>
      )}
      {showBidAsk && (
        <div className="text-center">
          <p className="text-[9px] font-semibold uppercase text-zinc-400">Ask</p>
          <p className="text-xs font-bold tabular-nums text-emerald-600">{fmt(quote.ask)}</p>
        </div>
      )}
    </div>
  );
}

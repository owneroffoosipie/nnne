"use client";

import {
  minFreeMarginTradeMessage,
  minTradeMarginMessage,
  parseMinFreeMarginToTrade,
} from "@/lib/minFreeMarginTrade";

/** Shown when free margin or trade margin is below admin floor for opening a new trade. */
export default function MinFreeMarginNotice({
  freeMargin,
  marginRequired,
  loading = false,
  settings,
  opensNewExposure = true,
  className = "",
}) {
  if (!opensNewExposure || loading) return null;
  if (parseMinFreeMarginToTrade(settings) <= 0) return null;

  const freeMsg = minFreeMarginTradeMessage(freeMargin, settings);
  const tradeMsg = !freeMsg ? minTradeMarginMessage(marginRequired, settings) : null;
  const message = freeMsg || tradeMsg;
  if (!message) return null;

  return (
    <div
      className={`rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300 ${className}`}
    >
      {message}
    </div>
  );
}

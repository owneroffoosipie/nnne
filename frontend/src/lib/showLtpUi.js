import { isLtpTradingMode, parseTradingPriceMode } from "@/lib/tradingPriceMode";

/** Whether user-facing LTP labels/values should be shown (admin setting). */
export function parseShowLtpUi(value) {
  if (value === undefined || value === null || value === "") return true;
  return value !== "0" && value !== "false";
}

/**
 * In bid/ask mode: show middle LTP column when show_ltp_ui is on.
 * In ltp mode: always show LTP (it's the only quote).
 */
export function shouldShowLtpColumn({ tradingPriceMode, showLtpUi }) {
  if (isLtpTradingMode(tradingPriceMode)) return true;
  return parseShowLtpUi(showLtpUi);
}

/**
 * Show Bid/Ask columns only in bid_ask mode.
 */
export function shouldShowBidAskColumns(tradingPriceMode) {
  return parseTradingPriceMode(tradingPriceMode) === "bid_ask";
}

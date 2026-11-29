/** Admin trading price display mode: bid_ask (current) | ltp (LTP only). */

export function parseTradingPriceMode(value) {
  const v = String(value || "").trim().toLowerCase();
  return v === "ltp" ? "ltp" : "bid_ask";
}

export function isLtpTradingMode(value) {
  return parseTradingPriceMode(value) === "ltp";
}

export function isBidAskTradingMode(value) {
  return parseTradingPriceMode(value) === "bid_ask";
}

/** Exit/mark label for open positions. */
export function markPriceLabel(exitSide, tradingPriceMode) {
  if (isLtpTradingMode(tradingPriceMode)) return "LTP";
  return exitSide === "SELL" || exitSide === "sell" ? "Bid" : "Ask";
}

/** Executable quote label for a trade side (BUY→Ask, SELL→Bid) or LTP. */
export function executablePriceLabel(side, tradingPriceMode) {
  if (isLtpTradingMode(tradingPriceMode)) return "LTP";
  const s = String(side || "").toUpperCase();
  return s === "SELL" ? "Bid" : "Ask";
}

export function executablePriceLabelLower(side, tradingPriceMode) {
  return executablePriceLabel(side, tradingPriceMode).toLowerCase();
}

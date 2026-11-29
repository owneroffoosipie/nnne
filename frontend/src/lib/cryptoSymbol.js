/** Strip USDT/USD suffix for display (BNBUSDT → BNB). */
export function cryptoBaseSymbol(symbol) {
  const s = String(symbol || "").trim().toUpperCase();
  if (!s) return "";
  if (s.endsWith("USDT")) return s.slice(0, -4);
  if (s.endsWith("USD")) return s.slice(0, -3);
  return s;
}

/** Normalize to full Binance pair for LTP/tick engine (BNB → BNBUSDT). */
export function cryptoPairSymbol(symbol) {
  const s = String(symbol || "").trim().toUpperCase();
  if (!s) return "";
  if (s.endsWith("USDT") || s.endsWith("USD")) return s;
  return `${s}USDT`;
}

/** Resolve TradingView symbol from coin row or raw symbol. */
export function cryptoTradingViewSymbol(coinOrSymbol, tradingviewSymbol) {
  if (tradingviewSymbol) return tradingviewSymbol;
  const fromObj = typeof coinOrSymbol === "object" && coinOrSymbol
    ? (coinOrSymbol.tradingviewSymbol || coinOrSymbol.tradingview_symbol)
    : null;
  if (fromObj) return fromObj;
  const sym = typeof coinOrSymbol === "object" && coinOrSymbol
    ? coinOrSymbol.symbol
    : coinOrSymbol;
  const pair = cryptoPairSymbol(sym);
  return pair ? `BINANCE:${pair}` : "";
}

import { isLtpTradingModeCached } from './tradingPriceMode.js';

/** Synthetic bid/ask from LTP and admin-defined spread deviation. */
export function syntheticQuote(ltp, spreadDeviation) {
  const l = Number(ltp);
  const d = Number(spreadDeviation);
  if (!Number.isFinite(l) || l <= 0) return null;
  if (!Number.isFinite(d) || d <= 0) {
    return { ltp: l, bid: l, ask: l, spread: 0 };
  }
  return {
    ltp: l,
    bid: Math.max(0, l - d),
    ask: l + d,
    spread: d,
  };
}

export { resolveOptionSpreadDeviation, parseOptionSpreadPercent, parseOptionSpreadCapRs } from './optionSpread.js';

/**
 * Buy → ask (LTP+spread), sell → bid (LTP−spread).
 * When admin trading_price_mode is ltp, always returns raw LTP.
 */
export function marketPriceWithSpread(ltp, spreadDeviation, side) {
  const raw = Number(ltp);
  if (!Number.isFinite(raw) || raw <= 0) return null;
  if (isLtpTradingModeCached()) return raw;
  const q = syntheticQuote(ltp, spreadDeviation);
  if (!q) return null;
  const s = String(side || '').toUpperCase();
  if (s === 'BUY') return q.ask;
  if (s === 'SELL') return q.bid;
  return q.ltp;
}

export function parseSpreadDeviation(raw) {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/** Order side to close an open position: long → SELL (bid), short → BUY (ask). */
export function closeOrderSide(positionSide) {
  return String(positionSide || 'BUY').toUpperCase() === 'SELL' ? 'BUY' : 'SELL';
}

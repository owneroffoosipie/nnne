/** Extract best bid/ask from Kite full-mode depth (first non-zero level). */
export function parseBidAsk(tick) {
  const buys = tick?.depth?.buy;
  const sells = tick?.depth?.sell;
  let bid = null;
  let ask = null;
  let bidQty = null;
  let askQty = null;

  if (Array.isArray(buys)) {
    for (const level of buys) {
      const p = level?.price != null ? Number(level.price) : null;
      if (Number.isFinite(p) && p > 0) {
        bid = p;
        bidQty = level?.quantity ?? null;
        break;
      }
    }
  }
  if (Array.isArray(sells)) {
    for (const level of sells) {
      const p = level?.price != null ? Number(level.price) : null;
      if (Number.isFinite(p) && p > 0) {
        ask = p;
        askQty = level?.quantity ?? null;
        break;
      }
    }
  }

  return { bid, ask, bidQty, askQty };
}

import { isLtpTradingModeCached } from './tradingPriceMode.js';

/** Buy at ask, sell at bid; fall back to last traded price. LTP mode → last_price only. */
export function executablePrice(quote, side) {
  if (!quote) return null;
  if (isLtpTradingModeCached()) {
    const ltp = quote.last_price ?? quote.ltp ?? null;
    const n = ltp != null ? Number(ltp) : null;
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  const s = String(side || '').toUpperCase();
  if (s === 'BUY') return quote.ask ?? quote.last_price ?? null;
  if (s === 'SELL') return quote.bid ?? quote.last_price ?? null;
  return quote.last_price ?? quote.ask ?? quote.bid ?? null;
}

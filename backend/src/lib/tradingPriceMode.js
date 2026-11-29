/**
 * Admin trading price mode: bid_ask (default) | ltp (LTP only for marks / GTT / limits).
 * Cached briefly so GTT tick paths stay cheap.
 */
import { query } from '../db/index.js';

const CACHE_MS = 5000;

let cache = { at: 0, mode: 'bid_ask' };
let refreshPromise = null;

export function parseTradingPriceMode(value) {
  const v = String(value || '').trim().toLowerCase();
  return v === 'ltp' ? 'ltp' : 'bid_ask';
}

export function isLtpTradingMode(value) {
  return parseTradingPriceMode(value) === 'ltp';
}

/** Sync read of last-known mode (refreshes in background when stale). */
export function getTradingPriceModeCached() {
  const now = Date.now();
  if (now - cache.at >= CACHE_MS) {
    void refreshTradingPriceMode();
  }
  return cache.mode;
}

export function isLtpTradingModeCached() {
  return getTradingPriceModeCached() === 'ltp';
}

export async function refreshTradingPriceMode() {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const rows = await query(
        "SELECT `value` FROM app_settings WHERE `key` = 'trading_price_mode' LIMIT 1"
      );
      cache = {
        at: Date.now(),
        mode: parseTradingPriceMode(rows?.[0]?.value),
      };
    } catch {
      cache = { ...cache, at: Date.now() };
    } finally {
      refreshPromise = null;
    }
    return cache.mode;
  })();
  return refreshPromise;
}

export function invalidateTradingPriceModeCache() {
  cache = { at: 0, mode: cache.mode };
}

/** Sync override (tests / immediate admin apply). */
export function setTradingPriceModeCache(mode) {
  cache = { at: Date.now(), mode: parseTradingPriceMode(mode) };
  return cache.mode;
}

/** BUY → Ask, SELL → Bid; LTP mode → LTP. */
export function executablePriceLabel(side) {
  if (isLtpTradingModeCached()) return 'LTP';
  return String(side || '').toUpperCase() === 'SELL' ? 'Bid' : 'Ask';
}

export function executablePriceLabelLower(side) {
  return executablePriceLabel(side).toLowerCase();
}

export function priceUnavailableError(side) {
  const label = executablePriceLabel(side);
  return `${label} price not available. Please try again when market is open.`;
}

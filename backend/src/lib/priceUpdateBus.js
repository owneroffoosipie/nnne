/**
 * Shared bus: tick engines notify when a price updates.
 * Monitors subscribe and mark only related GTTs / users as dirty.
 */
const listeners = new Set();

/** Normalize instrument tokens so NSE numbers, crypto:, forex: keys match across engines. */
export function normalizePriceToken(token) {
  if (token == null || token === '') return '';
  const s = String(token).trim();
  if (!s) return '';
  const lower = s.toLowerCase();
  if (lower.startsWith('crypto:')) {
    return `crypto:${s.slice(s.indexOf(':') + 1).toUpperCase()}`;
  }
  if (/^(forex|comex|indices|stocks|us_stocks):/i.test(s)) {
    const i = s.indexOf(':');
    return `${s.slice(0, i).toLowerCase()}:${s.slice(i + 1).toUpperCase()}`;
  }
  const n = Number(s);
  if (Number.isFinite(n) && /^\d+(\.0+)?$/.test(s)) return String(Math.trunc(n));
  if (Number.isFinite(n) && String(n) === s) return String(n);
  return s;
}

/**
 * @param {(token: string) => void} fn
 * @returns {() => void} unsubscribe
 */
export function onPriceUpdate(fn) {
  if (typeof fn !== 'function') return () => {};
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Call from tick engines after updating in-memory LTP. */
export function notifyPriceUpdate(token) {
  const key = normalizePriceToken(token);
  if (!key || listeners.size === 0) return;
  for (const fn of listeners) {
    try {
      fn(key);
    } catch (err) {
      console.error('[priceUpdateBus] listener error:', err?.message || err);
    }
  }
}

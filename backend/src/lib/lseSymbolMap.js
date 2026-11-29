/** London Strategic Edge WebSocket symbol fallbacks (app ticker → LSE WS symbol). */
export const LSE_WS_FALLBACK = {
  EURUSD: 'EUR/USD',
  GBPUSD: 'GBP/USD',
  USDJPY: 'USD/JPY',
  AUDUSD: 'AUD/USD',
  USDCAD: 'USD/CAD',
  USDCHF: 'USD/CHF',
  NZDUSD: 'NZD/USD',
  EURGBP: 'EUR/GBP',
  EURJPY: 'EUR/JPY',
  GBPJPY: 'GBP/JPY',
  XAUUSD: 'XAU/USD',
  XAGUSD: 'XAG/USD',
  COPPER: 'XCU/USD',
  WTI: 'WTICO/USD',
  BRENT: 'BCO/USD',
  NATGAS: 'NATGAS/USD',
  PLATINUM: 'XPT/USD',
  US30: 'US30/USD',
  NAS100: 'NAS100/USD',
  SP500: 'SPX500/USD',
  US2000: 'US2000/USD',
  JPN225: 'JP225/USD',
};

export function compactTicker(symbol) {
  return String(symbol || '').trim().replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

function catalogSymbol(item) {
  if (!item) return '';
  return typeof item === 'string' ? item : String(item.symbol || '');
}

export function resolveWsSymbol(userTicker, catalog = []) {
  const user = compactTicker(userTicker);
  if (!user) return null;

  const entries = (catalog || []).map((item) => ({
    raw: catalogSymbol(item),
    compact: compactTicker(catalogSymbol(item)),
  })).filter((e) => e.raw);

  const fallback = LSE_WS_FALLBACK[user];
  if (fallback) {
    const variants = [fallback, `${user}/USD`];
    for (const v of variants) {
      const hit = entries.find((e) => e.raw.toUpperCase() === String(v).toUpperCase());
      if (hit) return hit.raw;
    }
    return fallback;
  }

  const exact = entries.find((e) => e.compact === user);
  if (exact) return exact.raw;

  const usdVariant = entries.find((e) => e.raw.toUpperCase() === `${user}/USD`);
  if (usdVariant) return usdVariant.raw;

  const norm = entries.find((e) => e.compact === `${user}USD` || e.raw.toUpperCase() === `${user}/USD`);
  if (norm) return norm.raw;

  return userTicker;
}

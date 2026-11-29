/**
 * London Strategic Edge hard limits:
 * - Max 2 WebSockets per IP, 1 per API key → 2 live feeds
 * - 16 symbols per feed → 32 instruments total
 * Keep top instruments per segment by sort_order; extras stay in DB but are not streamed.
 */

export const LSE_MAX_TOTAL_INSTRUMENTS = 32;

/** Max active LSE symbols per market (sum = 32). */
export const LSE_SEGMENT_LIMITS = {
  forex: 8,
  comex: 7,
  indices: 5,
  stocks: 12,
};

export const LSE_INSTRUMENT_TABLES = [
  { market: 'forex', table: 'forex_instruments' },
  { market: 'comex', table: 'comex_instruments' },
  { market: 'indices', table: 'indices_instruments' },
  { market: 'stocks', table: 'us_stocks_instruments' },
];
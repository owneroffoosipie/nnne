/**
 * Chart history depth — one Kite historical call per trading session (see chart route).
 *
 * Limits:
 * - Kite returns at most ~2000 candles per request; one NSE/MCX session at 1m stays under that.
 * - chartHistoryQueue: 2 requests/sec — client loads one session per request; UI paints after day 1, then backfills.
 *
 * Keep frontend/src/lib/chartConfig.js in sync.
 */
/** 1m/5m → today only; 15m+ → last N trading days (see frontend chartConfig). */
const CHART_DAYS_BY_INTERVAL = {
  1: 1,
  5: 1,
  15: 4,
  60: 12,
};

const DEFAULT_CHART_DAYS = 5;

export function chartDaysForInterval(intervalKey) {
  const key = String(intervalKey || '15');
  return CHART_DAYS_BY_INTERVAL[key] ?? DEFAULT_CHART_DAYS;
}

/** Upper bound across intervals (metadata / fallback walk). */
export const MAX_CHART_DAYS = Math.max(DEFAULT_CHART_DAYS, ...Object.values(CHART_DAYS_BY_INTERVAL));
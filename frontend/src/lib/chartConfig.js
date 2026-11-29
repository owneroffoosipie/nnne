/**
 * Keep in sync with backend/src/lib/chartConfig.js
 *
 * Short intervals (1m/5m): today’s session only — dense candles, fast load.
 * Longer intervals (15m+): multi-day history for context.
 */
const CHART_DAYS_BY_INTERVAL = {
  1: 1,
  5: 1,
  15: 4,
  60: 12,
};

const DEFAULT_CHART_DAYS = 5;

export function chartDaysForInterval(intervalKey) {
  const key = String(intervalKey || "15");
  return CHART_DAYS_BY_INTERVAL[key] ?? DEFAULT_CHART_DAYS;
}

export const MAX_CHART_DAYS = Math.max(DEFAULT_CHART_DAYS, ...Object.values(CHART_DAYS_BY_INTERVAL));
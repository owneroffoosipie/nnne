/**
 * CE/PE option spread from LTP: deviation = min(LTP × percent/100, capRs).
 * NFO index options (NSE/BSE) and MCX options use separate global defaults.
 */
import { query } from '../db/index.js';

const DEFAULT_PERCENT = 1;
const DEFAULT_CAP_RS = 1;

let cached = {
  nfo: { percent: DEFAULT_PERCENT, capRs: DEFAULT_CAP_RS },
  mcx: { percent: DEFAULT_PERCENT, capRs: DEFAULT_CAP_RS },
  loadedAt: 0,
};

export function parseOptionSpreadPercent(raw) {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_PERCENT;
}

export function parseOptionSpreadCapRs(raw) {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_CAP_RS;
}

/** Half-width spread amount in ₹ from LTP. */
export function resolveOptionSpreadDeviation(ltp, { percent, capRs } = {}) {
  const l = Number(ltp);
  if (!Number.isFinite(l) || l <= 0) return 0;
  const pct = parseOptionSpreadPercent(percent ?? cached.nfo.percent);
  const cap = parseOptionSpreadCapRs(capRs ?? cached.nfo.capRs);
  if (pct <= 0) return 0;
  const fromPct = l * (pct / 100);
  return cap > 0 ? Math.min(fromPct, cap) : fromPct;
}

/** Global CE/PE spread defaults for NFO index (false) or MCX (true). */
export function getOptionSpreadDefaults(isMcx = false) {
  return isMcx ? { ...cached.mcx } : { ...cached.nfo };
}

/** @deprecated Use getOptionSpreadDefaults(isMcx) */
export function getOptionSpreadDefaultsLegacy() {
  return getOptionSpreadDefaults(false);
}

export async function refreshOptionSpreadDefaults() {
  try {
    const rows = await query(
      `SELECT \`key\`, \`value\` FROM app_settings
       WHERE \`key\` IN (
         'option_spread_percent', 'option_spread_cap_rs',
         'mcx_option_spread_percent', 'mcx_option_spread_cap_rs'
       )`
    );
    const map = {};
    for (const row of rows || []) map[row.key] = row.value;
    const nfoPercent = parseOptionSpreadPercent(map.option_spread_percent);
    const nfoCap = parseOptionSpreadCapRs(map.option_spread_cap_rs);
    cached = {
      nfo: { percent: nfoPercent, capRs: nfoCap },
      mcx: {
        percent: parseOptionSpreadPercent(map.mcx_option_spread_percent ?? map.option_spread_percent),
        capRs: parseOptionSpreadCapRs(map.mcx_option_spread_cap_rs ?? map.option_spread_cap_rs),
      },
      loadedAt: Date.now(),
    };
  } catch (err) {
    console.error('[optionSpread] refresh failed', err.message);
  }
  return getOptionSpreadDefaults(false);
}

export function resolveOptionSpreadFromRow(instRow) {
  const isMcx = !!(instRow?.is_mcx ?? instRow?.isMcx);
  const defaults = getOptionSpreadDefaults(isMcx);
  return {
    percent:
      instRow?.optionSpreadPercent != null
        ? parseOptionSpreadPercent(instRow.optionSpreadPercent)
        : defaults.percent,
    capRs:
      instRow?.optionSpreadCapRs != null
        ? parseOptionSpreadCapRs(instRow.optionSpreadCapRs)
        : defaults.capRs,
  };
}

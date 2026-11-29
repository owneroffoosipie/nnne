import { query } from '../db/index.js';
import { resolveTradingSegment } from './leverage.js';

export const POSITION_NETTING_KEYS = [
  'position_netting_stocks',
  'position_netting_us_stocks',
  'position_netting_crypto',
  'position_netting_forex',
  'position_netting_comex',
  'position_netting_indices',
  'position_netting_options',
  'position_netting_futures',
  'position_netting_mcx',
];

const SEGMENT_LABELS = {
  stocks: 'Indian stocks',
  us_stocks: 'US stocks',
  crypto: 'Crypto',
  forex: 'Forex',
  comex: 'COMEX',
  indices: 'Indices',
  options: 'Options',
  futures: 'Futures',
  mcx: 'MCX',
};

let cached = { settings: null, at: 0 };
const CACHE_MS = 3000;

export async function getPositionNettingSettings() {
  const now = Date.now();
  if (cached.settings && now - cached.at < CACHE_MS) return cached.settings;
  const rows = await query(
    `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN (${POSITION_NETTING_KEYS.map(() => '?').join(',')})`,
    POSITION_NETTING_KEYS
  );
  const settings = {};
  for (const k of POSITION_NETTING_KEYS) settings[k] = '1';
  (rows || []).forEach(({ key, value }) => { settings[key] = value ?? '1'; });
  cached.settings = settings;
  cached.at = now;
  return settings;
}

export function invalidatePositionNettingCache() {
  cached.at = 0;
}

/** Default true when setting missing. */
export async function isPositionNettingEnabled(segment) {
  const seg = String(segment || 'stocks').toLowerCase();
  const settings = await getPositionNettingSettings();
  const key = `position_netting_${seg}`;
  if (!(key in settings) && !POSITION_NETTING_KEYS.includes(key)) return true;
  return settings[key] !== '0';
}

export function segmentLabel(segment) {
  return SEGMENT_LABELS[String(segment || '').toLowerCase()] || segment;
}

/** Resolve netting segment from market slug (crypto, forex, stocks, us_stocks, …). */
export function segmentFromMarket(market) {
  const m = String(market || '').toLowerCase();
  if (m === 'us_stock') return 'us_stocks';
  if (m === 'stock') return 'stocks';
  if (['stocks', 'us_stocks', 'crypto', 'forex', 'comex', 'indices'].includes(m)) return m;
  return resolveTradingSegment({ kind: m });
}

/** Resolve netting segment from option instrument metadata. */
export function segmentFromOptionInstrument(inst, optionType) {
  return resolveTradingSegment({
    isMcx: !!(inst?.is_mcx ?? inst?.isMcx),
    isFuture: !!(inst?.is_future ?? inst?.isFuture),
    optionType,
  });
}

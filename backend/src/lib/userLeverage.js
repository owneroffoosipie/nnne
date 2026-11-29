/**
 * Per-user leverage overrides by segment (falls back to global app_settings).
 */
import { query } from '../db/index.js';
import { getLeverageSettings, LEVERAGE_KEYS } from './leverage.js';

export const LEVERAGE_SEGMENTS = [
  'stocks',
  'options',
  'futures',
  'nfo_index',
  'mcx',
  'crypto',
  'forex',
  'comex',
  'indices',
  'us_stocks',
];

export const LEVERAGE_SEGMENT_LABELS = {
  stocks: 'Indian Stocks',
  options: 'Options (CE/PE)',
  futures: 'Futures',
  nfo_index: 'NFO Index (IDX)',
  mcx: 'MCX',
  crypto: 'Crypto',
  forex: 'Forex',
  comex: 'Comex',
  indices: 'Global Indices',
  us_stocks: 'US Stocks',
};

const userCache = new Map();
const CACHE_MS = 3000;

function parseLeverage(val) {
  if (val == null || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 1) return null;
  return n;
}

function normalizeSegment(segment) {
  const s = String(segment || '').toLowerCase();
  if (LEVERAGE_SEGMENTS.includes(s)) return s;
  if (s === 'stock' || s === 'equity') return 'stocks';
  if (s === 'option') return 'options';
  if (s === 'future') return 'futures';
  if (s === 'nfo_index' || s === 'index' || s === 'idx') return 'nfo_index';
  if (s === 'us_stock') return 'us_stocks';
  return null;
}

async function loadUserLeverageRows(userId) {
  if (!userId) return [];
  try {
    const rows = await query(
      `SELECT segment, leverage_intraday AS leverageIntraday, leverage_carry AS leverageCarry
       FROM user_leverage_settings WHERE user_id = ?`,
      [userId]
    );
    return rows || [];
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') return [];
    throw err;
  }
}

export function invalidateUserLeverageCache(userId) {
  if (userId) userCache.delete(String(userId));
  else userCache.clear();
}

/** Merge global leverage with per-user overrides into leverage_* app_settings shape. */
export async function getEffectiveLeverageSettings(userId) {
  const global = await getLeverageSettings();
  if (!userId) return { ...global };

  const cacheKey = String(userId);
  const now = Date.now();
  const cached = userCache.get(cacheKey);
  if (cached && now - cached.at < CACHE_MS) return { ...cached.settings };

  const merged = { ...global };
  const rows = await loadUserLeverageRows(userId);
  for (const row of rows) {
    const segment = normalizeSegment(row.segment);
    if (!segment) continue;
    const intra = parseLeverage(row.leverageIntraday);
    const carry = parseLeverage(row.leverageCarry);
    if (intra != null) merged[`leverage_${segment}_intraday`] = String(intra);
    if (carry != null) merged[`leverage_${segment}_carry`] = String(carry);
  }

  userCache.set(cacheKey, { settings: merged, at: now });
  return { ...merged };
}

function segmentPayload(segment, row, global) {
  const intraGlobal = Number(global[`leverage_${segment}_intraday`]) || 1;
  const carryGlobal = Number(global[`leverage_${segment}_carry`]) || 1;
  const intraOverride = parseLeverage(row?.leverageIntraday);
  const carryOverride = parseLeverage(row?.leverageCarry);
  return {
    segment,
    label: LEVERAGE_SEGMENT_LABELS[segment] || segment,
    leverageIntraday: intraOverride,
    leverageCarry: carryOverride,
    globalIntraday: intraGlobal,
    globalCarry: carryGlobal,
    effectiveIntraday: intraOverride ?? intraGlobal,
    effectiveCarry: carryOverride ?? carryGlobal,
    hasOverride: intraOverride != null || carryOverride != null,
  };
}

export async function getUserLeverageConfig(userId) {
  const global = await getLeverageSettings();
  const rows = await loadUserLeverageRows(userId);
  const bySegment = Object.fromEntries(rows.map((r) => [normalizeSegment(r.segment), r]).filter(([k]) => k));

  const segments = LEVERAGE_SEGMENTS.map((segment) =>
    segmentPayload(segment, bySegment[segment], global)
  );

  return {
    segments,
    hasOverrides: segments.some((s) => s.hasOverride),
    globalSettings: Object.fromEntries(
      LEVERAGE_KEYS.map((k) => [k, global[k]])
    ),
  };
}

export async function getEffectiveLeverageSummary(userId) {
  const cfg = await getUserLeverageConfig(userId);
  return cfg.segments.reduce((acc, s) => {
    acc[s.segment] = {
      intraday: s.effectiveIntraday,
      carry: s.effectiveCarry,
      source: s.hasOverride ? 'override' : 'global',
    };
    return acc;
  }, {});
}

function validateLeverageInput(raw, label) {
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) {
    throw Object.assign(new Error(`${label}: leverage must be at least 1`), { status: 400 });
  }
  if (n > 10000) {
    throw Object.assign(new Error(`${label}: leverage too high`), { status: 400 });
  }
  return Math.round(n * 100) / 100;
}

async function upsertSegmentRow(userId, { segment, leverageIntraday, leverageCarry }) {
  const seg = normalizeSegment(segment);
  if (!seg) throw Object.assign(new Error('Invalid segment'), { status: 400 });

  const intra = validateLeverageInput(leverageIntraday, LEVERAGE_SEGMENT_LABELS[seg] || seg);
  const carry = validateLeverageInput(leverageCarry, LEVERAGE_SEGMENT_LABELS[seg] || seg);

  if (intra == null && carry == null) {
    await query('DELETE FROM user_leverage_settings WHERE user_id = ? AND segment = ?', [userId, seg]);
    return;
  }

  await query(
    `INSERT INTO user_leverage_settings (user_id, segment, leverage_intraday, leverage_carry)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       leverage_intraday = VALUES(leverage_intraday),
       leverage_carry = VALUES(leverage_carry)`,
    [userId, seg, intra, carry]
  );
}

export async function replaceUserLeverageSettings(userId, segments) {
  if (!Array.isArray(segments)) {
    throw Object.assign(new Error('segments array required'), { status: 400 });
  }

  await query('DELETE FROM user_leverage_settings WHERE user_id = ?', [userId]);
  for (const raw of segments) {
    await upsertSegmentRow(userId, raw);
  }
  invalidateUserLeverageCache(userId);
  return getUserLeverageConfig(userId);
}

export async function clearUserLeverageSettings(userId) {
  await query('DELETE FROM user_leverage_settings WHERE user_id = ?', [userId]);
  invalidateUserLeverageCache(userId);
  return getUserLeverageConfig(userId);
}

import { query } from '../db/index.js';

/** Markets/segments that support per-user brokerage overrides. */
export const BROKERAGE_SEGMENTS = [
  'stocks',
  'options',
  'futures',
  'mcx',
  'crypto',
  'forex',
  'comex',
  'indices',
  'us_stocks',
];

export const BROKERAGE_SEGMENT_LABELS = {
  stocks: 'Indian Stocks',
  options: 'Options (CE/PE)',
  futures: 'Futures / Index',
  mcx: 'MCX',
  crypto: 'Crypto',
  forex: 'Forex',
  comex: 'Comex',
  indices: 'Indices',
  us_stocks: 'US Stocks',
};

/** Legacy core segments — still used when DB ENUM has not been migrated yet. */
const LEGACY_BROKERAGE_SEGMENTS = ['stocks', 'options', 'futures', 'mcx'];

let globalCache = null;
let globalCacheAt = 0;
const CACHE_MS = 15000;

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function invalidateBrokerageCache() {
  globalCache = null;
  globalCacheAt = 0;
}

async function getGlobalBrokerageConfig() {
  if (globalCache && Date.now() - globalCacheAt < CACHE_MS) return globalCache;
  const rows = await query(
    `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN ('brokerage_enabled', 'brokerage_amount')`
  );
  const map = {};
  for (const { key, value } of rows || []) map[key] = value;
  globalCache = {
    enabled: map.brokerage_enabled !== '0',
    flatAmount: Math.max(0, Number(map.brokerage_amount) || 0),
  };
  globalCacheAt = Date.now();
  return globalCache;
}

function normalizeSegment(segment) {
  const s = String(segment || 'options').toLowerCase();
  if (BROKERAGE_SEGMENTS.includes(s)) return s;
  if (s === 'stock' || s === 'equity') return 'stocks';
  if (s === 'option') return 'options';
  if (s === 'future') return 'futures';
  if (s === 'nfo_index' || s === 'index') return 'futures';
  if (s === 'us_stock' || s === 'us_stocks') return 'us_stocks';
  return 'options';
}

/** Map trading segment keys to brokerage config segment. */
export function normalizeBrokerageSegment(segment) {
  return normalizeSegment(segment);
}

/** Gross notional before leverage: price × lots × lotSize. */
export function computeGrossTurnover(price, lots, lotSize = 1) {
  const p = Number(price);
  const l = Number(lots);
  const ls = Number(lotSize) || 1;
  if (!Number.isFinite(p) || !Number.isFinite(l) || p <= 0 || l <= 0) return 0;
  return Math.round(p * l * ls * 100) / 100;
}

function normalizeFeeType(feeType) {
  const t = String(feeType || 'global').toLowerCase();
  if (['global', 'fixed', 'percent', 'disabled'].includes(t)) return t;
  return 'global';
}

function computeAmountFromSetting({ feeType, feeValue, feeCap }, global, turnover = 0) {
  const type = normalizeFeeType(feeType);
  if (type === 'disabled') return 0;
  if (type === 'fixed') {
    const v = Number(feeValue);
    return Number.isFinite(v) && v >= 0 ? round2(v) : 0;
  }
  if (type === 'percent') {
    const pct = Number(feeValue);
    const turn = Math.max(0, Number(turnover) || 0);
    if (!Number.isFinite(pct) || pct < 0) return 0;
    let amt = (turn * pct) / 100;
    const cap = Number(feeCap);
    if (Number.isFinite(cap) && cap > 0) amt = Math.min(amt, cap);
    return round2(amt);
  }
  if (!global.enabled) return 0;
  return round2(global.flatAmount);
}

async function loadUserSegmentRows(userId) {
  if (!userId) return [];
  try {
    const rows = await query(
      `SELECT segment, fee_type AS feeType, fee_value AS feeValue, fee_cap AS feeCap
       FROM user_brokerage_settings WHERE user_id = ?`,
      [userId]
    );
    return rows || [];
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE' || err?.code === 'ER_BAD_FIELD_ERROR') return [];
    throw err;
  }
}

/**
 * Legacy single flat amount on users.brokerage_amount (used when no per-segment rows exist).
 */
export async function getUserBrokerageOverride(userId) {
  if (!userId) return null;
  try {
    const rows = await query(
      'SELECT brokerage_amount AS amount FROM users WHERE id = ? LIMIT 1',
      [userId]
    );
    const raw = rows?.[0]?.amount;
    if (raw == null || raw === '') return null;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return null;
    return round2(n);
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') return null;
    throw err;
  }
}

function resolveSegmentSetting(segment, rows, legacyFlat, global, turnover = 0) {
  const row = rows.find((r) => String(r.segment).toLowerCase() === segment);
  if (row) {
    return {
      feeType: normalizeFeeType(row.feeType),
      feeValue: row.feeValue != null ? Number(row.feeValue) : null,
      feeCap: row.feeCap != null ? Number(row.feeCap) : null,
      amount: computeAmountFromSetting(row, global, turnover),
      source: 'segment',
    };
  }
  if (rows.length === 0 && legacyFlat != null) {
    return {
      feeType: 'fixed',
      feeValue: legacyFlat,
      feeCap: null,
      amount: legacyFlat,
      source: 'legacy',
    };
  }
  return {
    feeType: 'global',
    feeValue: null,
    feeCap: null,
    amount: computeAmountFromSetting({ feeType: 'global' }, global, turnover),
    source: 'global',
  };
}

function segmentPayload(segment, setting, global) {
  return {
    segment,
    label: BROKERAGE_SEGMENT_LABELS[segment] || segment,
    feeType: setting.feeType,
    feeValue: setting.feeType === 'global' || setting.feeType === 'disabled' ? null : setting.feeValue,
    feeCap: setting.feeType === 'percent' ? setting.feeCap : null,
    globalEnabled: global.enabled,
    globalFlatAmount: global.flatAmount,
    amount: setting.amount,
    effectiveOn1000Turnover: computeAmountFromSetting(
      setting,
      global,
      setting.feeType === 'percent' ? 1000 : 0
    ),
  };
}

export async function getUserBrokerageConfig(userId) {
  const global = await getGlobalBrokerageConfig();
  const rows = await loadUserSegmentRows(userId);
  const legacyFlat = rows.length === 0 ? await getUserBrokerageOverride(userId) : null;

  const segments = BROKERAGE_SEGMENTS.map((segment) => {
    const setting = resolveSegmentSetting(segment, rows, legacyFlat, global, 0);
    return segmentPayload(segment, setting, global);
  });

  const useGlobal = segments.every((s) => s.feeType === 'global');
  const fixedAmounts = segments
    .filter((s) => s.feeType === 'fixed')
    .map((s) => s.feeValue);
  const allSameFixed = fixedAmounts.length === BROKERAGE_SEGMENTS.length
    && fixedAmounts.every((v) => v === fixedAmounts[0]);

  return {
    useGlobal,
    segments,
    amount: allSameFixed ? fixedAmounts[0] : (legacyFlat != null && rows.length === 0 ? legacyFlat : null),
    globalEnabled: global.enabled,
    globalFlatAmount: global.flatAmount,
    effectiveAmount: segments[0]?.amount ?? 0,
  };
}

export async function getUserBrokerageSettingsList(userId) {
  const cfg = await getUserBrokerageConfig(userId);
  return cfg.segments;
}

function validateSegmentInput(raw) {
  const segment = normalizeSegment(raw.segment);
  const feeType = normalizeFeeType(raw.feeType ?? raw.fee_type);
  let feeValue = null;
  let feeCap = null;

  if (feeType === 'fixed' || feeType === 'percent') {
    const v = Number(raw.feeValue ?? raw.fee_value);
    if (!Number.isFinite(v) || v < 0) {
      throw Object.assign(
        new Error(`${BROKERAGE_SEGMENT_LABELS[segment] || segment}: enter a valid ${feeType === 'percent' ? 'percent' : 'amount'}`),
        { status: 400 }
      );
    }
    feeValue = round2(v);
    if (feeType === 'percent' && feeValue > 100) {
      throw Object.assign(new Error(`${BROKERAGE_SEGMENT_LABELS[segment] || segment}: percent cannot exceed 100`), { status: 400 });
    }
  }

  if (feeType === 'percent') {
    const capRaw = raw.feeCap ?? raw.fee_cap;
    if (capRaw != null && capRaw !== '') {
      const cap = Number(capRaw);
      if (!Number.isFinite(cap) || cap < 0) {
        throw Object.assign(new Error(`${BROKERAGE_SEGMENT_LABELS[segment] || segment}: invalid fee cap`), { status: 400 });
      }
      feeCap = cap > 0 ? round2(cap) : null;
    }
  }

  return { segment, feeType, feeValue, feeCap };
}

async function upsertSegmentRow(userId, { segment, feeType, feeValue, feeCap }) {
  if (feeType === 'global') {
    await query('DELETE FROM user_brokerage_settings WHERE user_id = ? AND segment = ?', [userId, segment]);
    return;
  }
  try {
    await query(
      `INSERT INTO user_brokerage_settings (user_id, segment, fee_type, fee_value, fee_cap)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE fee_type = VALUES(fee_type), fee_value = VALUES(fee_value), fee_cap = VALUES(fee_cap)`,
      [userId, segment, feeType, feeValue, feeCap]
    );
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      throw Object.assign(new Error('Run migration 100_user_brokerage_per_market.sql'), { status: 503 });
    }
    if (err?.code === 'WARN_DATA_TRUNCATED' || err?.code === 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD') {
      if (!LEGACY_BROKERAGE_SEGMENTS.includes(segment)) {
        throw Object.assign(
          new Error(`Segment "${segment}" requires migration 100_user_brokerage_per_market.sql`),
          { status: 503 }
        );
      }
    }
    throw err;
  }
}

/**
 * Replace per-market brokerage overrides for a user.
 * Each segment: { segment, feeType: global|fixed|percent|disabled, feeValue?, feeCap? }
 */
export async function replaceUserBrokerageSettings(userId, segmentsInput) {
  const list = Array.isArray(segmentsInput) ? segmentsInput : [];
  const bySegment = new Map();
  for (const raw of list) {
    const parsed = validateSegmentInput(raw);
    bySegment.set(parsed.segment, parsed);
  }

  for (const segment of BROKERAGE_SEGMENTS) {
    const parsed = bySegment.get(segment) || { segment, feeType: 'global', feeValue: null, feeCap: null };
    await upsertSegmentRow(userId, parsed);
  }

  try {
    await query('UPDATE users SET brokerage_amount = NULL WHERE id = ?', [userId]);
  } catch {
    /* optional column */
  }

  return getUserBrokerageConfig(userId);
}

/**
 * Set the same flat brokerage on every market (legacy shortcut).
 * Pass null / "" to clear all overrides (use global).
 */
export async function setUserBrokerageAmount(userId, amountInput) {
  let amount = null;
  if (amountInput != null && amountInput !== '') {
    const n = Number(amountInput);
    if (!Number.isFinite(n) || n < 0) {
      throw Object.assign(new Error('Brokerage amount must be 0 or greater'), { status: 400 });
    }
    amount = round2(n);
  }

  if (amount == null) {
    try {
      await query('DELETE FROM user_brokerage_settings WHERE user_id = ?', [userId]);
    } catch {
      /* optional table */
    }
    try {
      await query('UPDATE users SET brokerage_amount = NULL WHERE id = ?', [userId]);
    } catch {
      /* optional column */
    }
    return getUserBrokerageConfig(userId);
  }

  for (const segment of BROKERAGE_SEGMENTS) {
    await upsertSegmentRow(userId, { segment, feeType: 'fixed', feeValue: amount, feeCap: null });
  }

  try {
    await query('UPDATE users SET brokerage_amount = ? WHERE id = ?', [amount, userId]);
  } catch (err) {
    if (err?.code !== 'ER_BAD_FIELD_ERROR') throw err;
  }

  return getUserBrokerageConfig(userId);
}

/**
 * Flat or percent brokerage for a user on a specific market/segment.
 */
export async function computeBrokerageAmount(userId, segment = 'options', turnover = 0) {
  const seg = normalizeSegment(segment);
  const global = await getGlobalBrokerageConfig();
  const rows = await loadUserSegmentRows(userId);
  const legacyFlat = rows.length === 0 && userId ? await getUserBrokerageOverride(userId) : null;
  const setting = resolveSegmentSetting(seg, rows, legacyFlat, global, turnover);
  if (setting.feeType === 'percent') {
    return computeAmountFromSetting(setting, global, turnover);
  }
  return setting.amount;
}

export async function getEffectiveBrokerageSummary(userId, turnover = 1000) {
  const global = await getGlobalBrokerageConfig();
  const rows = await loadUserSegmentRows(userId);
  const legacyFlat = rows.length === 0 && userId ? await getUserBrokerageOverride(userId) : null;
  const out = {};
  for (const segment of BROKERAGE_SEGMENTS) {
    const setting = resolveSegmentSetting(segment, rows, legacyFlat, global, turnover);
    out[segment] = {
      feeType: setting.feeType,
      feeValue: setting.feeType === 'global' || setting.feeType === 'disabled' ? null : setting.feeValue,
      feeCap: setting.feeType === 'percent' ? setting.feeCap : null,
      amount: setting.feeType === 'percent'
        ? computeAmountFromSetting(setting, global, turnover)
        : setting.amount,
    };
  }
  return out;
}

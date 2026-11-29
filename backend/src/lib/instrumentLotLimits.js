/**
 * Per-script max open lots — global defaults + per-user overrides.
 */
import { query } from '../db/index.js';
import { INSTRUMENT_MARKETS } from './instrumentAccess.js';

const marketDefById = Object.fromEntries(INSTRUMENT_MARKETS.map((m) => [m.id, m]));

const POSITION_CONFIG = {
  stocks: {
    table: 'stock_positions',
    instrumentCol: 'instrument_id',
    amountCol: 'quantity',
    extraWhere: "status = 'open' AND quantity > 0",
  },
  options: {
    table: 'option_positions',
    instrumentCol: 'option_instrument_id',
    amountCol: 'lots',
    join: 'JOIN option_instruments oi ON oi.id = p.option_instrument_id AND oi.is_mcx = 0 AND oi.is_future = 0',
    extraWhere: "p.status = 'open' AND p.lots > 0",
  },
  mcx: {
    table: 'option_positions',
    instrumentCol: 'option_instrument_id',
    amountCol: 'lots',
    join: 'JOIN option_instruments oi ON oi.id = p.option_instrument_id AND oi.is_mcx = 1',
    extraWhere: "p.status = 'open' AND p.lots > 0",
  },
  futures: {
    table: 'option_positions',
    instrumentCol: 'option_instrument_id',
    amountCol: 'lots',
    join: 'JOIN option_instruments oi ON oi.id = p.option_instrument_id AND oi.is_future = 1',
    extraWhere: "p.status = 'open' AND p.lots > 0",
  },
  crypto: {
    table: 'crypto_positions',
    instrumentCol: 'crypto_instrument_id',
    amountCol: 'lots',
    extraWhere: "status = 'open' AND lots > 0",
  },
  forex: {
    table: 'international_positions',
    instrumentCol: 'instrument_id',
    amountCol: 'lots',
    extraWhere: "status = 'open' AND lots > 0 AND market = 'forex'",
  },
  comex: {
    table: 'international_positions',
    instrumentCol: 'instrument_id',
    amountCol: 'lots',
    extraWhere: "status = 'open' AND lots > 0 AND market = 'comex'",
  },
  indices: {
    table: 'international_positions',
    instrumentCol: 'instrument_id',
    amountCol: 'lots',
    extraWhere: "status = 'open' AND lots > 0 AND market = 'indices'",
  },
  us_stocks: {
    table: 'us_stock_positions',
    instrumentCol: 'us_stock_instrument_id',
    amountCol: 'quantity',
    extraWhere: "status = 'open' AND quantity > 0",
  },
};

function parseMaxLots(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

function cleanLotLimitsMap(lotLimits = {}) {
  const out = {};
  for (const [rawId, rawVal] of Object.entries(lotLimits || {})) {
    const instrumentId = Number(rawId);
    const maxLots = parseMaxLots(rawVal);
    if (!instrumentId || !maxLots) continue;
    out[instrumentId] = maxLots;
  }
  return out;
}

async function listMarketInstruments(marketDef) {
  const rows = await query(
    `SELECT id, ${marketDef.nameField} AS name
     FROM ${marketDef.table}
     WHERE ${marketDef.activeWhere}
     ORDER BY ${marketDef.orderBy}`
  ).catch(() => []);
  return (rows || []).map((r) => ({ id: Number(r.id), name: r.name }));
}

async function loadGlobalLotLimitMap(market) {
  const rows = await query(
    'SELECT instrument_id AS instrumentId, max_lots AS maxLots FROM instrument_lot_limits WHERE market = ?',
    [market]
  ).catch(() => []);
  const map = {};
  for (const row of rows || []) {
    const n = Number(row.maxLots);
    if (Number.isFinite(n) && n > 0) map[Number(row.instrumentId)] = n;
  }
  return map;
}

async function loadUserLotLimitMap(userId, market) {
  const uid = Number(userId);
  if (!uid) return {};
  const rows = await query(
    'SELECT instrument_id AS instrumentId, max_lots AS maxLots FROM user_instrument_lot_limits WHERE user_id = ? AND market = ?',
    [uid, market]
  ).catch(() => []);
  const map = {};
  for (const row of rows || []) {
    const n = Number(row.maxLots);
    if (Number.isFinite(n) && n > 0) map[Number(row.instrumentId)] = n;
  }
  return map;
}

async function loadGlobalLimitedCounts() {
  const rows = await query(
    'SELECT market, COUNT(*) AS limitedCount FROM instrument_lot_limits GROUP BY market'
  ).catch(() => []);
  const map = {};
  for (const row of rows || []) {
    map[String(row.market)] = Number(row.limitedCount) || 0;
  }
  return map;
}

export async function getOpenLotsForScript(userId, market, instrumentId, conn = null) {
  const uid = Number(userId);
  const iid = Number(instrumentId);
  const cfg = POSITION_CONFIG[market];
  if (!uid || !iid || !cfg) return 0;

  const sql = `
    SELECT COALESCE(SUM(p.${cfg.amountCol}), 0) AS openLots
    FROM ${cfg.table} p
    ${cfg.join || ''}
    WHERE p.user_id = ? AND p.${cfg.instrumentCol} = ?
      AND ${cfg.extraWhere}
  `;
  const params = [uid, iid];
  const rows = conn
    ? (await conn.execute(sql, params))[0]
    : await query(sql, params);
  return Number(rows?.[0]?.openLots) || 0;
}

export async function getOpenLotsMap(userId, market, conn = null) {
  const uid = Number(userId);
  const cfg = POSITION_CONFIG[market];
  if (!uid || !cfg) return {};

  const sql = `
    SELECT p.${cfg.instrumentCol} AS instrumentId, COALESCE(SUM(p.${cfg.amountCol}), 0) AS openLots
    FROM ${cfg.table} p
    ${cfg.join || ''}
    WHERE p.user_id = ? AND ${cfg.extraWhere}
    GROUP BY p.${cfg.instrumentCol}
  `;
  const rows = conn
    ? (await conn.execute(sql, [uid]))[0]
    : await query(sql, [uid]);
  const map = {};
  for (const row of rows || []) {
    map[Number(row.instrumentId)] = Number(row.openLots) || 0;
  }
  return map;
}

export async function resolveEffectiveMaxLots(userId, market, instrumentId) {
  const userMap = await loadUserLotLimitMap(userId, market);
  const userCap = userMap[Number(instrumentId)];
  if (userCap != null) return userCap;
  const globalMap = await loadGlobalLotLimitMap(market);
  return globalMap[Number(instrumentId)] ?? null;
}

export async function assertScriptLotLimit(userId, market, instrumentId, additionalLots, { conn } = {}) {
  const uid = Number(userId);
  const iid = Number(instrumentId);
  const add = Number(additionalLots);
  if (!uid || !iid || !marketDefById[market] || !Number.isFinite(add) || add <= 0) return;

  const maxLots = await resolveEffectiveMaxLots(uid, market, iid);
  if (maxLots == null) return;

  const openLots = await getOpenLotsForScript(uid, market, iid, conn);
  const remainingLots = Math.max(0, maxLots - openLots);
  if (openLots + add > maxLots + 1e-9) {
    const err = new Error(
      `Lot limit for this script: max ${maxLots} lots open (${openLots} open, ${remainingLots} remaining). Cannot add ${add} lots.`
    );
    err.status = 400;
    err.code = 'LOT_LIMIT';
    err.maxLots = maxLots;
    err.openLots = openLots;
    err.remainingLots = remainingLots;
    throw err;
  }
}

export async function replaceGlobalMarketLotLimits(market, lotLimits = {}) {
  if (!marketDefById[market]) {
    const err = new Error('Invalid market');
    err.status = 400;
    throw err;
  }
  const clean = cleanLotLimitsMap(lotLimits);
  await query('DELETE FROM instrument_lot_limits WHERE market = ?', [market]);
  const ids = Object.keys(clean);
  if (ids.length) {
    const placeholders = ids.map(() => '(?, ?, ?)').join(', ');
    const params = ids.flatMap((id) => [market, Number(id), clean[id]]);
    await query(
      `INSERT INTO instrument_lot_limits (market, instrument_id, max_lots) VALUES ${placeholders}`,
      params
    );
  }
}

export async function replaceMarketLotLimits(userId, market, lotLimits = {}) {
  const uid = Number(userId);
  if (!uid || !marketDefById[market]) {
    const err = new Error('Invalid market');
    err.status = 400;
    throw err;
  }
  const clean = cleanLotLimitsMap(lotLimits);
  await query('DELETE FROM user_instrument_lot_limits WHERE user_id = ? AND market = ?', [uid, market]);
  const ids = Object.keys(clean);
  if (ids.length) {
    const placeholders = ids.map(() => '(?, ?, ?, ?)').join(', ');
    const params = ids.flatMap((id) => [uid, market, Number(id), clean[id]]);
    await query(
      `INSERT INTO user_instrument_lot_limits (user_id, market, instrument_id, max_lots) VALUES ${placeholders}`,
      params
    );
  }
}

export async function getGlobalInstrumentLotLimits(market) {
  const marketDef = marketDefById[market];
  if (!marketDef) {
    const err = new Error('Invalid market');
    err.status = 400;
    throw err;
  }
  const [instruments, globalMap] = await Promise.all([
    listMarketInstruments(marketDef),
    loadGlobalLotLimitMap(market),
  ]);
  return {
    market,
    label: marketDef.label,
    instruments: instruments.map((inst) => ({
      ...inst,
      maxLots: globalMap[inst.id] ?? null,
    })),
  };
}

export async function getGlobalInstrumentLotLimitsAll() {
  const globalCounts = await loadGlobalLimitedCounts();
  return {
    markets: INSTRUMENT_MARKETS.map((m) => ({
      id: m.id,
      label: m.label,
      limitedCount: globalCounts[m.id] || 0,
    })),
  };
}

export async function enrichInstrumentAccessMarkets(userId, markets) {
  const uid = Number(userId);
  if (!uid || !markets?.length) return markets;

  const enriched = [];
  for (const market of markets) {
    const [globalMap, userMap, openMap] = await Promise.all([
      loadGlobalLotLimitMap(market.id),
      loadUserLotLimitMap(uid, market.id),
      getOpenLotsMap(uid, market.id),
    ]);
    let limitedCount = 0;
    let globalLimitedCount = 0;
    const instruments = (market.instruments || []).map((inst) => {
      const userOverride = userMap[inst.id] ?? null;
      const globalMaxLots = globalMap[inst.id] ?? null;
      if (userOverride != null) limitedCount += 1;
      if (globalMaxLots != null) globalLimitedCount += 1;
      return {
        ...inst,
        openLots: openMap[inst.id] ?? 0,
        globalMaxLots,
        userOverride,
      };
    });
    enriched.push({
      ...market,
      limitedCount,
      globalLimitedCount,
      instruments,
    });
  }
  return enriched;
}

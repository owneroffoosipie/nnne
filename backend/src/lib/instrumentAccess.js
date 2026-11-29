/**
 * Per-user instrument blocks within enabled markets.
 * Default: all instruments in an enabled market are allowed unless explicitly blocked.
 */
import { query } from '../db/index.js';

export const INSTRUMENT_MARKETS = [
  {
    id: 'stocks',
    label: 'Stocks',
    enableField: 'enable_stocks',
    table: 'instruments',
    nameField: 'name',
    activeWhere: 'is_active = 1',
    orderBy: 'name ASC',
  },
  {
    id: 'options',
    label: 'Index Options',
    enableField: 'enable_options',
    table: 'option_instruments',
    nameField: 'name',
    activeWhere: 'is_mcx = 0 AND is_future = 0',
    orderBy: 'name ASC',
  },
  {
    id: 'mcx',
    label: 'MCX',
    enableField: 'enable_mcx',
    table: 'option_instruments',
    nameField: 'name',
    activeWhere: 'is_mcx = 1',
    orderBy: 'name ASC',
  },
  {
    id: 'futures',
    label: 'Futures',
    enableField: 'enable_futures',
    table: 'option_instruments',
    nameField: 'name',
    activeWhere: 'is_future = 1',
    orderBy: 'name ASC',
  },
  {
    id: 'crypto',
    label: 'Crypto',
    enableField: 'enable_crypto',
    table: 'crypto_instruments',
    nameField: 'name',
    activeWhere: 'is_active = 1',
    orderBy: 'sort_order ASC, name ASC',
  },
  {
    id: 'forex',
    label: 'Forex',
    enableField: 'enable_forex',
    table: 'forex_instruments',
    nameField: 'name',
    activeWhere: 'is_active = 1',
    orderBy: 'sort_order ASC, name ASC',
  },
  {
    id: 'comex',
    label: 'COMEX',
    enableField: 'enable_comex',
    table: 'comex_instruments',
    nameField: 'name',
    activeWhere: 'is_active = 1',
    orderBy: 'sort_order ASC, name ASC',
  },
  {
    id: 'indices',
    label: 'Indices',
    enableField: 'enable_indices',
    table: 'indices_instruments',
    nameField: 'name',
    activeWhere: 'is_active = 1',
    orderBy: 'sort_order ASC, name ASC',
  },
  {
    id: 'us_stocks',
    label: 'US Stocks',
    enableField: 'enable_us_stocks',
    table: 'us_stocks_instruments',
    nameField: 'name',
    activeWhere: 'is_active = 1',
    orderBy: 'sort_order ASC, name ASC',
  },
];

const marketById = Object.fromEntries(INSTRUMENT_MARKETS.map((m) => [m.id, m]));

/** CamelCase field on user row for each market id (from /api/user/me). */
export const MARKET_ENABLE_FIELD = Object.fromEntries(
  INSTRUMENT_MARKETS.map((m) => [m.id, m.enableField.replace(/_([a-z])/g, (_, c) => c.toUpperCase())])
);

export function resolveInstrumentMarket({ isMcx, isFuture, market } = {}) {
  if (market && marketById[market]) return market;
  if (isMcx) return 'mcx';
  if (isFuture) return 'futures';
  return 'options';
}

export async function getBlockedInstrumentMap(userId) {
  const uid = Number(userId);
  if (!uid) return {};
  try {
    const rows = await query(
      'SELECT market, instrument_id AS instrumentId FROM user_instrument_blocks WHERE user_id = ?',
      [uid]
    );
    const map = {};
    for (const row of rows || []) {
      const market = String(row.market);
      if (!map[market]) map[market] = new Set();
      map[market].add(Number(row.instrumentId));
    }
    return map;
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') return {};
    throw err;
  }
}

export async function getBlockedInstrumentIds(userId, market) {
  const map = await getBlockedInstrumentMap(userId);
  return [...(map[market] || [])];
}

export async function isInstrumentBlocked(userId, market, instrumentId) {
  const uid = Number(userId);
  const iid = Number(instrumentId);
  if (!uid || !iid || !marketById[market]) return false;
  try {
    const rows = await query(
      'SELECT id FROM user_instrument_blocks WHERE user_id = ? AND market = ? AND instrument_id = ? LIMIT 1',
      [uid, market, iid]
    );
    return !!rows?.[0];
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') return false;
    throw err;
  }
}

export async function assertInstrumentAllowed(userId, market, instrumentId) {
  const uid = Number(userId);
  if (!uid || !marketById[market]) {
    const err = new Error('Invalid market access request');
    err.status = 400;
    throw err;
  }

  const {
    loadUserAccessContext,
    assertDistributorMarketAccess,
    isEffectiveMarketEnabled,
  } = await import('./distributorMarketAccess.js');

  const ctx = await loadUserAccessContext(uid);
  if (!ctx?.user) {
    const err = new Error('User not found');
    err.status = 404;
    throw err;
  }

  if (!isEffectiveMarketEnabled(ctx.rawUser || ctx.user, ctx.distributorAccess, market)) {
    const err = new Error(
      ctx.distributorAccess?.restricted && !ctx.distributorAccess.markets?.includes(market)
        ? 'This market is not available through your broker'
        : 'This market is disabled on your account'
    );
    err.status = 403;
    err.code = ctx.distributorAccess?.restricted && !ctx.distributorAccess.markets?.includes(market)
      ? 'BROKER_MARKET_DENIED'
      : 'MARKET_DISABLED';
    throw err;
  }

  await assertDistributorMarketAccess(uid, market, instrumentId);

  const blocked = await isInstrumentBlocked(uid, market, instrumentId);
  if (blocked) {
    const err = new Error('Trading is disabled for this instrument on your account');
    err.status = 403;
    err.code = 'INSTRUMENT_BLOCKED';
    throw err;
  }
}

export function isMarketEnabledForUser(user, market) {
  if (!marketById[market] || !user) return true;
  const camel = MARKET_ENABLE_FIELD[market];
  const snake = marketById[market].enableField;
  const camelVal = user[camel];
  const snakeVal = user[snake];
  if (camelVal === 0 || snakeVal === 0) return false;
  const bma = user.brokerMarketAccess;
  if (bma?.restricted) {
    const allowed = Array.isArray(bma.markets) ? bma.markets : [];
    if (!allowed.includes(market)) return false;
  }
  return true;
}

export function resolveInstrumentIdFromItem(item) {
  const id = item?.instrumentId ?? item?.optionInstrumentId ?? item?.cryptoInstrumentId ?? item?.instrument_id;
  const n = Number(id);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Map watchlist/search payload to instrument market (sync; option rows may need oiMeta). */
export function resolveMarketFromItem(item, oiMeta = null) {
  const type = String(item?.instrumentType || item?.instrument_type || '').toLowerCase();
  const optType = String(item?.optionType || item?.option_type || '').toUpperCase();

  if (type === 'stock') return 'stocks';
  if (type === 'crypto') return 'crypto';
  if (type === 'forex') return 'forex';
  if (type === 'comex') return 'comex';
  if (type === 'indices') return 'indices';
  if (type === 'us_stocks') return 'us_stocks';
  if (type === 'mcx') return 'mcx';
  if (type === 'future' || optType === 'FUT') return 'futures';
  if (type === 'index' || type === 'option') {
    if (oiMeta) return resolveInstrumentMarket(oiMeta);
    return 'options';
  }
  return null;
}

export function isItemVisibleToUser(item, user, blockedMap, oiMeta = null) {
  const market = resolveMarketFromItem(item, oiMeta);
  if (!market) return true;
  if (!isMarketEnabledForUser(user, market)) return false;
  const instrumentId = resolveInstrumentIdFromItem(item);
  if (!instrumentId) return true;
  const blockedSet = blockedMap?.[market];
  if (blockedSet?.has?.(instrumentId)) return false;
  if (Array.isArray(blockedSet) && blockedSet.includes(instrumentId)) return false;
  const bma = user?.brokerMarketAccess;
  if (bma?.restricted) {
    const allow = bma.allowedInstruments?.[market];
    if (Array.isArray(allow) && allow.length > 0 && !allow.includes(instrumentId)) return false;
  }
  return true;
}

export function filterItemsForUser(items, user, blockedMap, oiMetaById = {}) {
  return (items || []).filter((item) => {
    const oiId = resolveInstrumentIdFromItem(item);
    const oiMeta = oiId ? oiMetaById[oiId] : null;
    return isItemVisibleToUser(item, user, blockedMap, oiMeta);
  });
}

export async function loadOptionInstrumentMetaMap(optionInstrumentIds = []) {
  const ids = [...new Set(optionInstrumentIds.map((id) => Number(id)).filter((id) => id > 0))];
  if (!ids.length) return {};
  const placeholders = ids.map(() => '?').join(',');
  const rows = await query(
    `SELECT id, is_mcx AS isMcx, is_future AS isFuture FROM option_instruments WHERE id IN (${placeholders})`,
    ids
  );
  const map = {};
  for (const row of rows || []) {
    map[Number(row.id)] = { isMcx: !!row.isMcx, isFuture: !!row.isFuture };
  }
  return map;
}

export async function filterWatchlistRowsForUser(userId, rows) {
  const uid = Number(userId);
  if (!uid || !rows?.length) return { visible: [], removeIds: [] };

  const { loadUserAccessContext, toBrokerMarketAccessPayload } = await import('./distributorMarketAccess.js');
  const ctx = await loadUserAccessContext(uid);
  if (!ctx?.user) return { visible: [], removeIds: rows.map((r) => r.id) };
  const user = {
    ...ctx.user,
    brokerMarketAccess: toBrokerMarketAccessPayload(ctx.distributorAccess),
  };
  const blockedMap = ctx.blockedMap;

  const oiIds = rows
    .map((row) => Number(row.optionInstrumentId))
    .filter((id) => id > 0);
  const oiMetaById = await loadOptionInstrumentMetaMap(oiIds);

  const visible = [];
  const removeIds = [];
  for (const row of rows) {
    const oiId = Number(row.optionInstrumentId) || null;
    const oiMeta = oiId ? oiMetaById[oiId] : null;
    if (isItemVisibleToUser(row, user, blockedMap, oiMeta)) {
      visible.push(row);
    } else if (row.id) {
      removeIds.push(row.id);
    }
  }
  return { visible, removeIds };
}

export async function assertWatchlistItemAllowed(userId, item) {
  const uid = Number(userId);
  if (!uid) return;

  const { loadUserAccessContext, toBrokerMarketAccessPayload } = await import('./distributorMarketAccess.js');
  const ctx = await loadUserAccessContext(uid);
  if (!ctx?.user) {
    const err = new Error('User not found');
    err.status = 404;
    throw err;
  }
  const user = {
    ...ctx.user,
    brokerMarketAccess: toBrokerMarketAccessPayload(ctx.distributorAccess),
  };

  let oiMeta = null;
  const oiId = Number(item?.optionInstrumentId);
  if (oiId > 0) {
    const map = await loadOptionInstrumentMetaMap([oiId]);
    oiMeta = map[oiId] || null;
  }

  const market = resolveMarketFromItem(item, oiMeta);
  if (market && !isMarketEnabledForUser(user, market)) {
    const err = new Error(
      user.brokerMarketAccess?.restricted
        ? 'This market is not available through your broker'
        : 'This market is disabled on your account'
    );
    err.status = 403;
    err.code = user.brokerMarketAccess?.restricted ? 'BROKER_MARKET_DENIED' : 'MARKET_DISABLED';
    throw err;
  }

  const instrumentId = resolveInstrumentIdFromItem(item);
  if (market && instrumentId) {
    await assertInstrumentAllowed(uid, market, instrumentId);
  }
}

export async function purgeBlockedWatchlistItems(userId, removeIds = []) {
  const ids = [...new Set((removeIds || []).map((id) => Number(id)).filter((id) => id > 0))];
  if (!ids.length) return 0;
  const uid = Number(userId);
  const placeholders = ids.map(() => '?').join(',');
  const result = await query(
    `DELETE FROM user_watchlist WHERE user_id = ? AND id IN (${placeholders})`,
    [uid, ...ids]
  );
  return result?.affectedRows ?? 0;
}

/** Remove watchlist rows that are blocked or in disabled markets. */
export async function purgeInaccessibleWatchlistItems(userId) {
  const uid = Number(userId);
  if (!uid) return 0;
  const rows = await query(
    `SELECT id, instrument_type AS instrumentType, option_instrument_id AS optionInstrumentId,
            crypto_instrument_id AS cryptoInstrumentId, option_type AS optionType
     FROM user_watchlist WHERE user_id = ?`,
    [uid]
  );
  const { removeIds } = await filterWatchlistRowsForUser(uid, rows || []);
  return purgeBlockedWatchlistItems(uid, removeIds);
}

export function filterInstrumentsByBlocks(instruments, market, blockedSet) {
  if (!blockedSet?.size) return instruments || [];
  return (instruments || []).filter((inst) => !blockedSet.has(Number(inst.id)));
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

export async function getUserInstrumentAccess(userId, userRow = null) {
  const uid = Number(userId);
  if (!uid) return { markets: [] };

  let user = userRow;
  if (!user) {
    const rows = await query(
      `SELECT enable_stocks AS enableStocks, enable_options AS enableOptions, enable_mcx AS enableMcx,
              enable_futures AS enableFutures, enable_crypto AS enableCrypto, enable_forex AS enableForex,
              enable_comex AS enableComex, enable_indices AS enableIndices, enable_us_stocks AS enableUsStocks
       FROM users WHERE id = ? LIMIT 1`,
      [uid]
    );
    user = rows?.[0];
  }
  if (!user) return { markets: [] };

  const blockedMap = await getBlockedInstrumentMap(uid);
  const markets = [];

  for (const marketDef of INSTRUMENT_MARKETS) {
    const camel = marketDef.enableField.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
    const segmentEnabled = user[camel] !== 0 && user[marketDef.enableField] !== 0;
    const blockedSet = blockedMap[marketDef.id] || new Set();
    const instruments = await listMarketInstruments(marketDef);
    markets.push({
      id: marketDef.id,
      label: marketDef.label,
      segmentEnabled: !!segmentEnabled,
      blockedCount: blockedSet.size,
      instruments: instruments.map((inst) => ({
        ...inst,
        blocked: blockedSet.has(inst.id),
      })),
    });
  }

  const { enrichInstrumentAccessMarkets } = await import('./instrumentLotLimits.js');
  return { markets: await enrichInstrumentAccessMarkets(uid, markets) };
}

export async function replaceMarketBlocks(userId, market, blockedIds = []) {
  const uid = Number(userId);
  if (!uid || !marketById[market]) {
    const err = new Error('Invalid market');
    err.status = 400;
    throw err;
  }
  const ids = [...new Set((blockedIds || []).map((id) => Number(id)).filter((id) => id > 0))];

  await query('DELETE FROM user_instrument_blocks WHERE user_id = ? AND market = ?', [uid, market]);
  if (ids.length) {
    const placeholders = ids.map(() => '(?, ?, ?)').join(', ');
    const params = ids.flatMap((instrumentId) => [uid, market, instrumentId]);
    await query(
      `INSERT INTO user_instrument_blocks (user_id, market, instrument_id) VALUES ${placeholders}`,
      params
    );
  }
  return getBlockedInstrumentIds(uid, market);
}

export async function replaceAllInstrumentBlocks(userId, blocksByMarket = {}) {
  const uid = Number(userId);
  if (!uid) return {};
  await query('DELETE FROM user_instrument_blocks WHERE user_id = ?', [uid]);
  const result = {};
  for (const [market, ids] of Object.entries(blocksByMarket || {})) {
    if (!marketById[market]) continue;
    const cleanIds = [...new Set((ids || []).map((id) => Number(id)).filter((id) => id > 0))];
    result[market] = cleanIds;
    if (!cleanIds.length) continue;
    const placeholders = cleanIds.map(() => '(?, ?, ?)').join(', ');
    const params = cleanIds.flatMap((instrumentId) => [uid, market, instrumentId]);
    await query(
      `INSERT INTO user_instrument_blocks (user_id, market, instrument_id) VALUES ${placeholders}`,
      params
    );
  }
  return result;
}

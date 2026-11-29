/**
 * Broker/distributor market + instrument allowlists.
 * When a distributor has market_access_restricted=1, linked users may only
 * trade markets (and optional instrument allowlists) assigned to that broker.
 * Access is resolved at request time — user account rows are not rewritten.
 */
import { query } from '../db/index.js';
import {
  INSTRUMENT_MARKETS,
  MARKET_ENABLE_FIELD,
  getBlockedInstrumentMap,
  isMarketEnabledForUser as isUserMarketFlagEnabled,
} from './instrumentAccess.js';

const VALID_MARKETS = new Set(INSTRUMENT_MARKETS.map((m) => m.id));

export function isValidMarketId(market) {
  return VALID_MARKETS.has(String(market || ''));
}

export async function getDistributorMarketAccess(distributorId) {
  const id = Number(distributorId);
  if (!Number.isInteger(id) || id <= 0) {
    return {
      distributorId: null,
      restricted: false,
      markets: [],
      instrumentsByMarket: {},
    };
  }

  let restricted = false;
  try {
    const rows = await query(
      `SELECT market_access_restricted AS restricted
       FROM users WHERE id = ? AND role = 'distributor' LIMIT 1`,
      [id]
    );
    if (!rows?.[0]) {
      return { distributorId: id, restricted: false, markets: [], instrumentsByMarket: {} };
    }
    restricted = Number(rows[0].restricted) === 1;
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      return { distributorId: id, restricted: false, markets: [], instrumentsByMarket: {} };
    }
    throw err;
  }

  let marketRows = [];
  let instrumentRows = [];
  try {
    marketRows = await query(
      `SELECT market FROM distributor_allowed_markets WHERE distributor_user_id = ? ORDER BY market`,
      [id]
    );
    instrumentRows = await query(
      `SELECT market, instrument_id AS instrumentId
       FROM distributor_allowed_instruments
       WHERE distributor_user_id = ?
       ORDER BY market, instrument_id`,
      [id]
    );
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return { distributorId: id, restricted, markets: [], instrumentsByMarket: {} };
    }
    throw err;
  }

  const markets = (marketRows || [])
    .map((r) => String(r.market))
    .filter((m) => VALID_MARKETS.has(m));

  const instrumentsByMarket = {};
  for (const row of instrumentRows || []) {
    const market = String(row.market);
    if (!VALID_MARKETS.has(market)) continue;
    const iid = Number(row.instrumentId);
    if (!Number.isFinite(iid) || iid <= 0) continue;
    if (!instrumentsByMarket[market]) instrumentsByMarket[market] = [];
    instrumentsByMarket[market].push(iid);
  }

  return { distributorId: id, restricted, markets, instrumentsByMarket };
}

export async function replaceDistributorMarketAccess(
  distributorId,
  { restricted, markets = [], instrumentsByMarket = {} } = {}
) {
  const id = Number(distributorId);
  if (!Number.isInteger(id) || id <= 0) {
    const err = new Error('Invalid distributor');
    err.status = 400;
    throw err;
  }

  const isRestricted = restricted === true || restricted === 1 || restricted === '1' || restricted === 'true';
  const cleanMarkets = [...new Set((markets || []).map((m) => String(m)).filter((m) => VALID_MARKETS.has(m)))];

  const cleanInstruments = {};
  for (const [market, ids] of Object.entries(instrumentsByMarket || {})) {
    if (!VALID_MARKETS.has(market)) continue;
    if (!cleanMarkets.includes(market)) continue;
    const list = [...new Set((ids || []).map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0))];
    if (list.length) cleanInstruments[market] = list;
  }

  await query(
    `UPDATE users SET market_access_restricted = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND role = 'distributor'`,
    [isRestricted ? 1 : 0, id]
  );

  await query(`DELETE FROM distributor_allowed_instruments WHERE distributor_user_id = ?`, [id]);
  await query(`DELETE FROM distributor_allowed_markets WHERE distributor_user_id = ?`, [id]);

  if (cleanMarkets.length) {
    const placeholders = cleanMarkets.map(() => '(?, ?)').join(', ');
    const params = cleanMarkets.flatMap((market) => [id, market]);
    await query(
      `INSERT INTO distributor_allowed_markets (distributor_user_id, market) VALUES ${placeholders}`,
      params
    );
  }

  const instrumentPairs = [];
  for (const [market, ids] of Object.entries(cleanInstruments)) {
    for (const instrumentId of ids) {
      instrumentPairs.push([id, market, instrumentId]);
    }
  }
  if (instrumentPairs.length) {
    const placeholders = instrumentPairs.map(() => '(?, ?, ?)').join(', ');
    const params = instrumentPairs.flat();
    await query(
      `INSERT INTO distributor_allowed_instruments (distributor_user_id, market, instrument_id)
       VALUES ${placeholders}`,
      params
    );
  }

  return getDistributorMarketAccess(id);
}

export async function resolveUserDistributorId(userId) {
  const uid = Number(userId);
  if (!uid) return null;
  const rows = await query(
    `SELECT distributor_user_id AS distributorUserId, distributor_code AS distributorCode
     FROM users WHERE id = ? LIMIT 1`,
    [uid]
  ).catch(() => []);
  const row = rows?.[0];
  if (!row) return null;
  const distId = Number(row.distributorUserId);
  if (Number.isInteger(distId) && distId > 0) return distId;
  const code = String(row.distributorCode || '').trim().toUpperCase();
  if (!code) return null;
  const distRows = await query(
    `SELECT id FROM users WHERE role = 'distributor' AND UPPER(own_refer_code) = ? LIMIT 1`,
    [code]
  ).catch(() => []);
  const found = Number(distRows?.[0]?.id);
  return Number.isInteger(found) && found > 0 ? found : null;
}

export async function getDistributorAccessForUser(userId) {
  const distributorId = await resolveUserDistributorId(userId);
  if (!distributorId) {
    return {
      distributorId: null,
      restricted: false,
      markets: [],
      instrumentsByMarket: {},
    };
  }
  return getDistributorMarketAccess(distributorId);
}

/** Payload shape attached to /api/user/me for client filtering. */
export function toBrokerMarketAccessPayload(access) {
  if (!access?.restricted) {
    return { restricted: false, markets: null, allowedInstruments: null };
  }
  const allowedInstruments = {};
  for (const market of access.markets || []) {
    const list = access.instrumentsByMarket?.[market];
    allowedInstruments[market] = Array.isArray(list) && list.length > 0 ? list : null;
  }
  return {
    restricted: true,
    markets: [...(access.markets || [])],
    allowedInstruments,
  };
}

export function isMarketAllowedByDistributor(access, market) {
  if (!access?.restricted) return true;
  return (access.markets || []).includes(String(market));
}

export function isInstrumentAllowedByDistributor(access, market, instrumentId) {
  if (!access?.restricted) return true;
  if (!isMarketAllowedByDistributor(access, market)) return false;
  const list = access.instrumentsByMarket?.[market];
  if (!Array.isArray(list) || list.length === 0) return true;
  const iid = Number(instrumentId);
  if (!Number.isFinite(iid) || iid <= 0) return true;
  return list.includes(iid);
}

/** Clamp user enable_* flags for response / visibility checks without mutating DB. */
export function applyDistributorMarketFlags(user, access) {
  if (!user) return user;
  if (!access?.restricted) return user;
  const next = { ...user };
  for (const marketDef of INSTRUMENT_MARKETS) {
    const camel = MARKET_ENABLE_FIELD[marketDef.id];
    const snake = marketDef.enableField;
    const allowed = isMarketAllowedByDistributor(access, marketDef.id);
    if (!allowed) {
      next[camel] = 0;
      next[snake] = 0;
    }
  }
  return next;
}

export function isEffectiveMarketEnabled(user, access, market) {
  if (!isUserMarketFlagEnabled(user, market)) return false;
  return isMarketAllowedByDistributor(access, market);
}

export async function loadUserAccessContext(userId) {
  const uid = Number(userId);
  if (!uid) return null;

  const [userRows, blockedMap, distributorAccess] = await Promise.all([
    query(
      `SELECT id,
              enable_stocks AS enableStocks, enable_options AS enableOptions, enable_mcx AS enableMcx,
              enable_futures AS enableFutures, enable_crypto AS enableCrypto, enable_forex AS enableForex,
              enable_comex AS enableComex, enable_indices AS enableIndices, enable_us_stocks AS enableUsStocks,
              distributor_user_id AS distributorUserId, distributor_code AS distributorCode
       FROM users WHERE id = ? LIMIT 1`,
      [uid]
    ),
    getBlockedInstrumentMap(uid),
    getDistributorAccessForUser(uid),
  ]);

  const user = userRows?.[0];
  if (!user) return null;
  const effectiveUser = applyDistributorMarketFlags(user, distributorAccess);
  return { user: effectiveUser, rawUser: user, blockedMap, distributorAccess };
}

export async function assertDistributorMarketAccess(userId, market, instrumentId = null) {
  const access = await getDistributorAccessForUser(userId);
  if (!access.restricted) return access;

  if (!isMarketAllowedByDistributor(access, market)) {
    const err = new Error('This market is not available through your broker');
    err.status = 403;
    err.code = 'BROKER_MARKET_DENIED';
    throw err;
  }

  if (instrumentId != null && instrumentId !== '') {
    if (!isInstrumentAllowedByDistributor(access, market, instrumentId)) {
      const err = new Error('This instrument is not available through your broker');
      err.status = 403;
      err.code = 'BROKER_INSTRUMENT_DENIED';
      throw err;
    }
  }
  return access;
}

export async function listLinkedUserIdsForDistributor(distributorId) {
  const id = Number(distributorId);
  if (!Number.isInteger(id) || id <= 0) return [];
  const codeRows = await query(
    `SELECT own_refer_code AS code FROM users WHERE id = ? AND role = 'distributor' LIMIT 1`,
    [id]
  ).catch(() => []);
  const code = String(codeRows?.[0]?.code || '').trim().toUpperCase();
  const rows = await query(
    `SELECT id FROM users
     WHERE role = 'user'
       AND (distributor_user_id = ? ${code ? 'OR UPPER(distributor_code) = ?' : ''})`,
    code ? [id, code] : [id]
  ).catch(() => []);
  return (rows || []).map((r) => Number(r.id)).filter((n) => Number.isFinite(n) && n > 0);
}

export function notifyLinkedUsersMarketAccess(io, userIds = []) {
  if (!io) return 0;
  let count = 0;
  for (const userId of userIds) {
    const id = Number(userId);
    if (!Number.isFinite(id) || id <= 0) continue;
    io.to(`presence:user:${id}`).emit('user_access_updated', {
      reason: 'distributor_markets',
      at: Date.now(),
    });
    count += 1;
  }
  return count;
}

export async function getDistributorMarketAccessAdminView(distributorId) {
  const access = await getDistributorMarketAccess(distributorId);
  const markets = [];
  for (const marketDef of INSTRUMENT_MARKETS) {
    const segmentEnabled = access.restricted
      ? access.markets.includes(marketDef.id)
      : true;
    const allowSet = new Set(access.instrumentsByMarket[marketDef.id] || []);
    const hasInstrumentAllowlist = allowSet.size > 0;
    let instruments = [];
    try {
      const rows = await query(
        `SELECT id, ${marketDef.nameField} AS name
         FROM ${marketDef.table}
         WHERE ${marketDef.activeWhere}
         ORDER BY ${marketDef.orderBy}`
      );
      instruments = (rows || []).map((r) => ({
        id: Number(r.id),
        name: r.name,
        allowed: !access.restricted
          ? true
          : !segmentEnabled
            ? false
            : hasInstrumentAllowlist
              ? allowSet.has(Number(r.id))
              : true,
      }));
    } catch {
      instruments = [];
    }
    markets.push({
      id: marketDef.id,
      label: marketDef.label,
      segmentEnabled,
      hasInstrumentAllowlist: access.restricted && segmentEnabled && hasInstrumentAllowlist,
      allowedCount: instruments.filter((i) => i.allowed).length,
      totalCount: instruments.length,
      instruments,
    });
  }
  return {
    distributorId: access.distributorId,
    restricted: access.restricted,
    markets,
  };
}

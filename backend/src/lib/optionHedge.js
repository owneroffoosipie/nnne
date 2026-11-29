/**
 * Strict no-hedging for options: open CE blocks PE (and vice versa)
 * on the same underlying instrument + expiry. FUT/IDX are unaffected.
 */
import { query as defaultQuery } from '../db/index.js';

const CALL_PUT = new Set(['CE', 'PE']);

export function oppositeOptionType(optionType) {
  const ot = String(optionType || '').toUpperCase();
  if (ot === 'CE') return 'PE';
  if (ot === 'PE') return 'CE';
  return null;
}

export function hedgeBlockMessage({ optionType, oppositeType, displayName, expiryDate } = {}) {
  const want = String(optionType || '').toUpperCase() === 'CE' ? 'CALL (CE)' : 'PUT (PE)';
  const have = String(oppositeType || '').toUpperCase() === 'CE' ? 'CALL (CE)' : 'PUT (PE)';
  const name = displayName ? ` on ${displayName}` : '';
  const exp = expiryDate ? ` (expiry ${expiryDate})` : '';
  return (
    `No-hedging rule: you already have an open ${have} position${name}${exp}. ` +
    `${want} trades for the same instrument and expiry are blocked until that position is closed or settled.`
  );
}

async function resolveExpireId(strikeId, executor) {
  const sid = Number(strikeId);
  if (!Number.isFinite(sid) || sid <= 0) return null;
  const rows = await executor(
    `SELECT option_instrument_expire_id AS expireId,
            DATE_FORMAT(CONVERT_TZ(e.expiry_date, '+00:00', '+05:30'), '%Y-%m-%d') AS expiryDate
     FROM option_instrument_strikes s
     LEFT JOIN option_instrument_expires e ON e.id = s.option_instrument_expire_id
     WHERE s.id = ?
     LIMIT 1`,
    [sid]
  );
  const row = rows?.[0];
  const expireId = Number(row?.expireId);
  if (!Number.isFinite(expireId) || expireId <= 0) return null;
  return { expireId, expiryDate: row?.expiryDate || null };
}

/**
 * Find conflicting open CE/PE exposure (positions + pending open GTTs)
 * for the same option_instrument_id + expiry.
 */
export async function findOptionHedgeConflict(
  userId,
  { optionInstrumentId, strikeId, optionType },
  executor = defaultQuery
) {
  const uid = Number(userId);
  const oid = Number(optionInstrumentId);
  const ot = String(optionType || '').toUpperCase();
  const opposite = oppositeOptionType(ot);
  if (!uid || !oid || !opposite || !CALL_PUT.has(ot)) return null;

  const expire = await resolveExpireId(strikeId, executor);
  if (!expire) return null;

  const posRows = await executor(
    `SELECT op.id, op.display_name AS displayName, op.option_type AS optionType, op.side, op.lots,
            DATE_FORMAT(CONVERT_TZ(e.expiry_date, '+00:00', '+05:30'), '%Y-%m-%d') AS expiryDate
     FROM option_positions op
     INNER JOIN option_instrument_strikes s ON s.id = op.strike_id
     LEFT JOIN option_instrument_expires e ON e.id = s.option_instrument_expire_id
     WHERE op.user_id = ?
       AND op.status = 'open'
       AND op.option_instrument_id = ?
       AND op.option_type = ?
       AND s.option_instrument_expire_id = ?
     LIMIT 1`,
    [uid, oid, opposite, expire.expireId]
  );
  if (posRows?.[0]) {
    return {
      source: 'position',
      conflicting: posRows[0],
      expireId: expire.expireId,
      expiryDate: posRows[0].expiryDate || expire.expiryDate,
      oppositeType: opposite,
      optionType: ot,
    };
  }

  // Pending open GTTs (not exit GTTs linked to a position)
  let gttRows = [];
  try {
    gttRows = await executor(
      `SELECT g.id, g.display_name AS displayName, g.option_type AS optionType, g.side, g.lots,
              DATE_FORMAT(CONVERT_TZ(e.expiry_date, '+00:00', '+05:30'), '%Y-%m-%d') AS expiryDate
       FROM option_gtt_orders g
       INNER JOIN option_instrument_strikes s ON s.id = g.strike_id
       LEFT JOIN option_instrument_expires e ON e.id = s.option_instrument_expire_id
       WHERE g.user_id = ?
         AND g.status = 'pending'
         AND g.option_instrument_id = ?
         AND g.option_type = ?
         AND s.option_instrument_expire_id = ?
         AND (g.position_id IS NULL OR g.position_id = 0)
       LIMIT 1`,
      [uid, oid, opposite, expire.expireId]
    );
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      gttRows = await executor(
        `SELECT g.id, g.display_name AS displayName, g.option_type AS optionType, g.side, g.lots,
                DATE_FORMAT(CONVERT_TZ(e.expiry_date, '+00:00', '+05:30'), '%Y-%m-%d') AS expiryDate
         FROM option_gtt_orders g
         INNER JOIN option_instrument_strikes s ON s.id = g.strike_id
         LEFT JOIN option_instrument_expires e ON e.id = s.option_instrument_expire_id
         WHERE g.user_id = ?
           AND g.status = 'pending'
           AND g.option_instrument_id = ?
           AND g.option_type = ?
           AND s.option_instrument_expire_id = ?
         LIMIT 1`,
        [uid, oid, opposite, expire.expireId]
      );
    } else {
      throw err;
    }
  }

  if (gttRows?.[0]) {
    return {
      source: 'gtt',
      conflicting: gttRows[0],
      expireId: expire.expireId,
      expiryDate: gttRows[0].expiryDate || expire.expiryDate,
      oppositeType: opposite,
      optionType: ot,
    };
  }

  return null;
}

export async function assertNoOptionHedgeConflict(
  userId,
  { optionInstrumentId, strikeId, optionType },
  executor = defaultQuery
) {
  const conflict = await findOptionHedgeConflict(
    userId,
    { optionInstrumentId, strikeId, optionType },
    executor
  );
  if (!conflict) return null;

  const err = new Error(
    hedgeBlockMessage({
      optionType: conflict.optionType,
      oppositeType: conflict.oppositeType,
      displayName: conflict.conflicting?.displayName,
      expiryDate: conflict.expiryDate,
    })
  );
  err.status = 403;
  err.code = 'OPTION_HEDGE_BLOCKED';
  err.conflict = conflict;
  throw err;
}

/** Adapter for mysql2 connection (conn.execute → rows). */
export function executorFromConn(conn) {
  return async (sql, params = []) => {
    const [rows] = await conn.execute(sql, params);
    return rows;
  };
}

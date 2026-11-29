import { getConnection, query } from '../db/index.js';
import { getPositionMarkPrice } from './spreadMarketPrice.js';
import { closeOptionPosition } from './closeOptionPosition.js';
import { cleanupGttsOnFullPositionClose } from './gttPositionCleanup.js';

/**
 * When strikes are removed (expiry delete, strike delete), settle open positions
 * at mark (or 0 if mark missing/unreliable), cancel pending GTT orders, and remove watchlist rows.
 */
export async function closePositionsForStrikes(strikeIds, { reason = 'Strike removed' } = {}) {
  const ids = [...new Set((strikeIds || []).map((id) => Number(id)).filter((id) => id > 0))];
  if (ids.length === 0) {
    return { closedPositions: 0, cancelledGtt: 0, removedWatchlist: 0 };
  }

  const placeholders = ids.map(() => '?').join(',');

  const openPositions = await query(
    `SELECT op.id, op.user_id AS userId, op.display_name AS displayName, op.lots, op.side,
            op.instrument_token AS instrumentToken, op.avg_price AS avgPrice,
            op.strike_price AS strikePrice, op.option_type AS optionType,
            op.strike_id AS strikeId, oi.is_mcx AS isMcx, oi.spread_deviation AS spreadDeviation
     FROM option_positions op
     LEFT JOIN option_instruments oi ON oi.id = op.option_instrument_id
     WHERE op.strike_id IN (${placeholders}) AND op.status = 'open'`,
    ids
  );

  let closedPositions = 0;
  if (openPositions.length > 0) {
    closedPositions = await settleOptionPositions(openPositions, reason);
  }

  const gttResult = await query(
    `UPDATE option_gtt_orders
     SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
     WHERE strike_id IN (${placeholders}) AND status = 'pending'`,
    ids
  );

  const watchlistResult = await query(
    `DELETE FROM user_watchlist WHERE strike_id IN (${placeholders})`,
    ids
  );

  return {
    closedPositions,
    cancelledGtt: gttResult?.affectedRows ?? 0,
    removedWatchlist: watchlistResult?.affectedRows ?? 0,
  };
}

function getISTToday() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function toISTDateString(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

/**
 * Pick a settle price for expired/removed option contracts.
 * Rejects underlying/index bleed (e.g. Sensex ~76k used as option premium).
 * When no reliable option mark exists, settle at 0 (expired worthless).
 */
export function resolveOptionSettlePrice(pos, mark) {
  const avg = Number(pos.avgPrice) || 0;
  const strike = Number(pos.strikePrice) || 0;
  let price = mark != null && Number.isFinite(Number(mark)) && Number(mark) > 0
    ? Number(mark)
    : null;

  if (price != null) {
    const nearStrike = strike > 0 && Math.abs(price - strike) / strike < 0.08;
    const absurdVsAvg =
      avg > 0
      && (
        (avg < 5000 && price > Math.max(avg * 25, 10000))
        || (price > avg * 50 && price > 5000)
      );
    if (nearStrike || absurdVsAvg) {
      price = null;
    }
  }

  if (price != null && price > 0) return Math.round(price * 100) / 100;
  return 0;
}

async function settleOptionPositions(positions, reason) {
  if (!positions.length) return 0;
  let closed = 0;

  for (const pos of positions) {
    const lots = Number(pos.lots) || 0;
    if (lots <= 0) continue;

    const mark = getPositionMarkPrice(
      String(pos.instrumentToken || '').trim(),
      pos.spreadDeviation ?? 0,
      pos.side || 'BUY',
      { optionType: pos.optionType, strikeId: pos.strikeId, isMcx: !!pos.isMcx }
    );
    const price = resolveOptionSettlePrice(pos, mark);

    const conn = await getConnection();
    try {
      await conn.beginTransaction();
      await closeOptionPosition(conn, {
        positionId: pos.id,
        userId: pos.userId,
        lots,
        price,
        skipMarketCheck: true,
        skipPolicyCheck: true,
        adminNote: `(${reason})`,
        allowZeroPrice: true,
      });
      await conn.commit();
      closed += 1;
    } catch (err) {
      await conn.rollback();
      console.error('[closePositionsForStrikes] settle failed', pos.id, err?.message || err);
      await query(
        `UPDATE option_positions
         SET lots = 0, margin_used = 0, status = 'closed', updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND status = 'open'`,
        [pos.id]
      );
      const conn2 = await getConnection();
      try {
        await cleanupGttsOnFullPositionClose(conn2, pos.userId, pos.id);
      } finally {
        conn2.release();
      }
      await query(
        `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
         VALUES (?, 'option_close', ?, ?, 0, 'option_position', ?)`,
        [
          pos.userId,
          'Position closed (expiry ended)',
          `${reason}. ${pos.displayName} — ${lots} lot(s) ${pos.side} force-closed after settle error.`,
          pos.id,
        ]
      );
      closed += 1;
    } finally {
      conn.release();
    }
  }

  return closed;
}

/**
 * Close open positions that are no longer tradable:
 * - strike row deleted
 * - expiry row deleted
 * - expiry date has passed (IST)
 */
export async function closeStaleOpenPositions(userId = null) {
  const params = [];
  let userFilter = '';
  if (userId != null) {
    userFilter = ' AND op.user_id = ?';
    params.push(userId);
  }

  const rows = await query(
    `SELECT op.id, op.user_id AS userId, op.display_name AS displayName, op.lots, op.side,
            op.option_type AS optionType, op.instrument_token AS instrumentToken, op.avg_price AS avgPrice,
            op.strike_price AS strikePrice,
            s.id AS strikeExists, e_opt.expiry_date AS optExpiryDate,
            e_fut.id AS futureExists, e_fut.expiry_date AS futExpiryDate
     FROM option_positions op
     LEFT JOIN option_instrument_strikes s ON s.id = op.strike_id
     LEFT JOIN option_instrument_expires e_opt ON e_opt.id = s.option_instrument_expire_id
     LEFT JOIN option_instrument_expires e_fut ON (e_fut.option_instrument_id = op.option_instrument_id AND e_fut.future_token = op.instrument_token)
     WHERE op.status = 'open'${userFilter}`,
    params
  );

  const todayIst = getISTToday();
  const stale = (rows || []).filter((row) => {
    if (String(row.optionType || '').toUpperCase() === 'IDX') return false;
    const isFut = row.optionType === 'FUT';
    if (isFut) {
      if (!row.futureExists) return true;
      const expiryIst = toISTDateString(row.futExpiryDate);
      if (!expiryIst) return true;
      return expiryIst < todayIst;
    }
    if (!row.strikeExists) return true;
    const expiryIst = toISTDateString(row.optExpiryDate);
    if (!expiryIst) return true;
    return expiryIst < todayIst;
  });

  return settleOptionPositions(stale, 'Contract expired or was removed');
}

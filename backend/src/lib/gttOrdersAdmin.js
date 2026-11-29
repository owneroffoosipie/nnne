/**
 * Admin GTT order list / modify / cancel — no transaction_log entries.
 */
import { query, getConnection } from '../db/index.js';
import { assertValidLots } from './lotStep.js';
import { listPendingMarketGtts } from './marketGtt.js';
import { getTradePrice } from '../tickEngine.js';
import { getExecutablePrice } from './executablePrice.js';

export async function listAdminPendingGtts({ userId = null, search = '', limit = 50, offset = 0 } = {}) {
  const limitNum = Math.min(200, Math.max(1, Number(limit) || 50));
  const offsetNum = Math.max(0, Number(offset) || 0);

  let optionWhere = "g.status = 'pending'";
  const optionParams = [];
  if (userId) {
    optionWhere += ' AND g.user_id = ?';
    optionParams.push(Number(userId));
  }
  const term = String(search || '').trim();
  if (term) {
    const like = `%${term}%`;
    optionWhere += ' AND (g.display_name LIKE ? OR u.name LIKE ? OR u.email LIKE ? OR u.client_id LIKE ?)';
    optionParams.push(like, like, like, like);
  }

  const optionRows = await query(
    `SELECT g.id, g.user_id AS userId, u.name AS userName, u.email AS userEmail, u.client_id AS clientId,
            g.instrument_token AS instrumentToken, g.display_name AS displayName, g.side,
            g.trigger_price AS triggerPrice, g.stop_loss_price AS stopLossPrice,
            g.lots, g.lot_size AS lotSize, g.total_amount AS totalAmount,
            g.position_id AS positionId, g.position_side AS positionSide,
            g.option_type AS optionType, g.strike_id AS strikeId,
            g.created_at AS createdAt, g.updated_at AS updatedAt,
            oi.spread_deviation AS spreadDeviation, oi.is_mcx AS isMcx
     FROM option_gtt_orders g
     JOIN users u ON u.id = g.user_id
     JOIN option_instruments oi ON oi.id = g.option_instrument_id
     WHERE ${optionWhere}
     ORDER BY g.created_at DESC`,
    optionParams
  ).catch(() => []);

  let marketWhere = "m.status = 'pending'";
  const marketParams = [];
  if (userId) {
    marketWhere += ' AND m.user_id = ?';
    marketParams.push(Number(userId));
  }
  if (term) {
    const like = `%${term}%`;
    marketWhere += ' AND (m.display_name LIKE ? OR m.symbol LIKE ? OR u.name LIKE ? OR u.email LIKE ? OR u.client_id LIKE ?)';
    marketParams.push(like, like, like, like, like);
  }

  const marketRows = await query(
    `SELECT m.id, m.user_id AS userId, u.name AS userName, u.email AS userEmail, u.client_id AS clientId,
            m.market, m.instrument_id AS instrumentId, m.instrument_token AS instrumentToken,
            m.display_name AS displayName, m.symbol, m.side,
            m.trigger_price AS triggerPrice, m.stop_loss_price AS stopLossPrice,
            m.lots, m.lot_size AS lotSize, m.total_amount AS totalAmount,
            m.position_id AS positionId, m.position_side AS positionSide,
            m.created_at AS createdAt, m.updated_at AS updatedAt
     FROM market_gtt_orders m
     JOIN users u ON u.id = m.user_id
     WHERE ${marketWhere}
     ORDER BY m.created_at DESC`,
    marketParams
  ).catch(() => []);

  const optionOrders = (optionRows || []).map((r) => {
    const tradeCtx = { optionType: r.optionType, strikeId: r.strikeId, isMcx: !!r.isMcx };
    const spreadDev = r.spreadDeviation ?? 0;
    const bid = getTradePrice(r.instrumentToken, spreadDev, 'SELL', tradeCtx);
    const ask = getTradePrice(r.instrumentToken, spreadDev, 'BUY', tradeCtx);
    return {
      ...r,
      triggerPrice: r.triggerPrice != null ? Number(r.triggerPrice) : null,
      stopLossPrice: r.stopLossPrice != null ? Number(r.stopLossPrice) : null,
      lots: Number(r.lots) || 0,
      lotSize: Number(r.lotSize) || 1,
      totalAmount: Number(r.totalAmount) || 0,
      bid: bid != null && !isNaN(Number(bid)) ? Number(bid) : null,
      ask: ask != null && !isNaN(Number(ask)) ? Number(ask) : null,
      ltp: r.side === 'BUY'
        ? (ask != null ? Number(ask) : null)
        : (bid != null ? Number(bid) : null),
      source: 'option',
    };
  });

  const marketOrders = (marketRows || []).map((r) => ({
    ...r,
    triggerPrice: r.triggerPrice != null ? Number(r.triggerPrice) : null,
    stopLossPrice: r.stopLossPrice != null ? Number(r.stopLossPrice) : null,
    lots: Number(r.lots) || 0,
    lotSize: Number(r.lotSize) || 1,
    totalAmount: Number(r.totalAmount) || 0,
    source: 'market',
  }));

  const merged = [...optionOrders, ...marketOrders].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  const total = merged.length;
  const orders = merged.slice(offsetNum, offsetNum + limitNum);
  return { orders, total, limit: limitNum, offset: offsetNum };
}

export async function adminCancelGtt(id, source = 'option') {
  const idNum = Number(id);
  if (!idNum) return false;
  const src = String(source || 'option').toLowerCase();
  if (src === 'market') {
    const [r] = await query(
      `UPDATE market_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND status = 'pending'`,
      [idNum]
    ).catch(() => [{}]);
    return (r?.affectedRows ?? 0) > 0;
  }
  const [r] = await query(
    `UPDATE option_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND status = 'pending'`,
    [idNum]
  ).catch(() => [{}]);
  return (r?.affectedRows ?? 0) > 0;
}

/** Admin modify — direct SQL, no margin recalc, no transaction_log. */
export async function adminModifyGtt(id, source, { triggerPrice, stopLossPrice, lots } = {}) {
  const idNum = Number(id);
  if (!idNum) return null;
  const src = String(source || 'option').toLowerCase();

  let lotsNum = null;
  if (lots != null) {
    try {
      lotsNum = assertValidLots(lots);
    } catch (e) {
      throw Object.assign(new Error(e.message), { status: e.status || 400 });
    }
  }

  const table = src === 'market' ? 'market_gtt_orders' : 'option_gtt_orders';
  const rows = await query(
    `SELECT * FROM ${table} WHERE id = ? AND status = 'pending' LIMIT 1`,
    [idNum]
  );
  const gtt = rows?.[0];
  if (!gtt) return null;

  const triggerVal = triggerPrice !== undefined
    ? (triggerPrice != null && triggerPrice !== '' ? Number(triggerPrice) : null)
    : (gtt.trigger_price != null ? Number(gtt.trigger_price) : null);
  const stopVal = stopLossPrice !== undefined
    ? (stopLossPrice != null && stopLossPrice !== '' ? Number(stopLossPrice) : null)
    : (gtt.stop_loss_price != null ? Number(gtt.stop_loss_price) : null);
  const finalLots = lotsNum ?? Number(gtt.lots);

  await query(
    `UPDATE ${table}
     SET trigger_price = ?, stop_loss_price = ?, lots = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND status = 'pending'`,
    [triggerVal, stopVal, finalLots, idNum]
  );

  const updated = await query(
    `SELECT id, user_id AS userId, instrument_token AS instrumentToken, display_name AS displayName, side,
            trigger_price AS triggerPrice, stop_loss_price AS stopLossPrice,
            lots, lot_size AS lotSize, total_amount AS totalAmount, status, updated_at AS updatedAt
     FROM ${table} WHERE id = ?`,
    [idNum]
  );
  const row = updated?.[0];
  if (!row) return null;
  return {
    ...row,
    triggerPrice: row.triggerPrice != null ? Number(row.triggerPrice) : null,
    stopLossPrice: row.stopLossPrice != null ? Number(row.stopLossPrice) : null,
    lots: Number(row.lots) || 0,
    lotSize: Number(row.lotSize) || 1,
    source: src,
  };
}

import { query } from '../db/index.js';
import { getCryptoSpreadPrice, parseCryptoToken } from '../cryptoTickEngine.js';
import { getInternationalSpreadPrice, getInternationalInstrument } from './internationalPosition.js';
import { toLtpToken } from './internationalSymbol.js';
import { productTypeToTag } from './carryForward.js';
import { getPositionMarkPrice, getOptionPositionMarkPrice } from './spreadMarketPrice.js';

const IST_TODAY = `DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))`;
const IST_DATE = (col) => `DATE(CONVERT_TZ(${col}, '+00:00', '+05:30'))`;

const OPTION_REALIZED_TYPES = ['option_close', 'option_gtt_exec', 'portfolio_square_off'];
const STOCK_REALIZED_TYPES = ['stock_sell'];

export function unrealizedOptionPnl(pos, ltpNum) {
  if (ltpNum == null) return null;
  const qty = (Number(pos.lots) || 0) * (Number(pos.lotSize ?? pos.lot_size) || 1);
  const avg = Number(pos.avgPrice ?? pos.avg_price) || 0;
  const side = pos.side || 'BUY';
  return side === 'SELL' ? (avg - ltpNum) * qty : (ltpNum - avg) * qty;
}

export function unrealizedStockPnl(holding, ltpNum) {
  if (ltpNum == null) return null;
  const qty = Number(holding.quantity) || 0;
  const avg = Number(holding.avgPrice ?? holding.avg_price) || 0;
  const side = holding.side || 'BUY';
  return side === 'SELL' ? (avg - ltpNum) * qty : (ltpNum - avg) * qty;
}

/** Sum unrealized P&L across all open markets (live LTP). */
export async function getCombinedUnrealizedPnl(userId, conn = null) {
  const run = async (sql, params) => {
    if (conn) {
      const [rows] = await conn.execute(sql, params);
      return rows;
    }
    return query(sql, params);
  };

  const [stockRows, optRows] = await Promise.all([
    run(
      `SELECT sp.quantity, sp.avg_price AS avgPrice, sp.side, i.instrument_token AS instrumentToken,
              i.spread_deviation AS spreadDeviation
       FROM stock_positions sp
       JOIN instruments i ON i.id = sp.instrument_id
       WHERE sp.user_id = ? AND sp.status = 'open' AND sp.quantity > 0`,
      [userId]
    ),
    run(
      `SELECT op.lots, op.lot_size AS lotSize, op.avg_price AS avgPrice, op.side,
              op.instrument_token AS instrumentToken, op.option_type AS optionType,
              op.strike_id AS strikeId, oi.spread_deviation AS spreadDeviation, oi.is_mcx AS isMcx,
              oi.option_spread_percent AS optionSpreadPercent, oi.option_spread_cap_rs AS optionSpreadCapRs
       FROM option_positions op
       LEFT JOIN option_instruments oi ON oi.id = op.option_instrument_id
       WHERE op.user_id = ? AND op.status = 'open' AND op.lots > 0`,
      [userId]
    ),
  ]);

  let total = 0;
  for (const r of stockRows || []) {
    const ltpNum = getPositionMarkPrice(r.instrumentToken, r.spreadDeviation ?? 0, r.side || 'BUY');
    const pnl = unrealizedStockPnl(r, ltpNum);
    if (pnl != null) total += pnl;
  }
  for (const r of optRows || []) {
    const ltpNum = getOptionPositionMarkPrice(r);
    const pnl = unrealizedOptionPnl(r, ltpNum);
    if (pnl != null) total += pnl;
  }

  const cryptoRows = await run(
    `SELECT cp.lots, cp.lot_size AS lotSize, cp.avg_price AS avgPrice, cp.side,
            cp.instrument_token AS instrumentToken, cp.symbol,
            ci.spread_deviation AS spreadDeviation
     FROM crypto_positions cp
     LEFT JOIN crypto_instruments ci ON ci.id = cp.crypto_instrument_id
     WHERE cp.user_id = ? AND cp.status = 'open' AND cp.lots > 0`,
    [userId]
  ).catch(() => []);

  for (const r of cryptoRows || []) {
    const sym = parseCryptoToken(r.instrumentToken) || r.symbol;
    const markSide = r.side === 'SELL' ? 'BUY' : 'SELL';
    const ltpRaw = sym
      ? getCryptoSpreadPrice(sym, r.spreadDeviation ?? 0, markSide)
      : getPositionMarkPrice(r.instrumentToken, r.spreadDeviation ?? 0, r.side || 'BUY');
    const ltpNum = ltpRaw != null && !isNaN(Number(ltpRaw)) ? Number(ltpRaw) : null;
    const pnl = unrealizedOptionPnl(r, ltpNum);
    if (pnl != null) total += pnl;
  }

  const intlRows = await run(
    `SELECT lots, lot_size AS lotSize, avg_price AS avgPrice, side, instrument_token AS instrumentToken,
            market, instrument_id AS instrumentId
     FROM international_positions
     WHERE user_id = ? AND status = 'open' AND lots > 0`,
    [userId]
  ).catch(() => []);

  const intlSpreadCache = new Map();
  for (const r of intlRows || []) {
    const cacheKey = `${r.market}:${r.instrumentId}`;
    let spread = intlSpreadCache.get(cacheKey);
    if (spread == null) {
      const inst = await getInternationalInstrument(r.market, r.instrumentId).catch(() => null);
      spread = Number(inst?.spreadDeviation) || 0;
      intlSpreadCache.set(cacheKey, spread);
    }
    const markSide = r.side === 'SELL' ? 'BUY' : 'SELL';
    const ltpRaw = getInternationalSpreadPrice(r.instrumentToken, spread, markSide);
    const ltpNum = ltpRaw != null && !isNaN(Number(ltpRaw)) ? Number(ltpRaw) : null;
    const pnl = unrealizedOptionPnl(r, ltpNum);
    if (pnl != null) total += pnl;
  }

  const usRows = await run(
    `SELECT sp.quantity, sp.avg_price AS avgPrice, sp.side, u.symbol, u.spread_deviation AS spreadDeviation
     FROM us_stock_positions sp
     JOIN us_stocks_instruments u ON u.id = sp.us_stock_instrument_id
     WHERE sp.user_id = ? AND sp.status = 'open' AND sp.quantity > 0`,
    [userId]
  ).catch(() => []);

  for (const r of usRows || []) {
    const token = toLtpToken('stocks', r.symbol);
    const markSide = r.side === 'SELL' ? 'BUY' : 'SELL';
    let ltpRaw = getPositionMarkPrice(token, r.spreadDeviation ?? 0, r.side || 'BUY');
    if (ltpRaw == null) ltpRaw = getInternationalSpreadPrice(token, r.spreadDeviation ?? 0, markSide);
    const ltpNum = ltpRaw != null && !isNaN(Number(ltpRaw)) ? Number(ltpRaw) : null;
    const pnl = unrealizedStockPnl(r, ltpNum);
    if (pnl != null) total += pnl;
  }

  return total;
}

export async function getUserPnlMode(userId) {
  try {
    const rows = await query('SELECT portfolio_pnl_mode AS mode FROM users WHERE id = ?', [userId]);
    const mode = rows?.[0]?.mode;
    return mode === 'day' ? 'day' : 'open';
  } catch {
    return 'open';
  }
}

export async function setUserPnlMode(userId, mode) {
  const next = mode === 'day' ? 'day' : 'open';
  await query('UPDATE users SET portfolio_pnl_mode = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [next, userId]);
  return next;
}

/**
 * Day-mode option positions: open rows + grey closed-today rows.
 * Open row dayPnl = realized today on token + unrealized on current lots.
 */
export async function buildDayOptionPositions(userId, openRows, gttByToken) {
  const placeholders = OPTION_REALIZED_TYPES.map(() => '?').join(', ');
  const [realizedRows, closedRows] = await Promise.all([
    query(
      `SELECT tl.amount, tl.ref_id AS refId, op.instrument_token AS instrumentToken,
              op.display_name AS displayName, op.option_instrument_id AS optionInstrumentId,
              op.strike_id AS strikeId, op.strike_price AS strikePrice, op.option_type AS optionType,
              op.side, op.lot_size AS lotSize
       FROM transaction_log tl
       INNER JOIN option_positions op ON tl.ref_type = 'option_position' AND tl.ref_id = op.id
       WHERE tl.user_id = ? AND tl.type IN (${placeholders})
         AND ${IST_DATE('tl.created_at')} = ${IST_TODAY}`,
      [userId, ...OPTION_REALIZED_TYPES]
    ),
    query(
      `SELECT op.id, op.instrument_token AS instrumentToken, op.display_name AS displayName,
              op.option_instrument_id AS optionInstrumentId, op.strike_id AS strikeId,
              op.strike_price AS strikePrice, op.option_type AS optionType, op.side,
              op.lots, op.lot_size AS lotSize, op.avg_price AS avgPrice, op.brokerage, op.status,
              op.updated_at AS updatedAt
       FROM option_positions op
       WHERE op.user_id = ? AND op.status = 'closed'
         AND ${IST_DATE('op.updated_at')} = ${IST_TODAY}
       ORDER BY op.updated_at DESC`,
      [userId]
    ),
  ]);

  const realizedByToken = {};
  const realizedByPositionId = {};
  for (const r of realizedRows || []) {
    const tok = String(r.instrumentToken || '').trim();
    const amt = Number(r.amount) || 0;
    if (tok) realizedByToken[tok] = (realizedByToken[tok] || 0) + amt;
    if (r.refId != null) realizedByPositionId[r.refId] = amt;
  }

  let totalRealized = 0;
  for (const v of Object.values(realizedByToken)) totalRealized += v;

  const positions = [];

  for (const r of openRows || []) {
    const lots = Number(r.lots) || 0;
    const lotSize = Number(r.lotSize) || 1;
    const avgPrice = Number(r.avgPrice) || 0;
    const qty = lots * lotSize;
    const ltpNum = getOptionPositionMarkPrice(r);
    const tok = String(r.instrumentToken || '').trim();
    const realizedToday = realizedByToken[tok] || 0;
    const unrealized = unrealizedOptionPnl(r, ltpNum);
    const dayPnl = unrealized != null ? realizedToday + unrealized : realizedToday || null;
    const gttLotsForPos = gttByToken[tok] ?? 0;

    positions.push({
      id: r.id,
      instrumentToken: r.instrumentToken,
      displayName: r.displayName,
      optionInstrumentId: r.optionInstrumentId,
      strikeId: r.strikeId,
      strikePrice: r.strikePrice,
      optionType: r.optionType,
      side: r.side,
      lots,
      lotSize,
      quantity: r.side === 'SELL' ? -qty : qty,
      avgPrice,
      brokerage: Number(r.brokerage) || 0,
      ltp: ltpNum,
      pnl: dayPnl,
      openPnl: unrealized,
      realizedToday,
      gttLots: gttLotsForPos,
      isClosed: false,
      productType: r.productType || 'intraday',
      productTag: productTypeToTag(r.productType || 'intraday', 'option'),
      createdAt: r.createdAt,
      lastAddedAt: r.lastAddedAt,
      isMcx: !!r.isMcx,
      isFuture: !!r.isFuture,
      leverageIntraday: r.leverageIntraday != null ? Number(r.leverageIntraday) : null,
      leverageCarry: r.leverageCarry != null ? Number(r.leverageCarry) : null,
      spreadDeviation: r.spreadDeviation != null ? Number(r.spreadDeviation) : 0,
    });
  }

  for (const r of closedRows || []) {
    const closedPnl = realizedByPositionId[r.id] ?? null;
    const lots = Number(r.lots) || 0;
    const lotSize = Number(r.lotSize) || 1;
    const qty = lots * lotSize;
    positions.push({
      id: `closed-${r.id}`,
      positionId: r.id,
      instrumentToken: r.instrumentToken,
      displayName: r.displayName,
      optionInstrumentId: r.optionInstrumentId,
      strikeId: r.strikeId,
      strikePrice: r.strikePrice,
      optionType: r.optionType,
      side: r.side,
      lots,
      lotSize,
      quantity: r.side === 'SELL' ? -qty : qty,
      avgPrice: Number(r.avgPrice) || 0,
      brokerage: Number(r.brokerage) || 0,
      ltp: null,
      pnl: closedPnl,
      openPnl: null,
      realizedToday: closedPnl,
      gttLots: 0,
      isClosed: true,
      productTag: productTypeToTag('carry', 'option'),
      closedAt: r.updatedAt,
    });
  }

  let totalUnrealized = 0;
  for (const p of positions) {
    if (!p.isClosed && p.openPnl != null) totalUnrealized += p.openPnl;
  }

  return {
    positions,
    totalPnl: totalRealized + totalUnrealized,
  };
}

export async function buildDayHoldings(userId, openHoldings) {
  const placeholders = STOCK_REALIZED_TYPES.map(() => '?').join(', ');
  const [realizedRows, closedRows] = await Promise.all([
    query(
      `SELECT tl.amount, tl.ref_id AS refId, sp.instrument_id AS instrumentId,
              i.name, i.instrument_token AS instrumentToken, sp.quantity, sp.avg_price AS avgPrice
       FROM transaction_log tl
       INNER JOIN stock_positions sp ON tl.ref_type = 'stock_position' AND tl.ref_id = sp.id
       INNER JOIN instruments i ON i.id = sp.instrument_id
       WHERE tl.user_id = ? AND tl.type IN (${placeholders})
         AND ${IST_DATE('tl.created_at')} = ${IST_TODAY}`,
      [userId, ...STOCK_REALIZED_TYPES]
    ),
    query(
      `SELECT sp.id, sp.instrument_id AS instrumentId, i.name, i.instrument_token AS instrumentToken,
              sp.quantity, sp.avg_price AS avgPrice, sp.updated_at AS updatedAt
       FROM stock_positions sp
       JOIN instruments i ON i.id = sp.instrument_id
       WHERE sp.user_id = ? AND sp.status = 'closed' AND sp.quantity = 0
         AND ${IST_DATE('sp.updated_at')} = ${IST_TODAY}
       ORDER BY sp.updated_at DESC`,
      [userId]
    ),
  ]);

  const realizedByToken = {};
  const realizedByPositionId = {};
  for (const r of realizedRows || []) {
    const tok = String(r.instrumentToken || '').trim();
    const amt = Number(r.amount) || 0;
    if (tok) realizedByToken[tok] = (realizedByToken[tok] || 0) + amt;
    if (r.refId != null) realizedByPositionId[r.refId] = amt;
  }

  let totalRealized = 0;
  for (const v of Object.values(realizedByToken)) totalRealized += v;

  const holdings = [];

  for (const h of openHoldings || []) {
    const qty = Number(h.quantity) || 0;
    const avg = Number(h.avgPrice) || 0;
    const ltpNum = getPositionMarkPrice(h.instrumentToken, h.spreadDeviation ?? 0, h.side || 'BUY');
    const tok = String(h.instrumentToken || '').trim();
    const realizedToday = realizedByToken[tok] || 0;
    const unrealized = unrealizedStockPnl(h, ltpNum);
    const dayPnl = unrealized != null ? realizedToday + unrealized : realizedToday || null;

    holdings.push({
      positionId: h.positionId,
      instrumentId: h.instrumentId,
      name: h.name,
      instrumentToken: h.instrumentToken,
      quantity: qty,
      avgPrice: avg,
      ltp: ltpNum,
      pnl: dayPnl,
      openPnl: unrealized,
      realizedToday,
      isClosed: false,
      productType: h.productType || 'intraday',
      productTag: productTypeToTag(h.productType || 'intraday', 'stock'),
      createdAt: h.createdAt,
      lastAddedAt: h.lastAddedAt,
    });
  }

  for (const r of closedRows || []) {
    const closedPnl = realizedByPositionId[r.id] ?? null;
    holdings.push({
      instrumentId: r.instrumentId,
      name: r.name,
      instrumentToken: r.instrumentToken,
      quantity: Number(r.quantity) || 0,
      avgPrice: Number(r.avgPrice) || 0,
      ltp: null,
      pnl: closedPnl,
      openPnl: null,
      realizedToday: closedPnl,
      isClosed: true,
      productTag: productTypeToTag('carry', 'stock'),
      closedAt: r.updatedAt,
    });
  }

  let totalUnrealized = 0;
  for (const h of holdings) {
    if (!h.isClosed && h.openPnl != null) totalUnrealized += h.openPnl;
  }

  return {
    holdings,
    totalPnl: totalRealized + totalUnrealized,
  };
}

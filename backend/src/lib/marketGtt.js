/**
 * Unified limit / SL / TP orders for non-option markets:
 * crypto, forex, comex, indices, stocks, us_stocks.
 */
import { query, getConnection } from '../db/index.js';
import { getExecutablePrice as getIndianExecPrice } from '../tickEngine.js';
import { getCryptoSpreadPrice } from '../cryptoTickEngine.js';
import { getInternationalSpreadPrice } from './internationalPosition.js';
import { getSpreadAwarePrice } from './spreadMarketPrice.js';
import {
  executablePriceLabelLower,
  isLtpTradingModeCached,
  priceUnavailableError,
} from './tradingPriceMode.js';
import { toLtpToken } from './internationalSymbol.js';
import { normalizePriceToken } from './priceUpdateBus.js';
import {
  executeMarketBuy,
  executeMarketSell,
  closeInternationalPosition,
  getMarketInstrument,
  segmentForMarket,
} from './internationalPosition.js';
import { closeCryptoPosition } from './cryptoPosition.js';
import {
  closeStockLong,
  closeStockShort,
  closeUsStockLong,
  closeUsStockShort,
  executeIndianStockBuy,
  executeIndianStockSell,
  executeUsStockBuy,
  executeUsStockSell,
} from './stockPosition.js';
import {
  computeBuyMarginRequirement,
  assertMarginAvailableForTrade,
} from './leverage.js';
import { calculateOptionTransactionCharges, calculateStockTransactionCharges, deductTradeCharges } from './tradingTaxes.js';
import { isPaperMode, tradingBalanceColumn } from './paperTrading.js';
import { assertPolicySlTpAllowed } from './tradingPolicy.js';
import { assertValidLots, snapLotsToStep, resolveMinOpenLots } from './lotStep.js';
import { assertLimitGttEnabled } from './limitGttAccess.js';
import {
  isGttOpenLongBuy,
  isGttOpenShortSell,
  isGttCoverShortExit,
  isGttLongExit,
  computeMarketOpenGttRequirement,
  assertGttModifyMargin,
} from './gttMargin.js';

const SUPPORTED = new Set(['crypto', 'forex', 'comex', 'indices', 'stocks', 'us_stocks']);

export function normalizeMarketGtt(market) {
  const m = String(market || '').toLowerCase();
  if (m === 'us_stock') return 'us_stocks';
  return m;
}

export function isSupportedMarketGtt(market) {
  return SUPPORTED.has(normalizeMarketGtt(market));
}

/** Ensure SL/TP exit orders can be placed (position close allowed for this market). */
export async function assertGttExitMarketOpen(market, userId, positionId) {
  const m = normalizeMarketGtt(market);
  const pid = Number(positionId);
  if (!Number.isFinite(pid) || pid <= 0) {
    throw Object.assign(new Error('positionId is required'), { status: 400 });
  }

  let inst = null;
  if (m === 'crypto') {
    const rows = await query(
      `SELECT id FROM crypto_positions WHERE id = ? AND user_id = ? AND status = 'open' LIMIT 1`,
      [pid, userId]
    );
    if (!rows?.length) throw Object.assign(new Error('Position not found'), { status: 404 });
  } else if (m === 'stocks') {
    const rows = await query(
      `SELECT id, instrument_id AS instrumentId FROM stock_positions
       WHERE id = ? AND user_id = ? AND status = 'open' LIMIT 1`,
      [pid, userId]
    );
    if (!rows?.length) throw Object.assign(new Error('Position not found'), { status: 404 });
    inst = await resolveInstrument(m, rows[0].instrumentId);
  } else if (m === 'us_stocks') {
    const rows = await query(
      `SELECT id, us_stock_instrument_id AS instrumentId FROM us_stock_positions
       WHERE id = ? AND user_id = ? AND status = 'open' LIMIT 1`,
      [pid, userId]
    );
    if (!rows?.length) throw Object.assign(new Error('Position not found'), { status: 404 });
    inst = await resolveInstrument(m, rows[0].instrumentId);
  } else if (m === 'forex' || m === 'comex' || m === 'indices') {
    const rows = await query(
      `SELECT instrument_id AS instrumentId, market FROM international_positions
       WHERE id = ? AND user_id = ? AND status = 'open' LIMIT 1`,
      [pid, userId]
    );
    if (!rows?.length) throw Object.assign(new Error('Position not found'), { status: 404 });
    inst = await resolveInstrument(rows[0].market || m, rows[0].instrumentId);
  } else {
    throw Object.assign(new Error('Unsupported market for SL/TP orders'), { status: 400 });
  }

  const { assertMarketGttExecutionAllowed, checkMarketAccessForInstrument } = await import('./instrumentMarketHours.js');
  const { checkMarketAccess, normalizeMarketKey } = await import('./marketStatus.js');
  const allowed = await assertMarketGttExecutionAllowed(m, inst, true);
  if (!allowed) {
    const seg = normalizeMarketKey(m);
    const detail = (seg === 'equity' || seg === 'mcx' || seg === 'crypto')
      ? await checkMarketAccess(seg, 'close')
      : await checkMarketAccessForInstrument(seg, inst, 'close');
    throw Object.assign(new Error(detail.message || 'Market is closed.'), { status: 400 });
  }
}

async function resolveInstrument(market, instrumentId) {
  const m = normalizeMarketGtt(market);
  if (m === 'stocks' || m === 'us_stocks') {
    const { query: q } = await import('../db/index.js');
    if (m === 'us_stocks') {
      const rows = await q(
        `SELECT id, name, symbol, min_lots AS minLots, lot_size AS lotSize,
                spread_deviation AS spreadDeviation,
                use_custom_hours AS useCustomHours, market_start AS marketStart,
                market_end AS marketEnd, new_trade_cutoff AS newTradeCutoff
         FROM us_stocks_instruments WHERE id = ? AND is_active = 1 LIMIT 1`,
        [instrumentId]
      );
      const r = rows?.[0];
      if (!r) return null;
      return {
        id: r.id,
        name: r.name,
        symbol: r.symbol,
        lotSize: Number(r.lotSize) || 1,
        minLots: Number(r.minLots) || 1,
        instrumentToken: toLtpToken('stocks', r.symbol),
        spreadDeviation: Number(r.spreadDeviation) || 0,
        useCustomHours: r.useCustomHours,
        marketStart: r.marketStart,
        marketEnd: r.marketEnd,
        newTradeCutoff: r.newTradeCutoff,
      };
    }
    const rows = await q(
      `SELECT id, name, name AS symbol, instrument_token AS instrumentToken,
              min_qty AS minLots, spread_deviation AS spreadDeviation
       FROM instruments WHERE id = ? AND is_active = 1 LIMIT 1`,
      [instrumentId]
    );
    const r = rows?.[0];
    if (!r) return null;
    return {
      id: r.id,
      name: r.name || r.symbol,
      symbol: r.symbol,
      lotSize: 1,
      minLots: Math.max(1, Number(r.minLots) || 1),
      instrumentToken: String(r.instrumentToken),
      spreadDeviation: Number(r.spreadDeviation) || 0,
    };
  }
  return getMarketInstrument(m, instrumentId);
}

function liveExecPrice(market, inst, side) {
  const m = normalizeMarketGtt(market);
  if (m === 'crypto') {
    return inst?.symbol ? getCryptoSpreadPrice(inst.symbol, inst.spreadDeviation ?? 0, side) : null;
  }
  if (m === 'forex' || m === 'comex' || m === 'indices') {
    const token = toLtpToken(m, inst.symbol);
    return getInternationalSpreadPrice(token, inst.spreadDeviation ?? 0, side);
  }
  // stocks / us_stocks — prefer spread/LTP-mode helper so trading_price_mode applies
  const token = inst.instrumentToken;
  if (isLtpTradingModeCached() || Number(inst.spreadDeviation) > 0) {
    const spreadPx = getSpreadAwarePrice(token, inst.spreadDeviation ?? 0, side);
    if (spreadPx != null) return Number(spreadPx);
  }
  const px = getIndianExecPrice(token, side);
  if (px != null) return Number(px);
  // US may use synthetic LSE/twelvedata tokens
  return getInternationalSpreadPrice(token, inst.spreadDeviation ?? 0, side);
}

function segmentOf(market) {
  const m = normalizeMarketGtt(market);
  if (m === 'crypto') return 'crypto';
  if (m === 'us_stocks') return 'us_stocks';
  if (m === 'stocks') return 'stocks';
  return segmentForMarket(m);
}

export async function placeMarketBuyGtt({
  userId,
  market,
  instrumentId,
  lots,
  triggerPrice,
}) {
  const m = normalizeMarketGtt(market);
  if (!isSupportedMarketGtt(m)) {
    throw Object.assign(new Error('Unsupported market for limit orders'), { status: 400 });
  }
  const inst = await resolveInstrument(m, instrumentId);
  if (!inst) throw Object.assign(new Error('Invalid or inactive instrument'), { status: 400 });

  const lotSize = Number(inst.lotSize) || (m === 'crypto' ? 0.001 : 1);
  let lotsNum;
  try {
    const minLots = resolveMinOpenLots(inst.minLots);
    lotsNum = assertValidLots(lots, { min: minLots });
  } catch (e) {
    throw Object.assign(new Error(e.message), { status: e.status || 400 });
  }
  const trigger = Number(triggerPrice);
  if (!(trigger > 0) || !Number.isFinite(trigger)) {
    throw Object.assign(new Error('triggerPrice must be a positive number'), { status: 400 });
  }

  const ask = liveExecPrice(m, inst, 'BUY');
  if (ask == null || !(Number(ask) > 0)) {
    throw Object.assign(new Error(priceUnavailableError('BUY')), { status: 400 });
  }
  if (trigger >= Number(ask)) {
    const ref = executablePriceLabelLower('BUY');
    throw Object.assign(
      new Error(`Trigger price must be lower than current ${ref} for buy limit orders.`),
      { status: 400, ask: Number(ask), ltp: Number(ask) }
    );
  }

  const segment = segmentOf(m);
  const turnover = lotsNum * lotSize * trigger;
  const charges = m === 'stocks' || m === 'us_stocks'
    ? await calculateStockTransactionCharges(turnover, 'buy', { userId, segment })
    : await calculateOptionTransactionCharges(turnover, 'buy', { userId, segment });
  const { marginPortion, totalRequired } = await computeBuyMarginRequirement({
    grossExposure: turnover,
    segment,
    userId,
    charges: charges.total,
    instrument: inst,
  });

  const conn = await getConnection();
  try {
    await conn.beginTransaction();
    await assertLimitGttEnabled(userId, conn, { lock: true });
    const paper = await isPaperMode();
    const balCol = tradingBalanceColumn(paper);
    const [users] = await conn.execute(`SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`, [userId]);
    if (!users?.[0]) {
      await conn.rollback();
      throw Object.assign(new Error('User not found'), { status: 404 });
    }
    await assertMarginAvailableForTrade(conn, userId, {
      marginRequired: marginPortion,
      charges: charges.total,
      mainBalance: Number(users[0].balance),
      deductBonus: false,
    });

    const token = m === 'crypto'
      ? `crypto:${inst.symbol}`
      : (inst.instrumentToken || toLtpToken(m, inst.symbol));

    const [ins] = await conn.execute(
      `INSERT INTO market_gtt_orders
        (user_id, market, instrument_id, position_id, position_side, instrument_token, display_name, symbol, side,
         trigger_price, lots, lot_size, brokerage, total_amount, status)
       VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, 'BUY', ?, ?, ?, ?, ?, 'pending')`,
      [
        userId,
        m,
        inst.id,
        String(token).slice(0, 64),
        String(inst.name || inst.symbol).slice(0, 255),
        inst.symbol || null,
        trigger,
        lotsNum,
        lotSize,
        charges.brokerage || 0,
        totalRequired,
      ]
    );
    await conn.commit();
    return {
      id: ins.insertId,
      side: 'BUY',
      triggerPrice: trigger,
      lots: lotsNum,
      lotSize,
      totalAmount: totalRequired,
      market: m,
      status: 'pending',
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Limit sell to OPEN a short (no position_id).
 */
export async function placeMarketOpenSellGtt({
  userId,
  market,
  instrumentId,
  lots,
  triggerPrice,
}) {
  const m = normalizeMarketGtt(market);
  if (!isSupportedMarketGtt(m)) {
    throw Object.assign(new Error('Unsupported market for limit orders'), { status: 400 });
  }
  const inst = await resolveInstrument(m, instrumentId);
  if (!inst) throw Object.assign(new Error('Invalid or inactive instrument'), { status: 400 });

  const lotSize = Number(inst.lotSize) || (m === 'crypto' ? 0.001 : 1);
  let lotsNum;
  try {
    const minLots = resolveMinOpenLots(inst.minLots);
    lotsNum = assertValidLots(lots, { min: minLots });
  } catch (e) {
    throw Object.assign(new Error(e.message), { status: e.status || 400 });
  }
  const trigger = Number(triggerPrice);
  if (!(trigger > 0) || !Number.isFinite(trigger)) {
    throw Object.assign(new Error('triggerPrice must be a positive number'), { status: 400 });
  }

  const bid = liveExecPrice(m, inst, 'SELL');
  if (bid == null || !(Number(bid) > 0)) {
    throw Object.assign(new Error(priceUnavailableError('SELL')), { status: 400 });
  }
  if (trigger <= Number(bid)) {
    const ref = executablePriceLabelLower('SELL');
    throw Object.assign(
      new Error(`Trigger price must be higher than current ${ref} for sell limit orders.`),
      { status: 400, bid: Number(bid), ltp: Number(bid) }
    );
  }

  const segment = segmentOf(m);
  const turnover = lotsNum * lotSize * trigger;
  const charges = m === 'stocks' || m === 'us_stocks'
    ? await calculateStockTransactionCharges(turnover, 'sell', { userId, segment })
    : await calculateOptionTransactionCharges(turnover, 'sell', { userId, segment });
  const { marginPortion, totalRequired } = await computeBuyMarginRequirement({
    grossExposure: turnover,
    segment,
    userId,
    charges: charges.total,
    instrument: inst,
  });

  const conn = await getConnection();
  try {
    await conn.beginTransaction();
    await assertLimitGttEnabled(userId, conn, { lock: true });
    const paper = await isPaperMode();
    const balCol = tradingBalanceColumn(paper);
    const [users] = await conn.execute(`SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`, [userId]);
    if (!users?.[0]) {
      await conn.rollback();
      throw Object.assign(new Error('User not found'), { status: 404 });
    }
    await assertMarginAvailableForTrade(conn, userId, {
      marginRequired: marginPortion,
      charges: charges.total,
      mainBalance: Number(users[0].balance),
      deductBonus: false,
    });

    const token = m === 'crypto'
      ? `crypto:${inst.symbol}`
      : (inst.instrumentToken || toLtpToken(m, inst.symbol));

    const [ins] = await conn.execute(
      `INSERT INTO market_gtt_orders
        (user_id, market, instrument_id, position_id, position_side, instrument_token, display_name, symbol, side,
         trigger_price, stop_loss_price, lots, lot_size, brokerage, total_amount, status)
       VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, 'SELL', ?, NULL, ?, ?, ?, ?, 'pending')`,
      [
        userId,
        m,
        inst.id,
        String(token).slice(0, 64),
        String(inst.name || inst.symbol).slice(0, 255),
        inst.symbol || null,
        trigger,
        lotsNum,
        lotSize,
        charges.brokerage || 0,
        totalRequired,
      ]
    );
    await conn.commit();
    return {
      id: ins.insertId,
      side: 'SELL',
      triggerPrice: trigger,
      lots: lotsNum,
      lotSize,
      totalAmount: totalRequired,
      market: m,
      status: 'pending',
      source: 'market',
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Exit SL/TP for a long (SELL gtt) or short (BUY gtt cover).
 */
export async function placeMarketSellGtt({
  userId,
  market,
  positionId,
  lots,
  triggerPrice,
  stopLossPrice,
}) {
  const m = normalizeMarketGtt(market);
  if (!isSupportedMarketGtt(m)) {
    throw Object.assign(new Error('Unsupported market for SL/TP orders'), { status: 400 });
  }

  const trigger = triggerPrice != null && triggerPrice !== '' ? Number(triggerPrice) : null;
  const stopLoss = stopLossPrice != null && stopLossPrice !== '' ? Number(stopLossPrice) : null;
  const hasTp = trigger != null && Number.isFinite(trigger) && trigger > 0;
  const hasSl = stopLoss != null && Number.isFinite(stopLoss) && stopLoss > 0;
  if (!hasTp && !hasSl) {
    throw Object.assign(new Error('Provide take-profit and/or stop-loss price'), { status: 400 });
  }

  let pos;
  let inst;
  let availableLots;
  let lotSize;
  let displayName;
  let instrumentToken;
  let instrumentId;
  let openedAt;
  let positionSide;

  if (m === 'crypto' || m === 'forex' || m === 'comex' || m === 'indices') {
    const table = m === 'crypto' ? 'crypto_positions' : 'international_positions';
    const rows = await query(
      `SELECT id, user_id, instrument_token, display_name, lots, lot_size, side, avg_price,
              ${m === 'crypto' ? 'crypto_instrument_id AS instrumentId' : 'instrument_id AS instrumentId, market'},
              created_at AS createdAt
       FROM ${table} WHERE id = ? AND user_id = ? AND status = 'open' LIMIT 1`,
      [positionId, userId]
    );
    pos = rows?.[0];
    if (!pos) throw Object.assign(new Error('Position not found'), { status: 404 });
    positionSide = String(pos.side || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
    availableLots = Number(pos.lots) || 0;
    lotSize = Number(pos.lot_size) || 1;
    displayName = pos.display_name;
    instrumentToken = pos.instrument_token;
    instrumentId = pos.instrumentId;
    openedAt = pos.createdAt;
    inst = await resolveInstrument(m, instrumentId);
  } else {
    const table = m === 'us_stocks' ? 'us_stock_positions' : 'stock_positions';
    const idCol = m === 'us_stocks' ? 'us_stock_instrument_id' : 'instrument_id';
    const rows = await query(
      `SELECT id, user_id, quantity, avg_price, side, ${idCol} AS instrumentId, created_at AS createdAt,
              margin_used AS marginUsed
       FROM ${table} WHERE id = ? AND user_id = ? AND status = 'open' LIMIT 1`,
      [positionId, userId]
    );
    pos = rows?.[0];
    if (!pos) throw Object.assign(new Error('Position not found'), { status: 404 });
    positionSide = String(pos.side || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
    availableLots = Math.abs(Number(pos.quantity) || 0);
    lotSize = 1;
    instrumentId = pos.instrumentId;
    inst = await resolveInstrument(m, instrumentId);
    displayName = inst?.name || 'Stock';
    instrumentToken = inst?.instrumentToken;
    openedAt = pos.createdAt;
  }

  let lotsNum;
  try {
    lotsNum = assertValidLots(lots, { min: 0.1 });
  } catch (e) {
    throw Object.assign(new Error(e.message), { status: e.status || 400 });
  }
  const tok = String(instrumentToken || '').slice(0, 64);
  const gttSide = positionSide === 'BUY' ? 'SELL' : 'BUY';
  const pendingRows = await query(
    `SELECT COALESCE(SUM(lots), 0) AS gttLots FROM market_gtt_orders
     WHERE user_id = ? AND instrument_token = ? AND status = 'pending'
       AND side = ? AND (position_id = ? OR (position_id IS NULL AND position_side IS NULL))`,
    [userId, tok, gttSide, positionId]
  );
  const locked = Number(pendingRows?.[0]?.gttLots) || 0;
  // Also count any exit gtts for this token+side
  const pendingExit = await query(
    `SELECT COALESCE(SUM(lots), 0) AS gttLots FROM market_gtt_orders
     WHERE user_id = ? AND instrument_token = ? AND status = 'pending' AND side = ? AND position_id IS NOT NULL`,
    [userId, tok, gttSide]
  );
  const lockedExit = Number(pendingExit?.[0]?.gttLots) || 0;
  const freeLots = availableLots - lockedExit;
  if (lotsNum > freeLots + 1e-9) {
    throw Object.assign(
      new Error(`Cannot place order for more than ${Math.max(0, freeLots)} available (rest locked in pending SL/TP)`),
      { status: 400 }
    );
  }

  const avgPx = Number(pos.avg_price || pos.avgPrice || 0);
  let unrealizedPnl = 0;

  if (positionSide === 'BUY') {
    const bid = liveExecPrice(m, inst, 'SELL');
    if (bid == null || !(Number(bid) > 0)) {
      throw Object.assign(new Error(priceUnavailableError('SELL')), { status: 400 });
    }
    const bidNum = Number(bid);
    const bidRef = executablePriceLabelLower('SELL');
    if (hasTp && trigger <= bidNum) {
      throw Object.assign(new Error(`Take-profit must be higher than current ${bidRef}`), { status: 400, bid: bidNum, ltp: bidNum });
    }
    if (hasSl && stopLoss >= bidNum) {
      throw Object.assign(new Error(`Stop-loss must be lower than current ${bidRef}`), { status: 400, bid: bidNum, ltp: bidNum });
    }
    unrealizedPnl = (bidNum - avgPx) * lotsNum * lotSize;
  } else {
    const ask = liveExecPrice(m, inst, 'BUY');
    if (ask == null || !(Number(ask) > 0)) {
      throw Object.assign(new Error(priceUnavailableError('BUY')), { status: 400 });
    }
    const askNum = Number(ask);
    const askRef = executablePriceLabelLower('BUY');
    if (hasTp && trigger >= askNum) {
      throw Object.assign(new Error(`Take-profit must be lower than current ${askRef} for short exits`), { status: 400, ask: askNum, ltp: askNum });
    }
    if (hasSl && stopLoss <= askNum) {
      throw Object.assign(new Error(`Stop-loss must be higher than current ${askRef} for short exits`), { status: 400, ask: askNum, ltp: askNum });
    }
    unrealizedPnl = (avgPx - askNum) * lotsNum * lotSize;
  }

  await assertPolicySlTpAllowed({ userId, openedAt, unrealizedPnl });

  const conn = await getConnection();
  let ins;
  try {
    await conn.beginTransaction();
    await assertLimitGttEnabled(userId, conn, { lock: true });
    [ins] = await conn.execute(
      `INSERT INTO market_gtt_orders
        (user_id, market, instrument_id, position_id, position_side, instrument_token, display_name, symbol, side,
         trigger_price, stop_loss_price, lots, lot_size, brokerage, total_amount, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'pending')`,
      [
        userId,
        m,
        instrumentId,
        positionId,
        positionSide,
        tok,
        String(displayName || '').slice(0, 255),
        inst?.symbol || null,
        gttSide,
        hasTp ? trigger : null,
        hasSl ? stopLoss : null,
        lotsNum,
        lotSize,
      ]
    );
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  return {
    id: ins.insertId,
    side: gttSide,
    positionSide,
    triggerPrice: hasTp ? trigger : null,
    stopLossPrice: hasSl ? stopLoss : null,
    lots: lotsNum,
    market: m,
    status: 'pending',
    source: 'market',
  };
}

async function executeBuyMarketGtt(conn, gtt, execPrice, reason = 'open') {
  const m = normalizeMarketGtt(gtt.market);
  const userId = gtt.user_id;
  const lotsNum = Number(gtt.lots);
  const priceNum = Number(execPrice);
  const posSide = String(gtt.position_side || '').toUpperCase();
  const title = reason === 'sl' ? 'Stop Loss Executed' : reason === 'tp' ? 'Take Profit Executed' : 'Limit Order Executed (Buy)';

  // Cover short exit
  if (gtt.position_id && posSide === 'SELL') {
    if (m === 'crypto') {
      await closeCryptoPosition(conn, {
        positionId: gtt.position_id,
        userId,
        lots: lotsNum,
        price: priceNum,
        policyMode: 'sl_tp',
        adminNote: ` ${title}.`,
      });
      return;
    }
    if (m === 'forex' || m === 'comex' || m === 'indices') {
      await closeInternationalPosition(conn, {
        positionId: gtt.position_id,
        userId,
        lots: lotsNum,
        price: priceNum,
        segment: segmentForMarket(m),
        policyMode: 'sl_tp',
      });
      return;
    }
    if (m === 'stocks') {
      const [posRows] = await conn.execute(
        `SELECT id, quantity, avg_price AS avgPrice, margin_used AS marginUsed,
                created_at AS createdAt, last_added_at AS lastAddedAt
         FROM stock_positions WHERE id = ? AND user_id = ? AND status = 'open' LIMIT 1 FOR UPDATE`,
        [gtt.position_id, userId]
      );
      if (!posRows?.length) throw new Error('Short position not found for GTT cover');
      const pos = posRows[0];
      const shortQty = Math.abs(Number(pos.quantity) || 0);
      const closeQty = Math.min(lotsNum * (Number(gtt.lot_size) || 1), shortQty);
      const paper = await isPaperMode();
      const [users] = await conn.execute('SELECT * FROM users WHERE id = ? FOR UPDATE', [userId]);
      const { policyHoldOpenedAt } = await import('./tradingPolicy.js');
      await closeStockShort(conn, {
        userId,
        user: users[0],
        positionId: pos.id,
        instrumentName: gtt.display_name,
        availableQty: shortQty,
        avgPrice: Number(pos.avgPrice) || 0,
        positionMarginUsed: Number(pos.marginUsed) || 0,
        closeQty,
        prc: priceNum,
        paper,
        policyMode: 'sl_tp',
        policyHoldAt: policyHoldOpenedAt(pos),
      });
      return;
    }
    const [posRows] = await conn.execute(
      `SELECT id, quantity, avg_price AS avgPrice, margin_used AS marginUsed, created_at AS createdAt,
              last_added_at AS lastAddedAt
       FROM us_stock_positions WHERE id = ? AND user_id = ? AND status = 'open' LIMIT 1 FOR UPDATE`,
      [gtt.position_id, userId]
    );
    if (!posRows?.length) throw new Error('Short position not found for GTT cover');
    const pos = posRows[0];
    const shortQty = Math.abs(Number(pos.quantity) || 0);
    const closeQty = Math.min(lotsNum * (Number(gtt.lot_size) || 1), shortQty);
    const [users] = await conn.execute('SELECT * FROM users WHERE id = ? FOR UPDATE', [userId]);
    await closeUsStockShort(conn, {
      userId,
      user: users[0],
      positionId: pos.id,
      instrumentName: gtt.display_name,
      availableQty: shortQty,
      avgPrice: Number(pos.avgPrice) || 0,
      positionMarginUsed: Number(pos.marginUsed) || 0,
      closeQty,
      prc: priceNum,
      policyMode: 'sl_tp',
      createdAt: pos.createdAt,
      lastAddedAt: pos.lastAddedAt,
    });
    return;
  }

  // Open long
  if (m === 'crypto' || m === 'forex' || m === 'comex' || m === 'indices') {
    await executeMarketBuy(conn, {
      userId,
      market: m,
      instrumentId: gtt.instrument_id,
      lots: lotsNum,
      price: priceNum,
    });
    return;
  }
  if (m === 'stocks' || m === 'us_stocks') {
    const inst = await resolveInstrument(m, gtt.instrument_id);
    const qty = lotsNum * (Number(gtt.lot_size) || 1);
    const logMeta = {
      title,
      description: `Limit buy ${qty} of ${gtt.display_name || inst?.name || ''} @ ${priceNum}`,
    };
    if (m === 'us_stocks') {
      await executeUsStockBuy(conn, {
        userId,
        usStockInstrumentId: gtt.instrument_id,
        quantity: qty,
        price: priceNum,
        instrumentName: gtt.display_name || inst?.name || 'US Stock',
        logMeta,
      });
    } else {
      await executeIndianStockBuy(conn, {
        userId,
        instrumentId: gtt.instrument_id,
        quantity: qty,
        price: priceNum,
        instrumentName: gtt.display_name || inst?.name || 'Stock',
        logMeta,
      });
    }
  }
}

async function executeSellMarketGtt(conn, gtt, execPrice, reason) {
  const m = normalizeMarketGtt(gtt.market);
  const userId = gtt.user_id;
  const lotsNum = Number(gtt.lots);
  const priceNum = Number(execPrice);
  const title = reason === 'sl' ? 'Stop Loss Executed' : reason === 'tp' ? 'Take Profit Executed' : 'Limit Order Executed (Sell)';

  // Open short (no position linked)
  if (!gtt.position_id) {
    if (m === 'crypto' || m === 'forex' || m === 'comex' || m === 'indices') {
      await executeMarketSell(conn, {
        userId,
        market: m,
        instrumentId: gtt.instrument_id,
        lots: lotsNum,
        price: priceNum,
      });
      return;
    }
    const qty = lotsNum * (Number(gtt.lot_size) || 1);
    if (m === 'stocks') {
      await executeIndianStockSell(conn, {
        userId,
        instrumentId: gtt.instrument_id,
        quantity: qty,
        price: priceNum,
        instrumentName: gtt.display_name || 'Stock',
      });
      return;
    }
    await executeUsStockSell(conn, {
      userId,
      usStockInstrumentId: gtt.instrument_id,
      quantity: qty,
      price: priceNum,
      instrumentName: gtt.display_name || 'US Stock',
      skipPolicyCheck: true,

    });
    return;
  }

  // Exit long
  if (m === 'crypto') {
    const [posRows] = await conn.execute(
      `SELECT id FROM crypto_positions
       WHERE user_id = ? AND instrument_token = ? AND side = 'BUY' AND status = 'open' LIMIT 1`,
      [userId, gtt.instrument_token]
    );
    if (!posRows?.length) throw new Error('Position not found for GTT sell');
    await closeCryptoPosition(conn, {
      positionId: posRows[0].id,
      userId,
      lots: lotsNum,
      price: priceNum,
      policyMode: 'sl_tp',
      adminNote: ` ${title}.`,
    });
  } else if (m === 'forex' || m === 'comex' || m === 'indices') {
    const [posRows] = await conn.execute(
      `SELECT id FROM international_positions
       WHERE user_id = ? AND instrument_token = ? AND side = 'BUY' AND status = 'open' LIMIT 1`,
      [userId, gtt.instrument_token]
    );
    if (!posRows?.length) throw new Error('Position not found for GTT sell');
    await closeInternationalPosition(conn, {
      positionId: posRows[0].id,
      userId,
      lots: lotsNum,
      price: priceNum,
      segment: segmentForMarket(m),
      policyMode: 'sl_tp',
    });
  } else if (m === 'stocks') {
    const [posRows] = await conn.execute(
      `SELECT id, quantity, avg_price AS avgPrice, margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed,
              created_at AS createdAt, last_added_at AS lastAddedAt
       FROM stock_positions
       WHERE user_id = ? AND instrument_id = ? AND status = 'open' AND side = 'BUY' LIMIT 1 FOR UPDATE`,
      [userId, gtt.instrument_id]
    );
    if (!posRows?.length) throw new Error('Position not found for GTT sell');
    const pos = posRows[0];
    const longQty = Number(pos.quantity) || 0;
    const closeQty = Math.min(lotsNum * (Number(gtt.lot_size) || 1), longQty);
    const paper = await isPaperMode();
    const [users] = await conn.execute('SELECT * FROM users WHERE id = ? FOR UPDATE', [userId]);
    const { policyHoldOpenedAt } = await import('./tradingPolicy.js');
    await closeStockLong(conn, {
      userId,
      user: users[0],
      positionId: pos.id,
      instrumentName: gtt.display_name,
      availableQty: longQty,
      avgPrice: Number(pos.avgPrice) || 0,
      positionMarginUsed: Number(pos.marginUsed) || 0,
      positionBonusMarginUsed: Number(pos.bonusMarginUsed) || 0,
      closeQty,
      prc: priceNum,
      paper,
      policyMode: 'sl_tp',
      policyHoldAt: policyHoldOpenedAt(pos),
    });
  } else {
    // us_stocks — soft margin via shared closer (charges + monthly PnL)
    const [posRows] = await conn.execute(
      `SELECT id, quantity, avg_price AS avgPrice, margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed, side,
              created_at AS createdAt, last_added_at AS lastAddedAt
       FROM us_stock_positions
       WHERE user_id = ? AND us_stock_instrument_id = ? AND status = 'open' AND side = 'BUY' LIMIT 1 FOR UPDATE`,
      [userId, gtt.instrument_id]
    );
    if (!posRows?.length) throw new Error('Position not found for GTT sell');
    const pos = posRows[0];
    const longQty = Number(pos.quantity) || 0;
    const closeQty = Math.min(lotsNum * (Number(gtt.lot_size) || 1), longQty);
    const [users] = await conn.execute('SELECT * FROM users WHERE id = ? FOR UPDATE', [userId]);
    await closeUsStockLong(conn, {
      userId,
      user: users[0],
      positionId: pos.id,
      instrumentName: gtt.display_name,
      availableQty: longQty,
      avgPrice: Number(pos.avgPrice) || 0,
      positionMarginUsed: Number(pos.marginUsed) || 0,
      positionBonusMarginUsed: Number(pos.bonusMarginUsed) || 0,
      closeQty,
      prc: priceNum,
      policyMode: 'sl_tp',
      createdAt: pos.createdAt,
      lastAddedAt: pos.lastAddedAt,
    });
  }
}

/**
 * Process pending market GTTs.
 * @param {{ dirtyTokens?: Set<string>|null, safetyScan?: boolean }} [opts]
 *  - dirtyTokens: only evaluate GTTs for these tokens (tick-driven)
 *  - safetyScan: refresh cache; if no dirty tokens, skip full evaluate
 */
let marketPendingById = new Map();
/** @type {Map<string, Set<number>>} */
let marketPendingByToken = new Map();
let marketCacheAt = 0;
let marketProcessing = false;
const MARKET_CACHE_TTL_MS = 2000;

export async function refreshMarketGttCache() {
  const rows = await query(
    `SELECT g.*
     FROM market_gtt_orders g
     JOIN users u ON u.id = g.user_id
     WHERE g.status = 'pending' AND u.enable_limit_gtt = 1 AND u.status = 'approved'
     ORDER BY g.id ASC LIMIT 500`
  );
  const byId = new Map();
  const byToken = new Map();
  const tokens = new Set();
  for (const row of rows || []) {
    const id = Number(row.id);
    byId.set(id, row);
    const tok = normalizePriceToken(row.instrument_token);
    if (!tok) continue;
    if (!byToken.has(tok)) byToken.set(tok, new Set());
    byToken.get(tok).add(id);
    tokens.add(tok);
  }
  marketPendingById = byId;
  marketPendingByToken = byToken;
  marketCacheAt = Date.now();
  return tokens;
}

export function marketGttWatchesToken(token) {
  return marketPendingByToken.has(normalizePriceToken(token));
}

function removeMarketPendingFromCache(id) {
  const numId = Number(id);
  const gtt = marketPendingById.get(numId);
  if (!gtt) return;
  marketPendingById.delete(numId);
  const tok = normalizePriceToken(gtt.instrument_token);
  const set = marketPendingByToken.get(tok);
  if (set) {
    set.delete(numId);
    if (set.size === 0) marketPendingByToken.delete(tok);
  }
}

/** Drop one pending market GTT from the in-memory tick cache (after cancel / position close). */
export function evictMarketGttFromCache(id) {
  removeMarketPendingFromCache(id);
}

export async function processPendingMarketGtts(opts = {}) {
  const { dirtyTokens = null, safetyScan = false } = opts;
  if (marketProcessing) return 0;
  marketProcessing = true;
  let triggered = 0;

  try {
    const cacheStale = Date.now() - marketCacheAt >= MARKET_CACHE_TTL_MS;
    if (cacheStale || safetyScan || marketPendingById.size === 0) {
      await refreshMarketGttCache();
    }

    /** @type {any[]} */
    let rows = [];
    if (dirtyTokens instanceof Set) {
      if (dirtyTokens.size === 0) return 0;
      const seen = new Set();
      for (const tok of dirtyTokens) {
        const ids = marketPendingByToken.get(tok);
        if (!ids) continue;
        for (const id of ids) {
          if (seen.has(id)) continue;
          seen.add(id);
          const gtt = marketPendingById.get(id);
          if (gtt) rows.push(gtt);
        }
      }
    } else if (safetyScan) {
      // Idle safety: cache refreshed above; no need to re-evaluate every pending order.
      return 0;
    } else {
      rows = [...marketPendingById.values()];
    }

    for (const gtt of rows) {
      try {
        const inst = await resolveInstrument(gtt.market, gtt.instrument_id);
        if (!inst) continue;
        const side = String(gtt.side).toUpperCase();
        const posSide = String(gtt.position_side || '').toUpperCase();
        const isExit = gtt.position_id != null;

        const { assertMarketGttExecutionAllowed } = await import('./instrumentMarketHours.js');
        const marketAllowed = await assertMarketGttExecutionAllowed(gtt.market, inst, isExit);
        if (!marketAllowed) continue;

        if (side === 'BUY') {
          const ask = liveExecPrice(gtt.market, inst, 'BUY');
          if (ask == null) continue;
          let reason = null;
          let execPrice = null;
          if (isExit && posSide === 'SELL') {
            const tp = gtt.trigger_price != null ? Number(gtt.trigger_price) : null;
            const sl = gtt.stop_loss_price != null ? Number(gtt.stop_loss_price) : null;
            if (tp != null && tp > 0 && Number(ask) <= tp) { reason = 'tp'; execPrice = tp; }
            else if (sl != null && sl > 0 && Number(ask) >= sl) { reason = 'sl'; execPrice = sl; }
          } else if (!isExit) {
            const trigger = Number(gtt.trigger_price);
            if (trigger > 0 && Number(ask) <= trigger) { reason = 'open'; execPrice = trigger; }
          }
          if (!reason) continue;
          const conn = await getConnection();
          try {
            await conn.beginTransaction();
            await assertLimitGttEnabled(gtt.user_id, conn, { lock: true });
            const [upd] = await conn.execute(
              `UPDATE market_gtt_orders SET status = 'triggered', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending'`,
              [gtt.id]
            );
            if (!upd?.affectedRows) { await conn.rollback(); continue; }
            await executeBuyMarketGtt(conn, gtt, execPrice, reason);
            await conn.commit();
            removeMarketPendingFromCache(gtt.id);
            triggered += 1;
          } catch (err) {
            await conn.rollback();
            if (err.code === 'POLICY_HOLD') {
              console.warn('[marketGtt] buy deferred (hold policy)', gtt.id, err.message);
              continue;
            }
            console.error('[marketGtt] buy fail', gtt.id, err.message);
            await query(
              `UPDATE market_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
              [gtt.id]
            );
            removeMarketPendingFromCache(gtt.id);
          } finally {
            conn.release();
          }
        } else {
          const bid = liveExecPrice(gtt.market, inst, 'SELL');
          if (bid == null) continue;
          let reason = null;
          let execPrice = null;
          if (isExit && posSide === 'BUY') {
            const tp = gtt.trigger_price != null ? Number(gtt.trigger_price) : null;
            const sl = gtt.stop_loss_price != null ? Number(gtt.stop_loss_price) : null;
            if (tp != null && tp > 0 && Number(bid) >= tp) { reason = 'tp'; execPrice = tp; }
            else if (sl != null && sl > 0 && Number(bid) <= sl) { reason = 'sl'; execPrice = sl; }
          } else if (!isExit) {
            const trigger = Number(gtt.trigger_price);
            if (trigger > 0 && Number(bid) >= trigger) { reason = 'open'; execPrice = trigger; }
          }
          if (!reason) continue;
          const conn = await getConnection();
          try {
            await conn.beginTransaction();
            await assertLimitGttEnabled(gtt.user_id, conn, { lock: true });
            const [upd] = await conn.execute(
              `UPDATE market_gtt_orders SET status = 'triggered', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending'`,
              [gtt.id]
            );
            if (!upd?.affectedRows) { await conn.rollback(); continue; }
            await executeSellMarketGtt(conn, gtt, execPrice, reason);
            await conn.commit();
            removeMarketPendingFromCache(gtt.id);
            triggered += 1;
          } catch (err) {
            await conn.rollback();
            if (err.code === 'POLICY_HOLD') {
              console.warn('[marketGtt] sell deferred (hold policy)', gtt.id, err.message);
              continue;
            }
            console.error('[marketGtt] sell fail', gtt.id, err.message);
            await query(
              `UPDATE market_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
              [gtt.id]
            );
            removeMarketPendingFromCache(gtt.id);
          } finally {
            conn.release();
          }
        }
      } catch (err) {
        console.error('[marketGtt] process', gtt?.id, err.message);
      }
    }
    return triggered;
  } finally {
    marketProcessing = false;
  }
}

export async function listPendingMarketGtts(userId) {
  const rows = await query(
    `SELECT id, market, instrument_id AS instrumentId, position_id AS positionId, position_side AS positionSide,
            instrument_token AS instrumentToken,
            display_name AS displayName, symbol, side, trigger_price AS triggerPrice,
            stop_loss_price AS stopLossPrice, lots, lot_size AS lotSize,
            brokerage, total_amount AS totalAmount, status, created_at AS createdAt
     FROM market_gtt_orders
     WHERE user_id = ? AND status = 'pending'
     ORDER BY created_at DESC`,
    [userId]
  );
  return (rows || []).map((r) => ({
    ...r,
    id: Number(r.id),
    lots: Number(r.lots),
    lotSize: Number(r.lotSize),
    triggerPrice: r.triggerPrice != null ? Number(r.triggerPrice) : null,
    stopLossPrice: r.stopLossPrice != null ? Number(r.stopLossPrice) : null,
    totalAmount: Number(r.totalAmount) || 0,
    source: 'market',
  }));
}

export async function updateMarketGtt(userId, id, { triggerPrice, stopLossPrice, lots } = {}) {
  const rows = await query(
    `SELECT * FROM market_gtt_orders WHERE id = ? AND user_id = ? AND status = 'pending' LIMIT 1`,
    [id, userId]
  );
  const gtt = rows?.[0];
  if (!gtt) return null;

  const inst = await resolveInstrument(gtt.market, gtt.instrument_id);
  if (!inst) throw Object.assign(new Error('Instrument not found'), { status: 400 });

  let lotsNum = Number(gtt.lots);
  if (lots != null) {
    try {
      lotsNum = assertValidLots(lots, { min: 0.1 });
    } catch (e) {
      throw Object.assign(new Error(e.message), { status: e.status || 400 });
    }
  }

  if (isGttOpenLongBuy(gtt)) {
    const triggerNum = triggerPrice != null && Number.isFinite(Number(triggerPrice))
      ? Number(triggerPrice)
      : Number(gtt.trigger_price);
    if (!(triggerNum > 0)) {
      throw Object.assign(new Error('triggerPrice must be a positive number'), { status: 400 });
    }
    const ask = liveExecPrice(gtt.market, inst, 'BUY');
    if (ask == null) {
      throw Object.assign(new Error(priceUnavailableError('BUY')), { status: 400 });
    }
    if (triggerNum >= Number(ask)) {
      throw Object.assign(
        new Error(`Trigger must be lower than current ${executablePriceLabelLower('BUY')}`),
        { status: 400, ask: Number(ask), ltp: Number(ask) }
      );
    }

    const req = await computeMarketOpenGttRequirement({
      userId,
      gtt,
      inst,
      triggerPrice: triggerNum,
      lots: lotsNum,
      side: 'BUY',
    });

    const conn = await getConnection();
    try {
      await conn.beginTransaction();
      await assertLimitGttEnabled(userId, conn, { lock: true });
      const paper = await isPaperMode();
      const balCol = tradingBalanceColumn(paper);
      const [users] = await conn.execute(`SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`, [userId]);
      if (!users?.[0]) {
        await conn.rollback();
        throw Object.assign(new Error('User not found'), { status: 404 });
      }
      await assertGttModifyMargin(conn, userId, {
        marginPortion: req.marginPortion,
        charges: req.charges.total,
        mainBalance: Number(users[0].balance),
        excludeMarketGttId: id,
      });
      await conn.execute(
        `UPDATE market_gtt_orders SET trigger_price = ?, lots = ?, brokerage = ?, total_amount = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND status = 'pending'`,
        [triggerNum, lotsNum, req.charges.brokerage || 0, req.totalRequired, id]
      );
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } else if (isGttOpenShortSell(gtt)) {
    const hasTrigger = triggerPrice !== undefined
      ? (triggerPrice != null && triggerPrice !== '')
      : (gtt.trigger_price != null);
    if (!hasTrigger) {
      throw Object.assign(new Error('triggerPrice is required for sell limit orders'), { status: 400 });
    }
    const triggerNum = triggerPrice !== undefined ? Number(triggerPrice) : Number(gtt.trigger_price);
    if (!(triggerNum > 0)) {
      throw Object.assign(new Error('triggerPrice must be a positive number'), { status: 400 });
    }
    const bid = liveExecPrice(gtt.market, inst, 'SELL');
    if (bid == null) throw Object.assign(new Error(priceUnavailableError('SELL')), { status: 400 });
    if (triggerNum <= Number(bid)) {
      throw Object.assign(
        new Error(`Trigger must be higher than current ${executablePriceLabelLower('SELL')}`),
        { status: 400, bid: Number(bid), ltp: Number(bid) }
      );
    }

    const req = await computeMarketOpenGttRequirement({
      userId,
      gtt,
      inst,
      triggerPrice: triggerNum,
      lots: lotsNum,
      side: 'SELL',
    });

    const conn = await getConnection();
    try {
      await conn.beginTransaction();
      await assertLimitGttEnabled(userId, conn, { lock: true });
      const paper = await isPaperMode();
      const balCol = tradingBalanceColumn(paper);
      const [users] = await conn.execute(`SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`, [userId]);
      if (!users?.[0]) {
        await conn.rollback();
        throw Object.assign(new Error('User not found'), { status: 404 });
      }
      await assertGttModifyMargin(conn, userId, {
        marginPortion: req.marginPortion,
        charges: req.charges.total,
        mainBalance: Number(users[0].balance),
        excludeMarketGttId: id,
      });
      await conn.execute(
        `UPDATE market_gtt_orders SET trigger_price = ?, lots = ?, brokerage = ?, total_amount = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND status = 'pending'`,
        [triggerNum, lotsNum, req.charges.brokerage || 0, req.totalRequired, id]
      );
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } else {
    const hasTrigger = triggerPrice !== undefined
      ? (triggerPrice != null && triggerPrice !== '')
      : (gtt.trigger_price != null);
    const hasStopLoss = stopLossPrice !== undefined
      ? (stopLossPrice != null && stopLossPrice !== '')
      : (gtt.stop_loss_price != null);
    if (!hasTrigger && !hasStopLoss) {
      throw Object.assign(new Error('Provide take-profit and/or stop-loss'), { status: 400 });
    }
    const triggerNum = hasTrigger
      ? (triggerPrice !== undefined ? Number(triggerPrice) : Number(gtt.trigger_price))
      : null;
    const stopNum = hasStopLoss
      ? (stopLossPrice !== undefined ? Number(stopLossPrice) : Number(gtt.stop_loss_price))
      : null;

    if (isGttLongExit(gtt)) {
      const bid = liveExecPrice(gtt.market, inst, 'SELL');
      if (bid == null) throw Object.assign(new Error(priceUnavailableError('SELL')), { status: 400 });
      const bidRef = executablePriceLabelLower('SELL');
      if (triggerNum != null && triggerNum <= Number(bid)) {
        throw Object.assign(new Error(`Take-profit must be higher than current ${bidRef}`), { status: 400, bid: Number(bid), ltp: Number(bid) });
      }
      if (stopNum != null && stopNum >= Number(bid)) {
        throw Object.assign(new Error(`Stop-loss must be lower than current ${bidRef}`), { status: 400, bid: Number(bid), ltp: Number(bid) });
      }
    } else if (isGttCoverShortExit(gtt)) {
      const ask = liveExecPrice(gtt.market, inst, 'BUY');
      if (ask == null) throw Object.assign(new Error(priceUnavailableError('BUY')), { status: 400 });
      const askRef = executablePriceLabelLower('BUY');
      if (triggerNum != null && triggerNum >= Number(ask)) {
        throw Object.assign(new Error(`Take-profit must be lower than current ${askRef} for short exits`), { status: 400, ask: Number(ask), ltp: Number(ask) });
      }
      if (stopNum != null && stopNum <= Number(ask)) {
        throw Object.assign(new Error(`Stop-loss must be higher than current ${askRef} for short exits`), { status: 400, ask: Number(ask), ltp: Number(ask) });
      }
    }

    await query(
      `UPDATE market_gtt_orders SET trigger_price = ?, stop_loss_price = ?, lots = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND status = 'pending'`,
      [triggerNum, stopNum, lotsNum, id]
    );
  }

  const updated = await listPendingMarketGtts(userId);
  return updated.find((o) => o.id === Number(id)) || { id: Number(id), source: 'market' };
}

export async function cancelMarketGtt(userId, id) {
  const result = await query(
    `UPDATE market_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND user_id = ? AND status = 'pending'`,
    [id, userId]
  );
  return (result?.affectedRows || 0) > 0;
}

export async function sumPendingMarketSellLotsByToken(userId) {
  const rows = await query(
    `SELECT instrument_token AS instrumentToken, SUM(lots) AS gttLots
     FROM market_gtt_orders
     WHERE user_id = ? AND status = 'pending' AND side = 'SELL'
     GROUP BY instrument_token`,
    [userId]
  );
  const out = {};
  for (const r of rows || []) {
    const tok = String(r.instrumentToken || '').trim();
    if (tok) out[tok] = Number(r.gttLots) || 0;
  }
  return out;
}

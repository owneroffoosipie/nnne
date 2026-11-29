/**
 * GTT (Good Till Triggered) Execution Service
 * Tick-driven: evaluates pending GTTs only for tokens whose price just updated.
 * Pending orders cached in RAM (refreshed every 2s). 500ms safety flush for dirty tokens only.
 * BUY: ask/LTP <= trigger_price → create option position.
 * SELL exit: bid/LTP vs take-profit / stop-loss (respects admin trading_price_mode).
 */
import { query, getConnection, pool } from './db/index.js';
import { getTradePrice } from './lib/spreadMarketPrice.js';
import { refreshTradingPriceMode } from './lib/tradingPriceMode.js';
import { isMarketOpenForOptionInstrument } from './lib/marketStatus.js';
import { closeOptionPosition } from './lib/closeOptionPosition.js';
import { isPaperMode, tradingBalanceColumn } from './lib/paperTrading.js';
import {
  computeBuyMarginRequirement,
  assertMarginAvailableForTrade,
  resolveTradingSegment,
} from './lib/leverage.js';
import { calculateOptionTransactionCharges, creditDistributorFromCharges } from './lib/tradingTaxes.js';
import { processPendingMarketGtts, refreshMarketGttCache, marketGttWatchesToken } from './lib/marketGtt.js';
import { computeOptionShortMarginRequirement, resolveShortOptionType } from './lib/optionShortMargin.js';
import { splitNettingLots, findOppositeOptionPosition } from './lib/optionOrderNetting.js';
import { isPositionNettingEnabled } from './lib/positionNetting.js';
import { onPriceUpdate, normalizePriceToken } from './lib/priceUpdateBus.js';
import { pushServiceLog } from './lib/serviceLogBuffer.js';
import { assertLimitGttEnabled } from './lib/limitGttAccess.js';
import { recordPositionBonusMargin } from './lib/bonusWallet.js';
import { assertNoOptionHedgeConflict, executorFromConn } from './lib/optionHedge.js';

let intervalId = null;
let isRunning = false;
let lastError = null;

function setGttError(err) {
  const message = err?.message || String(err || 'GTT error');
  lastError = message;
  pushServiceLog('gtt', 'error', message);
}

export function isGttServiceRunning() {
  return isRunning;
}

export function getGttLastError() {
  return lastError;
}

async function executeBuyGtt(conn, gtt, execPrice) {
  const userId = gtt.user_id;
  const token = String(gtt.instrument_token || '').trim();
  const displayName = String(gtt.display_name || '').trim().slice(0, 255);
  const lotsNum = Number(gtt.lots) || 0;
  const lotSize = Number(gtt.lot_size) || 1;
  const priceNum = execPrice;
  const brokerageNum = Number(gtt.brokerage) || 0;

  const [instRows] = await conn.execute(
    'SELECT is_mcx AS isMcx, is_future AS isFuture, leverage_intraday AS leverageIntraday, leverage_carry AS leverageCarry FROM option_instruments WHERE id = ?',
    [gtt.option_instrument_id]
  );
  const inst = instRows[0] || {};
  const segment = resolveTradingSegment({
    isMcx: !!inst.isMcx,
    isFuture: !!inst.isFuture,
    optionType: gtt.option_type,
  });

  const netting = await isPositionNettingEnabled(segment);

  const opposite = netting ? await findOppositeOptionPosition(conn, userId, token, 'BUY') : null;
  let closeLots = 0;
  let openLots = lotsNum;
  if (netting) {
    ({ closeLots, openLots } = splitNettingLots(lotsNum, opposite ? Number(opposite.lots) : 0));
  }

  if (netting && closeLots > 0) {
    await closeOptionPosition(conn, {
      positionId: opposite.id,
      userId,
      lots: closeLots,
      price: priceNum,
      skipMarketCheck: true,
      skipPolicyCheck: true,

    });
  }

  if (openLots <= 0) {
    // closeOptionPosition already logged option_close with realized P&L — avoid duplicate zero-amount row.
    return;
  }

  await assertNoOptionHedgeConflict(
    userId,
    {
      optionInstrumentId: gtt.option_instrument_id,
      strikeId: gtt.strike_id,
      optionType: gtt.option_type,
    },
    executorFromConn(conn)
  );

  const openTurnover = priceNum * openLots * lotSize;
  const orderCharges = await calculateOptionTransactionCharges(openTurnover, 'buy', { userId, segment });
  const charges = orderCharges.total || brokerageNum;
  const { marginPortion, leverage } = await computeBuyMarginRequirement({
    grossExposure: openTurnover,
    segment,
    userId: gtt.user_id,
    charges,
    instrument: inst,
    optionType: gtt.option_type,
  });

  const paper = await isPaperMode();
  const balCol = tradingBalanceColumn(paper);
  const [users] = await conn.execute(
    `SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`,
    [userId]
  );
  const user = users[0];
  if (!user) {
    throw new Error(`User not found: ${userId}`);
  }
  const balance = Number(user.balance);
  const marginResult = await assertMarginAvailableForTrade(conn, userId, {
    marginRequired: marginPortion,
    charges,
    mainBalance: balance,
  });

  if (charges > 0) {
    await conn.execute(
      `UPDATE users SET ${balCol} = ${balCol} - ? WHERE id = ?`,
      [charges, userId]
    );
  }
  await creditDistributorFromCharges(conn, userId, orderCharges, { paper });

  const [existing] = await conn.execute(
    `SELECT id, lots, avg_price AS avgPrice, brokerage FROM option_positions
     WHERE user_id = ? AND instrument_token = ? AND status = 'open' AND side = 'BUY'`,
    [userId, token]
  );

  if (existing.length > 0) {
    const pos = existing[0];
    const oldLots = Number(pos.lots);
    const oldAvg = Number(pos.avgPrice);
    const oldBrokerage = Number(pos.brokerage) || 0;
    const oldTotalQty = oldLots * lotSize;
    const newQty = openLots * lotSize;
    const newAvgPrice = (oldTotalQty * oldAvg + newQty * priceNum) / (oldTotalQty + newQty);
    const newLots = oldLots + openLots;
    const newBrokerage = oldBrokerage + (orderCharges.brokerage || brokerageNum);

    await conn.execute(
      `UPDATE option_positions SET lots = ?, avg_price = ?, brokerage = ?, margin_used = margin_used + ?, last_added_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [newLots, newAvgPrice, newBrokerage, marginPortion, pos.id]
    );
    await recordPositionBonusMargin(conn, 'option_positions', pos.id, marginResult.bonus_used, 'add');

    await conn.execute(
      `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
       VALUES (?, 'option_gtt_exec', ?, ?, ?, 'option_position', ?)`,
      [
        userId,
        'Limit Order Executed (Buy)',
        closeLots > 0
          ? `Limit order executed: Covered ${closeLots} lot(s) short, bought ${openLots} lot(s) of ${displayName} @ ₹${priceNum.toFixed(2)} (${leverage}x)`
          : `Limit order executed: Added ${openLots} lot(s) of ${displayName} @ ₹${priceNum.toFixed(2)} (${leverage}x)`,
        -charges,
        pos.id,
      ]
    );
  } else {
    const [result] = await conn.execute(
      `INSERT INTO option_positions (user_id, instrument_token, display_name, option_instrument_id, strike_id, strike_price, option_type, side, lots, lot_size, avg_price, margin_used, product_type, brokerage, status, last_added_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'BUY', ?, ?, ?, ?, 'intraday', ?, 'open', CURRENT_TIMESTAMP)`,
      [
        userId,
        token,
        displayName,
        gtt.option_instrument_id,
        gtt.strike_id,
        gtt.strike_price,
        gtt.option_type,
        openLots,
        lotSize,
        priceNum,
        marginPortion,
        orderCharges.brokerage || brokerageNum,
      ]
    );

    await recordPositionBonusMargin(conn, 'option_positions', result.insertId, marginResult.bonus_used, 'set');

    await conn.execute(
      `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
       VALUES (?, 'option_gtt_exec', ?, ?, ?, 'option_position', ?)`,
      [
        userId,
        'Limit Order Executed (Buy)',
        closeLots > 0
          ? `Limit order executed: Covered ${closeLots} lot(s) short, bought ${openLots} lot(s) of ${displayName} @ ₹${priceNum.toFixed(2)} (${leverage}x)`
          : `Limit order executed: Bought ${openLots} lot(s) of ${displayName} @ ₹${priceNum.toFixed(2)} (${leverage}x)`,
        -charges,
        result.insertId,
      ]
    );
  }
}

async function executeOpenSellGtt(conn, gtt, execPrice) {
  const userId = gtt.user_id;
  const token = String(gtt.instrument_token || '').trim();
  const displayName = String(gtt.display_name || '').trim().slice(0, 255);
  const lotsNum = Number(gtt.lots) || 0;
  const lotSize = Number(gtt.lot_size) || 1;
  const priceNum = execPrice;

  const [instRows] = await conn.execute(
    `SELECT id, lot_size AS lotSize, option_lot_size AS optionLotSize, future_lot_size AS futureLotSize,
            sell_margin_atm AS sellMarginAtm, is_mcx AS isMcx, is_future AS isFuture,
            leverage_intraday AS leverageIntraday, leverage_carry AS leverageCarry
     FROM option_instruments WHERE id = ?`,
    [gtt.option_instrument_id]
  );
  const inst = instRows[0] || {};
  const effectiveOptionType = resolveShortOptionType(gtt.option_type, inst);
  const segment = resolveTradingSegment({
    isMcx: !!inst.isMcx,
    isFuture: !!inst.isFuture,
    optionType: effectiveOptionType,
  });

  const netting = await isPositionNettingEnabled(segment);
  const opposite = netting ? await findOppositeOptionPosition(conn, userId, token, 'SELL') : null;
  let closeLots = 0;
  let openLots = lotsNum;
  if (netting) {
    ({ closeLots, openLots } = splitNettingLots(lotsNum, opposite ? Number(opposite.lots) : 0));
  }

  if (netting && closeLots > 0) {
    await closeOptionPosition(conn, {
      positionId: opposite.id,
      userId,
      lots: closeLots,
      price: priceNum,
      skipMarketCheck: true,
      skipPolicyCheck: true,

    });
  }

  if (openLots <= 0) {
    // closeOptionPosition already logged option_close with realized P&L — avoid duplicate zero-amount row.
    return;
  }

  await assertNoOptionHedgeConflict(
    userId,
    {
      optionInstrumentId: gtt.option_instrument_id,
      strikeId: gtt.strike_id,
      optionType: effectiveOptionType,
    },
    executorFromConn(conn)
  );

  const openTurnover = priceNum * openLots * lotSize;
  const orderCharges = await calculateOptionTransactionCharges(openTurnover, 'sell', { userId, segment });
  const marginCalc = await computeOptionShortMarginRequirement({
    inst,
    optionType: effectiveOptionType,
    lots: openLots,
    price: priceNum,
    lotSize,
    chargesTotal: orderCharges.total,
    productType: 'intraday',
    userId: gtt.user_id,
  });
  const { marginPortion, leverage, premiumCredit } = {
    marginPortion: marginCalc.marginPortion,
    leverage: marginCalc.leverage,
    premiumCredit: marginCalc.premium ?? 0,
  };

  const paper = await isPaperMode();
  const balCol = tradingBalanceColumn(paper);
  const [users] = await conn.execute(
    `SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`,
    [userId]
  );
  const user = users[0];
  if (!user) throw new Error(`User not found: ${userId}`);
  const sellMarginResult = await assertMarginAvailableForTrade(conn, userId, {
    marginRequired: marginPortion,
    charges: orderCharges.total,
    premiumCredit,
    mainBalance: Number(user.balance),
  });

  if (orderCharges.total > 0) {
    await conn.execute(
      `UPDATE users SET ${balCol} = ${balCol} - ? WHERE id = ?`,
      [orderCharges.total, userId]
    );
  }
  await creditDistributorFromCharges(conn, userId, orderCharges, { paper });

  const [existing] = await conn.execute(
    `SELECT id, lots, avg_price AS avgPrice, brokerage FROM option_positions
     WHERE user_id = ? AND instrument_token = ? AND status = 'open' AND side = 'SELL'`,
    [userId, token]
  );

  if (existing.length > 0) {
    const pos = existing[0];
    const oldLots = Number(pos.lots);
    const oldAvg = Number(pos.avgPrice);
    const oldBrokerage = Number(pos.brokerage) || 0;
    const oldTotalQty = oldLots * lotSize;
    const newQty = openLots * lotSize;
    const newAvgPrice = (oldTotalQty * oldAvg + newQty * priceNum) / (oldTotalQty + newQty);
    const newLots = oldLots + openLots;
    await conn.execute(
      `UPDATE option_positions SET lots = ?, avg_price = ?, brokerage = ?, margin_used = margin_used + ?, last_added_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [newLots, newAvgPrice, oldBrokerage + (orderCharges.brokerage || 0), marginPortion, pos.id]
    );
    await recordPositionBonusMargin(conn, 'option_positions', pos.id, sellMarginResult.bonus_used, 'add');
    await conn.execute(
      `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
       VALUES (?, 'option_gtt_exec', ?, ?, ?, 'option_position', ?)`,
      [
        userId,
        'Limit Order Executed (Sell)',
        closeLots > 0
          ? `Limit sell: Exited ${closeLots} lot(s) long, sold ${openLots} lot(s) short of ${displayName} @ ₹${priceNum.toFixed(2)} (${leverage}x)`
          : `Limit sell: Added ${openLots} lot(s) short of ${displayName} @ ₹${priceNum.toFixed(2)} (${leverage}x)`,
        -(orderCharges.total || 0),
        pos.id,
      ]
    );
  } else {
    const [result] = await conn.execute(
      `INSERT INTO option_positions (user_id, instrument_token, display_name, option_instrument_id, strike_id, strike_price, option_type, side, lots, lot_size, avg_price, margin_used, product_type, brokerage, status, last_added_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'SELL', ?, ?, ?, ?, 'intraday', ?, 'open', CURRENT_TIMESTAMP)`,
      [
        userId,
        token,
        displayName,
        gtt.option_instrument_id,
        gtt.strike_id,
        gtt.strike_price,
        effectiveOptionType,
        openLots,
        lotSize,
        priceNum,
        marginPortion,
        orderCharges.brokerage || 0,
      ]
    );
    await recordPositionBonusMargin(conn, 'option_positions', result.insertId, sellMarginResult.bonus_used, 'set');
    await conn.execute(
      `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
       VALUES (?, 'option_gtt_exec', ?, ?, ?, 'option_position', ?)`,
      [
        userId,
        'Limit Order Executed (Sell)',
        closeLots > 0
          ? `Limit sell: Exited ${closeLots} lot(s) long, sold ${openLots} lot(s) short of ${displayName} @ ₹${priceNum.toFixed(2)} (${leverage}x)`
          : `Limit sell: Sold ${openLots} lot(s) short of ${displayName} @ ₹${priceNum.toFixed(2)} (${leverage}x)`,
        -(orderCharges.total || 0),
        result.insertId,
      ]
    );
  }
}

async function executeSellGtt(conn, gtt, execPrice) {
  const userId = gtt.user_id;
  const token = String(gtt.instrument_token || '').trim();
  const lotsNum = Number(gtt.lots) || 0;

  const [posRows] = await conn.execute(
    `SELECT op.id, op.lots FROM option_positions op
     WHERE op.user_id = ? AND op.instrument_token = ? AND op.status = 'open' AND op.side = 'BUY'
     ${gtt.position_id ? 'AND op.id = ?' : ''}
     LIMIT 1`,
    gtt.position_id ? [userId, token, gtt.position_id] : [userId, token]
  );

  if (!posRows || posRows.length === 0) {
    throw new Error(`No open BUY position found for GTT sell (instrument_token=${token})`);
  }

  const pos = posRows[0];
  const closeLots = Math.min(lotsNum, Number(pos.lots) || 0);
  if (closeLots <= 0) {
    throw new Error(`Position has no lots to close for GTT`);
  }

  await closeOptionPosition(conn, {
    positionId: pos.id,
    userId,
    lots: closeLots,
    price: execPrice,
    skipMarketCheck: true,
    skipPolicyCheck: true,

  });
}

async function executeCoverShortGtt(conn, gtt, execPrice) {
  const userId = gtt.user_id;
  const token = String(gtt.instrument_token || '').trim();
  const lotsNum = Number(gtt.lots) || 0;
  const [posRows] = await conn.execute(
    `SELECT op.id, op.lots FROM option_positions op
     WHERE op.user_id = ? AND op.instrument_token = ? AND op.status = 'open' AND op.side = 'SELL'
     ${gtt.position_id ? 'AND op.id = ?' : ''}
     LIMIT 1`,
    gtt.position_id ? [userId, token, gtt.position_id] : [userId, token]
  );
  if (!posRows?.length) {
    throw new Error(`No open SELL position found for GTT cover (instrument_token=${token})`);
  }
  const pos = posRows[0];
  const closeLots = Math.min(lotsNum, Number(pos.lots) || 0);
  if (closeLots <= 0) throw new Error('Position has no lots to cover for GTT');
  await closeOptionPosition(conn, {
    positionId: pos.id,
    userId,
    lots: closeLots,
    price: execPrice,
    skipMarketCheck: true,
    skipPolicyCheck: true,

  });
}

async function evaluateOptionGtt(gtt) {
  const isExitGtt = !!gtt.position_id;
  const marketCheck = await isMarketOpenForOptionInstrument(
    gtt.option_instrument_id,
    isExitGtt ? 'close' : 'open'
  );
  if (!marketCheck.allowed) return;

  const token = gtt.instrument_token ? String(gtt.instrument_token).trim() : null;
  if (!token) return;

  const posSide = String(gtt.position_side || '').toUpperCase();
  const isShortCover = gtt.side === 'BUY' && posSide === 'SELL';
  const execSide = isShortCover || gtt.side === 'BUY' ? 'BUY' : 'SELL';
  const tradeCtx = {
    optionType: gtt.option_type,
    strikeId: gtt.strike_id,
    optionInstrument: {
      is_mcx: !!gtt.is_mcx,
      isMcx: !!gtt.is_mcx,
      option_spread_percent: gtt.option_spread_percent,
      optionSpreadPercent: gtt.option_spread_percent,
      option_spread_cap_rs: gtt.option_spread_cap_rs,
      optionSpreadCapRs: gtt.option_spread_cap_rs,
    },
  };
  const markRaw = getTradePrice(token, gtt.spread_deviation ?? 0, execSide, tradeCtx);
  const markNum = markRaw != null && !isNaN(Number(markRaw)) ? Number(markRaw) : null;
  if (markNum == null) return;

  let shouldTrigger = false;
  let execPrice = markNum;
  const isOpenShort = gtt.side === 'SELL' && !gtt.position_id;

  if (gtt.side === 'BUY' && !isShortCover) {
    const triggerPrice = Number(gtt.trigger_price);
    if (Number.isFinite(triggerPrice) && markNum <= triggerPrice) {
      shouldTrigger = true;
      execPrice = triggerPrice;
    }
  } else if (isShortCover) {
    const triggerPrice = gtt.trigger_price != null ? Number(gtt.trigger_price) : null;
    const stopLossPrice = gtt.stop_loss_price != null ? Number(gtt.stop_loss_price) : null;
    if (triggerPrice != null && Number.isFinite(triggerPrice) && markNum <= triggerPrice) {
      shouldTrigger = true;
      execPrice = triggerPrice;
    } else if (stopLossPrice != null && Number.isFinite(stopLossPrice) && markNum >= stopLossPrice) {
      shouldTrigger = true;
      execPrice = stopLossPrice;
    }
  } else if (gtt.side === 'SELL') {
    const triggerPrice = gtt.trigger_price != null ? Number(gtt.trigger_price) : null;
    const stopLossPrice = gtt.stop_loss_price != null ? Number(gtt.stop_loss_price) : null;

    if (triggerPrice != null && Number.isFinite(triggerPrice) && markNum >= triggerPrice) {
      shouldTrigger = true;
      execPrice = triggerPrice;
    } else if (!isOpenShort && stopLossPrice != null && Number.isFinite(stopLossPrice) && markNum <= stopLossPrice) {
      shouldTrigger = true;
      execPrice = stopLossPrice;
    }
  }

  if (!shouldTrigger) return;

  const conn = await getConnection();
  try {
    await conn.beginTransaction();
    try {
      await assertLimitGttEnabled(gtt.user_id, conn, { lock: true });
    } catch (err) {
      if (err.code === 'LIMIT_GTT_DISABLED') {
        await conn.execute(
          "UPDATE option_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending'",
          [gtt.id]
        );
        await conn.commit();
        return;
      }
      throw err;
    }

    const [updateResult] = await conn.execute(
      "UPDATE option_gtt_orders SET status = 'triggered', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending'",
      [gtt.id]
    );

    if (updateResult.affectedRows === 0) {
      await conn.rollback();
      return;
    }

    try {
      if (isShortCover) {
        await executeCoverShortGtt(conn, gtt, execPrice);
      } else if (gtt.side === 'BUY') {
        await executeBuyGtt(conn, gtt, execPrice);
      } else if (isOpenShort) {
        await executeOpenSellGtt(conn, gtt, execPrice);
      } else {
        await executeSellGtt(conn, gtt, execPrice);
      }
      await conn.commit();
      removePendingFromCache(gtt.id);
      console.log(`[gttService] GTT #${gtt.id} (${gtt.side}) executed @ ₹${execPrice.toFixed(2)}`);
    } catch (err) {
      await conn.rollback();
      await pool().execute(
        "UPDATE option_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [gtt.id]
      );
      removePendingFromCache(gtt.id);
      console.error(`[gttService] GTT #${gtt.id} execution failed:`, err.message);
      setGttError(err);
    }
  } finally {
    conn.release();
  }
}

/** In-memory pending option GTTs indexed by normalized token. */
let pendingById = new Map();
/** @type {Map<string, Set<number>>} */
let pendingByToken = new Map();
const dirtyTokens = new Set();
let unsubscribePrice = null;
let cacheRefreshId = null;
let flushTimer = null;
let processing = false;

const CACHE_REFRESH_MS = 2000;
const FLUSH_COALESCE_MS = 40;
/** Safety net: still flush at least this often even if ticks are quiet. */
const SAFETY_FLUSH_MS = 500;

function removePendingFromCache(id) {
  const numId = Number(id);
  const gtt = pendingById.get(numId);
  if (!gtt) return;
  pendingById.delete(numId);
  const tok = normalizePriceToken(gtt.instrument_token);
  const set = pendingByToken.get(tok);
  if (set) {
    set.delete(numId);
    if (set.size === 0) pendingByToken.delete(tok);
  }
}

/** Drop one pending option GTT from the in-memory tick cache (after cancel / position close). */
export function evictPendingGttFromCache(id) {
  removePendingFromCache(id);
}

async function refreshPendingCache() {
  const rows = await query(
    `SELECT g.id, g.user_id, g.instrument_token, g.display_name, g.option_instrument_id, g.strike_id, g.strike_price,
            g.option_type, g.side, g.trigger_price, g.stop_loss_price, g.lots, g.lot_size, g.brokerage,
            g.position_id, g.position_side,
            oi.spread_deviation, oi.is_mcx, oi.option_spread_percent, oi.option_spread_cap_rs
     FROM option_gtt_orders g
     JOIN users u ON u.id = g.user_id
     JOIN option_instruments oi ON oi.id = g.option_instrument_id
     WHERE g.status = 'pending' AND u.enable_limit_gtt = 1 AND u.status = 'approved'`
  );

  const byId = new Map();
  const byToken = new Map();
  for (const row of rows || []) {
    const id = Number(row.id);
    byId.set(id, row);
    const tok = normalizePriceToken(row.instrument_token);
    if (!tok) continue;
    if (!byToken.has(tok)) byToken.set(tok, new Set());
    byToken.get(tok).add(id);
    dirtyTokens.add(tok);
  }
  pendingById = byId;
  pendingByToken = byToken;

  try {
    const marketTokens = await refreshMarketGttCache();
    for (const tok of marketTokens) dirtyTokens.add(tok);
  } catch (err) {
    console.error('[gttService] market GTT cache refresh failed:', err.message);
  }

  scheduleFlush();
}

function scheduleFlush() {
  if (!isRunning || flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    processGttOrders().catch((err) => {
      console.error('[gttService] flush error:', err.message);
      setGttError(err);
    });
  }, FLUSH_COALESCE_MS);
}

function onTokenPriceUpdate(token) {
  if (!pendingByToken.has(token) && !marketGttWatchesToken(token)) return;
  dirtyTokens.add(token);
  scheduleFlush();
}

async function processGttOrders() {
  if (processing || !isRunning) return;
  processing = true;
  try {
    const tokens = [...dirtyTokens];
    dirtyTokens.clear();
    if (tokens.length === 0) return;

    const dirtySet = new Set(tokens);
    try {
      await processPendingMarketGtts({ dirtyTokens: dirtySet });
    } catch (err) {
      console.error('[gttService] market GTT process failed:', err.message);
      setGttError(err);
    }

    const seen = new Set();
    for (const tok of tokens) {
      const ids = pendingByToken.get(tok);
      if (!ids) continue;
      for (const id of ids) {
        if (seen.has(id)) continue;
        seen.add(id);
        const gtt = pendingById.get(id);
        if (!gtt) continue;
        try {
          await evaluateOptionGtt(gtt);
        } catch (err) {
          console.error(`[gttService] GTT #${id} evaluate failed:`, err.message);
          setGttError(err);
        }
      }
    }
  } finally {
    processing = false;
  }
}

export async function startGttService() {
  if (isRunning) {
    return { ok: true, message: 'GTT service already running' };
  }
  isRunning = true;
  lastError = null;
  processing = false;
  dirtyTokens.clear();

  try {
    await refreshTradingPriceMode();
  } catch (err) {
    console.warn('[gttService] trading price mode load failed:', err.message);
  }

  try {
    await refreshPendingCache();
  } catch (err) {
    console.error('[gttService] initial cache load failed:', err.message);
    setGttError(err);
  }

  unsubscribePrice = onPriceUpdate(onTokenPriceUpdate);
  cacheRefreshId = setInterval(() => {
    refreshPendingCache().catch((err) => {
      console.error('[gttService] cache refresh failed:', err.message);
      setGttError(err);
    });
  }, CACHE_REFRESH_MS);

  // Safety net flush — processes only tokens already marked dirty (cheap if idle).
  intervalId = setInterval(() => {
    if (dirtyTokens.size > 0) scheduleFlush();
  }, SAFETY_FLUSH_MS);

  console.log('[gttService] Started (tick-driven dirty tokens + 2s cache refresh, 500ms safety)');
  return { ok: true, message: 'GTT service started (tick-driven).' };
}

export async function stopGttService() {
  if (!isRunning && !intervalId) {
    return { ok: true, message: 'GTT service was not running' };
  }
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  if (cacheRefreshId) {
    clearInterval(cacheRefreshId);
    cacheRefreshId = null;
  }
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (unsubscribePrice) {
    unsubscribePrice();
    unsubscribePrice = null;
  }
  pendingById = new Map();
  pendingByToken = new Map();
  dirtyTokens.clear();
  isRunning = false;
  console.log('[gttService] Stopped');
  return { ok: true, message: 'GTT service stopped' };
}

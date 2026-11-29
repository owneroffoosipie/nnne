import { query } from '../db/index.js';
import { toLtpToken } from './internationalSymbol.js';
import { getSpreadAwarePrice } from './spreadMarketPrice.js';
import {
  computeBuyMarginRequirement,
  assertMarginAvailableForTrade,
  resolveTradingSegment,
} from './leverage.js';
import { calculateOptionTransactionCharges, calculateOptionExitCharges, creditDistributorFromCharges } from './tradingTaxes.js';
import { isPaperMode, tradingBalanceColumn } from './paperTrading.js';
import { assertPolicyCloseAllowed, policyHoldOpenedAt } from './tradingPolicy.js';
import { assertValidLots, snapLotsToStep, resolveMinOpenLots, assertValidLotsForClose } from './lotStep.js';
import { resolveMarketLotSize } from './marketLotSize.js';
import { executeCryptoBuy, executeCryptoSell, getCryptoInstrument } from './cryptoPosition.js';
import { isPositionNettingEnabled } from './positionNetting.js';
import { bumpMonthlyPnl } from './monthlyPnl.js';
import { marginReleasedSuffix } from './transactionLogText.js';
import { cleanupGttsOnFullPositionClose } from './gttPositionCleanup.js';
import {
  settleTradeExitWallet,
  computeBonusReturn,
  reducePositionBonusMargin,
  recordPositionBonusMargin,
} from './bonusWallet.js';

const MARKET_TABLES = {
  forex: 'forex_instruments',
  comex: 'comex_instruments',
  indices: 'indices_instruments',
};

export function segmentForMarket(market) {
  const m = String(market || '').toLowerCase();
  return resolveTradingSegment({ kind: m, isForex: m === 'forex', isComex: m === 'comex' });
}

export async function getInternationalInstrument(market, instrumentId) {
  const table = MARKET_TABLES[String(market || '').toLowerCase()];
  if (!table) return null;
  const rows = await query(
    `SELECT id, name, symbol, lot_size AS lotSize, min_lots AS minLots,
            spread_deviation AS spreadDeviation, is_active AS isActive,
            tradingview_symbol AS tradingviewSymbol,
            use_custom_hours AS useCustomHours, market_start AS marketStart,
            market_end AS marketEnd, new_trade_cutoff AS newTradeCutoff
     FROM ${table} WHERE id = ?`,
    [instrumentId]
  );
  return rows?.[0] || null;
}

export function getInternationalSpreadPrice(instrumentToken, spreadDeviation, side) {
  return getSpreadAwarePrice(instrumentToken, spreadDeviation, side);
}

async function findOppositePosition(conn, userId, instrumentToken, side) {
  const opposite = side === 'BUY' ? 'SELL' : 'BUY';
  const [rows] = await conn.execute(
    `SELECT id, lots, avg_price AS avgPrice, brokerage, margin_used AS marginUsed, lot_size AS lotSize, side
     FROM international_positions
     WHERE user_id = ? AND instrument_token = ? AND side = ? AND status = 'open' LIMIT 1`,
    [userId, instrumentToken, opposite]
  );
  return rows?.[0] || null;
}

function splitNettingLots(requestLots, oppositeLots) {
  const req = Math.max(0, Number(requestLots) || 0);
  const opp = Math.max(0, Number(oppositeLots) || 0);
  const closeLots = Math.min(req, opp);
  return { closeLots, openLots: req - closeLots };
}

async function logInternationalOpen(conn, {
  userId,
  side,
  positionId,
  displayName,
  lots,
  priceNum,
  marginPortion,
  openCharges,
  leverage,
}) {
  const isBuy = side === 'BUY';
  const logType = isBuy ? 'intl_buy' : 'intl_sell';
  await conn.execute(
    `INSERT INTO transaction_log (user_id, type, amount, title, description, ref_type, ref_id)
     VALUES (?, ?, ?, ?, ?, 'international_position', ?)`,
    [
      userId,
      logType,
      -(openCharges.total),
      isBuy ? 'International buy' : 'International sell',
      `${isBuy ? 'Bought' : 'Sold'} ${lots} lot(s) ${side} ${displayName} @ $${priceNum.toFixed(4)} (${leverage}x, margin $${marginPortion.toFixed(2)})`,
      positionId,
    ]
  );
}

export async function closeInternationalPosition(conn, {
  positionId,
  userId,
  lots,
  price,
  segment,
  skipPolicyCheck = false,
  policyMode = 'exit',
}) {
  const positionIdNum = Number(positionId);
  let lotsNum;
  try {
    lotsNum = assertValidLotsForClose(lots);
  } catch (err) {
    throw Object.assign(new Error(err.message), { status: err.status || 400 });
  }
  const priceNum = Number(price);
  if (!positionIdNum) throw Object.assign(new Error('positionId is required'), { status: 400 });
  if (priceNum <= 0) throw Object.assign(new Error('price must be a positive number'), { status: 400 });

  const [posRows] = await conn.execute(
    `SELECT id, user_id, instrument_token, display_name, market, symbol, side,
            lots, lot_size, avg_price, margin_used, brokerage, product_type,
            created_at AS createdAt, last_added_at AS lastAddedAt, bonus_margin_used AS bonusMarginUsed
     FROM international_positions WHERE id = ? AND user_id = ? AND status = 'open'`,
    [positionIdNum, userId]
  );
  if (!posRows?.length) throw Object.assign(new Error('Position not found or already closed'), { status: 404 });
  const pos = posRows[0];
  const availableLots = Number(pos.lots) || 0;
  if (lotsNum > availableLots + 1e-9) {
    throw Object.assign(new Error(`Cannot close more than ${availableLots} lot(s)`), { status: 400 });
  }

  const lotSize = Number(pos.lot_size) || 1;
  const avgPrice = Number(pos.avg_price) || 0;
  const positionMarginUsed = Number(pos.margin_used) || 0;
  const positionBonusMarginUsed = Number(pos.bonusMarginUsed) || 0;
  const qty = lotsNum * lotSize;
  const pnl = pos.side === 'BUY' ? (priceNum - avgPrice) * qty : (avgPrice - priceNum) * qty;

  await assertPolicyCloseAllowed({
    userId,
    openedAt: policyHoldOpenedAt(pos),
    unrealizedPnl: pnl,
    policyMode,
    skipPolicyCheck,
  });

  const marginRelease = positionMarginUsed * (lotsNum / availableLots);
  const closeFraction = availableLots > 0 ? lotsNum / availableLots : 1;
  const bonusReturn = computeBonusReturn(positionBonusMarginUsed, closeFraction);
  const exitTurnover = priceNum * qty;
  const exitCharges = await calculateOptionExitCharges(exitTurnover, pos.side, { userId, segment });

  const [users] = await conn.execute(
    'SELECT id, main_wallet_balance, loss_limit_percent FROM users WHERE id = ? FOR UPDATE',
    [userId]
  );
  const user = users[0];
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });

  const netCredit = pnl - exitCharges.total;
  await settleTradeExitWallet(conn, userId, {
    mainCredit: netCredit,
    bonusMarginUsed: positionBonusMarginUsed,
    closeFraction,
    refType: 'international_position',
    refId: positionIdNum,
    instrumentLabel: pos.display_name || pos.symbol,
  });
  const paper = await isPaperMode();
  await creditDistributorFromCharges(conn, userId, exitCharges, { paper });

  const remaining = availableLots - lotsNum;
  if (remaining <= 1e-9) {
    await conn.execute(
      "UPDATE international_positions SET lots = 0, margin_used = 0, bonus_margin_used = 0, status = 'closed', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [positionIdNum]
    );
    await cleanupGttsOnFullPositionClose(conn, userId, positionIdNum);
  } else {
    await conn.execute(
      'UPDATE international_positions SET lots = ?, margin_used = margin_used - ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [remaining, marginRelease, positionIdNum]
    );
    await reducePositionBonusMargin(conn, 'international_positions', positionIdNum, bonusReturn);
  }

  const bonusSuffix = bonusReturn > 0 ? ` Bonus returned: ₹${bonusReturn.toFixed(2)}.` : '';
  await conn.execute(
    `INSERT INTO transaction_log (user_id, type, amount, title, description, ref_type, ref_id)
     VALUES (?, 'intl_close', ?, ?, ?, 'international_position', ?)`,
    [userId, netCredit, pnl >= 0 ? 'International close (Profit)' : 'International close (Loss)',
      `Closed ${lotsNum} lot(s) ${pos.side} ${pos.display_name} @ ${priceNum.toFixed(4)}. P&L: ₹${pnl.toFixed(2)}.${marginReleasedSuffix(marginRelease)}${bonusSuffix}`, positionIdNum]
  );
  await bumpMonthlyPnl(conn, userId, pnl);

  return { pnl, netCredit, marginRelease, closedLots: lotsNum };
}

export async function executeInternationalBuy(conn, { userId, market, instrumentId, lots, price }) {
  const m = String(market || '').toLowerCase();
  const inst = await getInternationalInstrument(m, instrumentId);
  if (!inst || !inst.isActive) throw Object.assign(new Error('Invalid or inactive instrument'), { status: 400 });

  const segment = segmentForMarket(m);
  const lotSize = resolveMarketLotSize(m, inst);
  const minOpenLots = resolveMinOpenLots(inst.minLots);
  let lotsNum;
  try {
    lotsNum = assertValidLots(lots);
  } catch (err) {
    throw Object.assign(new Error(err.message), { status: err.status || 400 });
  }
  const priceNum = Number(price);
  if (priceNum <= 0) throw Object.assign(new Error('price must be a positive number'), { status: 400 });

  const token = toLtpToken(m, inst.symbol);
  const netting = await isPositionNettingEnabled(segment);
  let closeLots = 0;
  let openLots = lotsNum;
  let closeResult = null;
  if (netting) {
    const opposite = await findOppositePosition(conn, userId, token, 'BUY');
    ({ closeLots, openLots } = splitNettingLots(lotsNum, opposite ? Number(opposite.lots) : 0));
    if (closeLots > 0) {
      closeResult = await closeInternationalPosition(conn, {
        positionId: opposite.id, userId, lots: closeLots, price: priceNum, segment, skipPolicyCheck: true,
      });
    }
  }
  if (openLots > 0 && openLots < minOpenLots - 1e-6) {
    throw Object.assign(new Error(`Minimum buy quantity is ${minOpenLots} lots`), { status: 400 });
  }
  if (openLots <= 0) return { exitedLots: closeLots, openedLots: 0, pnl: closeResult?.pnl ?? 0 };

  const openTurnover = openLots * lotSize * priceNum;
  const openCharges = await calculateOptionTransactionCharges(openTurnover, 'buy', { userId, segment });
  const { marginPortion, leverage } = await computeBuyMarginRequirement({
    grossExposure: openTurnover, segment, userId, charges: openCharges.total,
  });

  const paper = await isPaperMode();
  const balCol = tradingBalanceColumn(paper);
  const [users] = await conn.execute(`SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`, [userId]);
  const intlBuyMargin = await assertMarginAvailableForTrade(conn, userId, {
    marginRequired: marginPortion, charges: openCharges.total, mainBalance: Number(users[0]?.balance),
  });
  await conn.execute(`UPDATE users SET ${balCol} = ${balCol} - ? WHERE id = ?`, [openCharges.total, userId]);
  await creditDistributorFromCharges(conn, userId, openCharges, { paper });

  const [existing] = await conn.execute(
    `SELECT id, lots, avg_price AS avgPrice, brokerage FROM international_positions
     WHERE user_id = ? AND instrument_token = ? AND side = 'BUY' AND status = 'open' LIMIT 1`,
    [userId, token]
  );

  if (existing?.length) {
    const pos = existing[0];
    const oldLots = Number(pos.lots) || 0;
    const newLots = oldLots + openLots;
    const newAvg = ((oldLots * Number(pos.avgPrice)) + (openLots * priceNum)) / newLots;
    await conn.execute(
      `UPDATE international_positions SET lots = ?, avg_price = ?, brokerage = brokerage + ?, margin_used = margin_used + ?, last_added_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [newLots, newAvg, openCharges.brokerage, marginPortion, pos.id]
    );
    await recordPositionBonusMargin(conn, 'international_positions', pos.id, intlBuyMargin.bonus_used, 'add');
    await logInternationalOpen(conn, {
      userId, side: 'BUY', positionId: pos.id, displayName: inst.name, lots: openLots, priceNum, marginPortion, openCharges, leverage,
    });
    const [updated] = await conn.execute('SELECT * FROM international_positions WHERE id = ?', [pos.id]);
    return { position: updated[0], openedLots: openLots, exitedLots: closeLots, pnl: closeResult?.pnl ?? 0 };
  }

  const [insert] = await conn.execute(
    `INSERT INTO international_positions
      (user_id, market, instrument_id, instrument_token, display_name, symbol, side, lots, lot_size, avg_price, margin_used, product_type, brokerage, status)
     VALUES (?, ?, ?, ?, ?, ?, 'BUY', ?, ?, ?, ?, 'intraday', ?, 'open')`,
    [userId, m, inst.id, token, inst.name, inst.symbol, openLots, lotSize, priceNum, marginPortion, openCharges.brokerage]
  );
  await recordPositionBonusMargin(conn, 'international_positions', insert.insertId, intlBuyMargin.bonus_used, 'set');
  await logInternationalOpen(conn, {
    userId, side: 'BUY', positionId: insert.insertId, displayName: inst.name, lots: openLots, priceNum, marginPortion, openCharges, leverage,
  });
  const [rows] = await conn.execute('SELECT * FROM international_positions WHERE id = ?', [insert.insertId]);
  return { position: rows[0], openedLots: openLots, exitedLots: closeLots, pnl: closeResult?.pnl ?? 0 };
}

export async function executeInternationalSell(conn, { userId, market, instrumentId, lots, price }) {
  const m = String(market || '').toLowerCase();
  const inst = await getInternationalInstrument(m, instrumentId);
  if (!inst || !inst.isActive) throw Object.assign(new Error('Invalid or inactive instrument'), { status: 400 });

  const segment = segmentForMarket(m);
  const lotSize = resolveMarketLotSize(m, inst);
  const minOpenLots = resolveMinOpenLots(inst.minLots);
  let lotsNum;
  try {
    lotsNum = assertValidLots(lots);
  } catch (err) {
    throw Object.assign(new Error(err.message), { status: err.status || 400 });
  }
  const priceNum = Number(price);
  if (priceNum <= 0) throw Object.assign(new Error('price must be a positive number'), { status: 400 });

  const token = toLtpToken(m, inst.symbol);
  const netting = await isPositionNettingEnabled(segment);
  let closeLots = 0;
  let openLots = lotsNum;
  let closeResult = null;
  if (netting) {
    const opposite = await findOppositePosition(conn, userId, token, 'SELL');
    ({ closeLots, openLots } = splitNettingLots(lotsNum, opposite ? Number(opposite.lots) : 0));
    if (closeLots > 0) {
      closeResult = await closeInternationalPosition(conn, {
        positionId: opposite.id, userId, lots: closeLots, price: priceNum, segment, skipPolicyCheck: true,
      });
    }
  }
  if (openLots > 0 && openLots < minOpenLots - 1e-6) {
    throw Object.assign(new Error(`Minimum sell quantity is ${minOpenLots} lots`), { status: 400 });
  }
  if (openLots <= 0) return { exitedLots: closeLots, openedLots: 0, pnl: closeResult?.pnl ?? 0 };

  const openTurnover = openLots * lotSize * priceNum;
  const openCharges = await calculateOptionTransactionCharges(openTurnover, 'sell', { userId, segment });
  const { marginPortion, leverage } = await computeBuyMarginRequirement({
    grossExposure: openTurnover, segment, userId, charges: openCharges.total,
  });

  const paper = await isPaperMode();
  const balCol = tradingBalanceColumn(paper);
  const [users] = await conn.execute(`SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`, [userId]);
  const intlSellMargin = await assertMarginAvailableForTrade(conn, userId, {
    marginRequired: marginPortion, charges: openCharges.total, mainBalance: Number(users[0]?.balance),
  });
  await conn.execute(`UPDATE users SET ${balCol} = ${balCol} - ? WHERE id = ?`, [openCharges.total, userId]);
  await creditDistributorFromCharges(conn, userId, openCharges, { paper });

  const [existing] = await conn.execute(
    `SELECT id, lots, avg_price AS avgPrice, brokerage FROM international_positions
     WHERE user_id = ? AND instrument_token = ? AND side = 'SELL' AND status = 'open' LIMIT 1`,
    [userId, token]
  );

  if (existing?.length) {
    const pos = existing[0];
    const oldLots = Number(pos.lots) || 0;
    const newLots = oldLots + openLots;
    const newAvg = ((oldLots * Number(pos.avgPrice)) + (openLots * priceNum)) / newLots;
    await conn.execute(
      `UPDATE international_positions SET lots = ?, avg_price = ?, brokerage = brokerage + ?, margin_used = margin_used + ?, last_added_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [newLots, newAvg, openCharges.brokerage, marginPortion, pos.id]
    );
    await recordPositionBonusMargin(conn, 'international_positions', pos.id, intlSellMargin.bonus_used, 'add');
    await logInternationalOpen(conn, {
      userId, side: 'SELL', positionId: pos.id, displayName: inst.name, lots: openLots, priceNum, marginPortion, openCharges, leverage,
    });
    const [updated] = await conn.execute('SELECT * FROM international_positions WHERE id = ?', [pos.id]);
    return { position: updated[0], openedLots: openLots, exitedLots: closeLots, pnl: closeResult?.pnl ?? 0 };
  }

  const [insert] = await conn.execute(
    `INSERT INTO international_positions
      (user_id, market, instrument_id, instrument_token, display_name, symbol, side, lots, lot_size, avg_price, margin_used, product_type, brokerage, status)
     VALUES (?, ?, ?, ?, ?, ?, 'SELL', ?, ?, ?, ?, 'intraday', ?, 'open')`,
    [userId, m, inst.id, token, inst.name, inst.symbol, openLots, lotSize, priceNum, marginPortion, openCharges.brokerage]
  );
  await recordPositionBonusMargin(conn, 'international_positions', insert.insertId, intlSellMargin.bonus_used, 'set');
  await logInternationalOpen(conn, {
    userId, side: 'SELL', positionId: insert.insertId, displayName: inst.name, lots: openLots, priceNum, marginPortion, openCharges, leverage,
  });
  const [rows] = await conn.execute('SELECT * FROM international_positions WHERE id = ?', [insert.insertId]);
  return { position: rows[0], openedLots: openLots, exitedLots: closeLots, pnl: closeResult?.pnl ?? 0 };
}

export async function executeMarketBuy(conn, { userId, market, instrumentId, lots, price }) {
  if (!market || market === 'crypto') {
    return executeCryptoBuy(conn, { userId, cryptoInstrumentId: instrumentId, lots, price });
  }
  return executeInternationalBuy(conn, { userId, market, instrumentId, lots, price });
}

export async function executeMarketSell(conn, { userId, market, instrumentId, lots, price }) {
  if (!market || market === 'crypto') {
    return executeCryptoSell(conn, { userId, cryptoInstrumentId: instrumentId, lots, price });
  }
  return executeInternationalSell(conn, { userId, market, instrumentId, lots, price });
}

export async function getMarketInstrument(market, instrumentId) {
  if (!market || market === 'crypto') return getCryptoInstrument(instrumentId);
  return getInternationalInstrument(market, instrumentId);
}

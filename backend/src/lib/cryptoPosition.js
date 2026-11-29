import { query, getConnection } from '../db/index.js';
import { cryptoToken } from '../cryptoTickEngine.js';
import { getCryptoSpreadPrice, parseCryptoToken } from '../cryptoTickEngine.js';
import {
  computeBuyMarginRequirement,
  assertMarginAvailableForTrade,
  getLeverageSettings,
  getLeverageMultiplier,
  computeLeveragedMargin,
} from './leverage.js';
import { calculateOptionTransactionCharges, calculateOptionExitCharges, creditDistributorFromCharges } from './tradingTaxes.js';
import { isPaperMode, tradingBalanceColumn } from './paperTrading.js';
import { assertPolicyCloseAllowed, policyHoldOpenedAt } from './tradingPolicy.js';
import { assertValidLots, snapLotsToStep, resolveMinOpenLots, assertValidLotsForClose } from './lotStep.js';
import { resolveCryptoLotSize } from './marketLotSize.js';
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

const SEGMENT = 'crypto';

async function logCryptoOpen(conn, {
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
  const logType = isBuy ? 'crypto_buy' : 'crypto_sell';
  await conn.execute(
    `INSERT INTO transaction_log (user_id, type, amount, title, description, ref_type, ref_id)
     VALUES (?, ?, ?, ?, ?, 'crypto_position', ?)`,
    [
      userId,
      logType,
      -(openCharges.total),
      isBuy ? 'Crypto buy' : 'Crypto sell',
      `${isBuy ? 'Bought' : 'Sold'} ${lots} lot(s) ${side} ${displayName} @ $${priceNum.toFixed(4)} (${leverage}x, margin $${marginPortion.toFixed(2)})`,
      positionId,
    ]
  );
}

export function roundCryptoLots(lots, decimals = 8) {
  const d = Math.min(12, Math.max(0, Number(decimals) || 8));
  const factor = 10 ** d;
  return Math.round(Number(lots) * factor) / factor;
}

export async function getCryptoInstrument(cryptoInstrumentId) {
  const rows = await query(
    `SELECT id, name, symbol, lot_size AS lotSize, price_precision AS pricePrecision,
            qty_precision AS qtyPrecision, min_qty AS minQty, spread_deviation AS spreadDeviation,
            tradingview_symbol AS tradingviewSymbol, is_active AS isActive
     FROM crypto_instruments WHERE id = ?`,
    [cryptoInstrumentId]
  );
  return rows?.[0] || null;
}

export async function isCryptoEnabledForUser(userId) {
  const rows = await query('SELECT enable_crypto AS enableCrypto FROM users WHERE id = ?', [userId]);
  return rows?.[0]?.enableCrypto !== 0;
}

async function findOppositeCryptoPosition(conn, userId, instrumentToken, side) {
  const opposite = side === 'BUY' ? 'SELL' : 'BUY';
  const [rows] = await conn.execute(
    `SELECT id, lots, avg_price AS avgPrice, brokerage, margin_used AS marginUsed, lot_size AS lotSize, side
     FROM crypto_positions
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

export async function closeCryptoPosition(conn, {
  positionId,
  userId,
  lots,
  price,
  skipPolicyCheck = false,
  policyMode = 'exit',
  adminNote = '',
}) {
  const positionIdNum = Number(positionId);
  let lotsNum;
  try {
    lotsNum = assertValidLotsForClose(lots);
  } catch (err) {
    throw Object.assign(new Error(err.message), { status: err.status || 400 });
  }
  const priceNum = Number(price);

  if (!positionIdNum) {
    throw Object.assign(new Error('positionId is required'), { status: 400 });
  }
  if (priceNum <= 0 || !Number.isFinite(priceNum)) {
    throw Object.assign(new Error('price must be a positive number'), { status: 400 });
  }

  const [posRows] = await conn.execute(
    `SELECT id, user_id, instrument_token, display_name, crypto_instrument_id, symbol, side,
            lots, lot_size, avg_price, margin_used, brokerage, product_type,
            created_at AS createdAt, last_added_at AS lastAddedAt, bonus_margin_used AS bonusMarginUsed
     FROM crypto_positions WHERE id = ? AND user_id = ? AND status = 'open'`,
    [positionIdNum, userId]
  );
  if (!posRows?.length) {
    throw Object.assign(new Error('Position not found or already closed'), { status: 404 });
  }
  const pos = posRows[0];
  const availableLots = Number(pos.lots) || 0;
  const lotSize = Number(pos.lot_size) || 1;
  const avgPrice = Number(pos.avg_price) || 0;
  const positionMarginUsed = Number(pos.margin_used) || 0;
  const positionBonusMarginUsed = Number(pos.bonusMarginUsed) || 0;

  if (lotsNum > availableLots + 1e-9) {
    throw Object.assign(new Error(`Cannot close more than ${availableLots} lot(s)`), { status: 400 });
  }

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
  const exitCharges = await calculateOptionExitCharges(exitTurnover, pos.side, { userId, segment: SEGMENT });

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
    refType: 'crypto_position',
    refId: positionIdNum,
    instrumentLabel: pos.display_name || pos.symbol,
  });
  const paper = await isPaperMode();
  await creditDistributorFromCharges(conn, userId, exitCharges, { paper });

  const remaining = availableLots - lotsNum;
  if (remaining <= 1e-9) {
    await conn.execute(
      "UPDATE crypto_positions SET lots = 0, margin_used = 0, bonus_margin_used = 0, status = 'closed', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [positionIdNum]
    );
    await cleanupGttsOnFullPositionClose(conn, userId, positionIdNum);
  } else {
    await conn.execute(
      'UPDATE crypto_positions SET lots = ?, margin_used = margin_used - ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [remaining, marginRelease, positionIdNum]
    );
    await reducePositionBonusMargin(conn, 'crypto_positions', positionIdNum, bonusReturn);
  }

  const bonusSuffix = bonusReturn > 0 ? ` Bonus returned: ₹${bonusReturn.toFixed(2)}.` : '';
  await conn.execute(
    `INSERT INTO transaction_log (user_id, type, amount, title, description, ref_type, ref_id)
     VALUES (?, 'crypto_close', ?, ?, ?, 'crypto_position', ?)`,
    [
      userId,
      netCredit,
      pnl >= 0 ? 'Crypto close (Profit)' : 'Crypto close (Loss)',
      `Closed ${lotsNum} lot(s) ${pos.side} ${pos.display_name} @ $${priceNum.toFixed(4)}. P&L: $${pnl.toFixed(2)}.${marginReleasedSuffix(marginRelease, '$')}${bonusSuffix}${adminNote}`,
      positionIdNum,
    ]
  );
  await bumpMonthlyPnl(conn, userId, pnl);

  return { pnl, netCredit, marginRelease, closedLots: lotsNum };
}

export async function executeCryptoBuy(conn, {
  userId,
  cryptoInstrumentId,
  lots,
  price,
}) {
  const inst = await getCryptoInstrument(cryptoInstrumentId);
  if (!inst || !inst.isActive) {
    throw Object.assign(new Error('Invalid or inactive crypto instrument'), { status: 400 });
  }

  const enabled = await isCryptoEnabledForUser(userId);
  if (!enabled) throw Object.assign(new Error('Crypto trading is not enabled for your account'), { status: 403 });

  const lotSize = resolveCryptoLotSize(inst);
  const minOpenLots = inst.minQty != null
    ? Math.max(0.1, snapLotsToStep(Number(inst.minQty) / lotSize))
    : resolveMinOpenLots(null);
  let lotsNum;
  try {
    lotsNum = assertValidLots(lots);
  } catch (err) {
    throw Object.assign(new Error(err.message), { status: err.status || 400 });
  }
  const priceNum = Number(price);
  if (priceNum <= 0) throw Object.assign(new Error('price must be a positive number'), { status: 400 });

  const token = cryptoToken(inst.symbol);
  const displayName = inst.name;
  const netting = await isPositionNettingEnabled('crypto');
  let closeLots = 0;
  let openLots = lotsNum;
  let closeResult = null;
  if (netting) {
    const opposite = await findOppositeCryptoPosition(conn, userId, token, 'BUY');
    ({ closeLots, openLots } = splitNettingLots(lotsNum, opposite ? Number(opposite.lots) : 0));
    if (closeLots > 0) {
      closeResult = await closeCryptoPosition(conn, {
        positionId: opposite.id,
        userId,
        lots: closeLots,
        price: priceNum,
        skipPolicyCheck: true,
      });
    }
  }

  if (openLots > 0 && openLots < minOpenLots - 1e-6) {
    throw Object.assign(new Error(`Minimum buy quantity is ${minOpenLots} lots`), { status: 400 });
  }

  if (openLots <= 0) {
    return { exitedLots: closeLots, openedLots: 0, closed: true, pnl: closeResult?.pnl ?? 0 };
  }

  const openTurnover = openLots * lotSize * priceNum;
  const openCharges = await calculateOptionTransactionCharges(openTurnover, 'buy', { userId, segment: SEGMENT });
  const { marginPortion, totalRequired, leverage } = await computeBuyMarginRequirement({
    grossExposure: openTurnover,
    segment: SEGMENT,
    userId,
    charges: openCharges.total,
  });

  const paper = await isPaperMode();
  const balCol = tradingBalanceColumn(paper);
  const [users] = await conn.execute(`SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`, [userId]);
  const user = users[0];
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });

  const marginResult = await assertMarginAvailableForTrade(conn, userId, {
    marginRequired: marginPortion,
    charges: openCharges.total,
    mainBalance: Number(user.balance),
  });

  await conn.execute(`UPDATE users SET ${balCol} = ${balCol} - ? WHERE id = ?`, [openCharges.total, userId]);
  await creditDistributorFromCharges(conn, userId, openCharges, { paper });

  const [existing] = await conn.execute(
    `SELECT id, lots, avg_price AS avgPrice, brokerage FROM crypto_positions
     WHERE user_id = ? AND instrument_token = ? AND side = 'BUY' AND status = 'open' LIMIT 1`,
    [userId, token]
  );

  if (existing?.length) {
    const pos = existing[0];
    const oldLots = Number(pos.lots) || 0;
    const newLots = oldLots + openLots;
    const newAvg = ((oldLots * Number(pos.avgPrice)) + (openLots * priceNum)) / newLots;
    await conn.execute(
      `UPDATE crypto_positions SET lots = ?, avg_price = ?, brokerage = brokerage + ?, margin_used = margin_used + ?, last_added_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [newLots, newAvg, openCharges.brokerage, marginPortion, pos.id]
    );
    await recordPositionBonusMargin(conn, 'crypto_positions', pos.id, marginResult.bonus_used, 'add');
    await logCryptoOpen(conn, {
      userId, side: 'BUY', positionId: pos.id, displayName, lots: openLots, priceNum, marginPortion, openCharges, leverage,
    });
    const [updated] = await conn.execute('SELECT * FROM crypto_positions WHERE id = ?', [pos.id]);
    return { position: updated[0], openedLots: openLots, exitedLots: closeLots, pnl: closeResult?.pnl ?? 0 };
  }

  const [insert] = await conn.execute(
    `INSERT INTO crypto_positions
      (user_id, crypto_instrument_id, instrument_token, display_name, symbol, side, lots, lot_size, avg_price, margin_used, product_type, brokerage, status)
     VALUES (?, ?, ?, ?, ?, 'BUY', ?, ?, ?, ?, 'intraday', ?, 'open')`,
    [userId, inst.id, token, displayName, inst.symbol, openLots, lotSize, priceNum, marginPortion, openCharges.brokerage]
  );

  await recordPositionBonusMargin(conn, 'crypto_positions', insert.insertId, marginResult.bonus_used, 'set');

  await logCryptoOpen(conn, {
    userId, side: 'BUY', positionId: insert.insertId, displayName, lots: openLots, priceNum, marginPortion, openCharges, leverage,
  });

  const [rows] = await conn.execute('SELECT * FROM crypto_positions WHERE id = ?', [insert.insertId]);
  return { position: rows[0], openedLots: openLots, exitedLots: closeLots, pnl: closeResult?.pnl ?? 0 };
}

export async function executeCryptoSell(conn, {
  userId,
  cryptoInstrumentId,
  lots,
  price,
}) {
  const inst = await getCryptoInstrument(cryptoInstrumentId);
  if (!inst || !inst.isActive) {
    throw Object.assign(new Error('Invalid or inactive crypto instrument'), { status: 400 });
  }

  const enabled = await isCryptoEnabledForUser(userId);
  if (!enabled) throw Object.assign(new Error('Crypto trading is not enabled for your account'), { status: 403 });

  const lotSize = resolveCryptoLotSize(inst);
  const minOpenLots = inst.minQty != null
    ? Math.max(0.1, snapLotsToStep(Number(inst.minQty) / lotSize))
    : resolveMinOpenLots(null);
  let lotsNum;
  try {
    lotsNum = assertValidLots(lots);
  } catch (err) {
    throw Object.assign(new Error(err.message), { status: err.status || 400 });
  }
  const priceNum = Number(price);
  if (priceNum <= 0) throw Object.assign(new Error('price must be a positive number'), { status: 400 });

  const token = cryptoToken(inst.symbol);
  const displayName = inst.name;
  const netting = await isPositionNettingEnabled('crypto');
  let closeLots = 0;
  let openLots = lotsNum;
  let closeResult = null;
  if (netting) {
    const opposite = await findOppositeCryptoPosition(conn, userId, token, 'SELL');
    ({ closeLots, openLots } = splitNettingLots(lotsNum, opposite ? Number(opposite.lots) : 0));
    if (closeLots > 0) {
      closeResult = await closeCryptoPosition(conn, {
        positionId: opposite.id,
        userId,
        lots: closeLots,
        price: priceNum,
        skipPolicyCheck: true,
      });
    }
  }

  if (openLots > 0 && openLots < minOpenLots - 1e-6) {
    throw Object.assign(new Error(`Minimum sell quantity is ${minOpenLots} lots`), { status: 400 });
  }

  if (openLots <= 0) {
    return { exitedLots: closeLots, openedLots: 0, closed: true, pnl: closeResult?.pnl ?? 0 };
  }

  const openTurnover = openLots * lotSize * priceNum;
  const openCharges = await calculateOptionTransactionCharges(openTurnover, 'sell', { userId, segment: SEGMENT });
  const { marginPortion, leverage } = await computeBuyMarginRequirement({
    grossExposure: openTurnover,
    segment: SEGMENT,
    userId,
    charges: openCharges.total,
  });

  const paper = await isPaperMode();
  const balCol = tradingBalanceColumn(paper);
  const [users] = await conn.execute(`SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`, [userId]);
  const user = users[0];
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });

  const sellMarginResult = await assertMarginAvailableForTrade(conn, userId, {
    marginRequired: marginPortion,
    charges: openCharges.total,
    mainBalance: Number(user.balance),
  });

  await conn.execute(`UPDATE users SET ${balCol} = ${balCol} - ? WHERE id = ?`, [openCharges.total, userId]);
  await creditDistributorFromCharges(conn, userId, openCharges, { paper });

  const [existing] = await conn.execute(
    `SELECT id, lots, avg_price AS avgPrice, brokerage FROM crypto_positions
     WHERE user_id = ? AND instrument_token = ? AND side = 'SELL' AND status = 'open' LIMIT 1`,
    [userId, token]
  );

  if (existing?.length) {
    const pos = existing[0];
    const oldLots = Number(pos.lots) || 0;
    const newLots = oldLots + openLots;
    const newAvg = ((oldLots * Number(pos.avgPrice)) + (openLots * priceNum)) / newLots;
    await conn.execute(
      `UPDATE crypto_positions SET lots = ?, avg_price = ?, brokerage = brokerage + ?, margin_used = margin_used + ?, last_added_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [newLots, newAvg, openCharges.brokerage, marginPortion, pos.id]
    );
    await recordPositionBonusMargin(conn, 'crypto_positions', pos.id, sellMarginResult.bonus_used, 'add');
    await logCryptoOpen(conn, {
      userId, side: 'SELL', positionId: pos.id, displayName, lots: openLots, priceNum, marginPortion, openCharges, leverage,
    });
    const [updated] = await conn.execute('SELECT * FROM crypto_positions WHERE id = ?', [pos.id]);
    return { position: updated[0], openedLots: openLots, exitedLots: closeLots, pnl: closeResult?.pnl ?? 0 };
  }

  const [insert] = await conn.execute(
    `INSERT INTO crypto_positions
      (user_id, crypto_instrument_id, instrument_token, display_name, symbol, side, lots, lot_size, avg_price, margin_used, product_type, brokerage, status)
     VALUES (?, ?, ?, ?, ?, 'SELL', ?, ?, ?, ?, 'intraday', ?, 'open')`,
    [userId, inst.id, token, displayName, inst.symbol, openLots, lotSize, priceNum, marginPortion, openCharges.brokerage]
  );

  await recordPositionBonusMargin(conn, 'crypto_positions', insert.insertId, sellMarginResult.bonus_used, 'set');

  await logCryptoOpen(conn, {
    userId, side: 'SELL', positionId: insert.insertId, displayName, lots: openLots, priceNum, marginPortion, openCharges, leverage,
  });

  const [rows] = await conn.execute('SELECT * FROM crypto_positions WHERE id = ?', [insert.insertId]);
  return { position: rows[0], openedLots: openLots, exitedLots: closeLots, pnl: closeResult?.pnl ?? 0 };
}

export function mapCryptoPositionRow(row, ltp = null) {
  if (!row) return row;
  const lots = Number(row.lots) || 0;
  const lotSize = Number(row.lot_size ?? row.lotSize) || 1;
  const avg = Number(row.avg_price ?? row.avgPrice) || 0;
  const side = row.side || 'BUY';
  const qty = lots * lotSize;
  let pnl = null;
  if (ltp != null && Number.isFinite(Number(ltp))) {
    const l = Number(ltp);
    pnl = side === 'SELL' ? (avg - l) * qty : (l - avg) * qty;
  }
  const spreadDeviation = Number(row.spread_deviation ?? row.spreadDeviation) || 0;
  return {
    id: row.id,
    kind: 'crypto',
    segment: 'CRYPTO',
    instrumentToken: row.instrument_token ?? row.instrumentToken,
    displayName: row.display_name ?? row.displayName,
    symbol: row.symbol,
    cryptoInstrumentId: row.crypto_instrument_id ?? row.cryptoInstrumentId,
    side,
    lots,
    lotSize,
    quantity: qty,
    avgPrice: avg,
    marginUsed: Number(row.margin_used ?? row.marginUsed) || 0,
    productType: row.product_type ?? row.productType ?? 'intraday',
    status: row.status,
    pnl,
    spreadDeviation,
    tradingviewSymbol: row.tradingviewSymbol ?? row.tradingview_symbol ?? null,
  };
}

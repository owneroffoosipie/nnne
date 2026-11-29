import { isPaperMode, stockBalanceColumn } from './paperTrading.js';
import {
  computeBuyMarginRequirement,
  assertMarginAvailableForTrade,
} from './leverage.js';
import { isPositionNettingEnabled } from './positionNetting.js';
import {
  calculateStockTransactionCharges,
  deductTradeCharges,
} from './tradingTaxes.js';
import { bumpMonthlyPnl } from './monthlyPnl.js';
import { cleanupGttsOnFullPositionClose } from './gttPositionCleanup.js';
import { marginReleasedSuffix } from './transactionLogText.js';
import {
  settleTradeExitWallet,
  computeBonusReturn,
  reducePositionBonusMargin,
  recordPositionBonusMargin,
} from './bonusWallet.js';

/**
 * Open a stock position without colliding with a closed row for the same instrument.
 * Prefer reopening the latest closed row; otherwise INSERT (open-only unique after mig 074).
 */
export async function insertOrReopenStockPosition(conn, {
  userId,
  instrumentId,
  quantity,
  avgPrice,
  side = 'BUY',
  marginUsed = 0,
  productType = 'intraday',
}) {
  const qty = Math.max(0, Number(quantity) || 0);
  const avg = Number(avgPrice) || 0;
  const margin = Math.max(0, Number(marginUsed) || 0);
  const sideNorm = String(side || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
  const uid = Number(userId);
  const iid = Number(instrumentId);

  const [openRows] = await conn.execute(
    `SELECT id FROM stock_positions
     WHERE user_id = ? AND instrument_id = ? AND status = 'open' AND side = ?
     LIMIT 1 FOR UPDATE`,
    [uid, iid, sideNorm]
  );
  if (openRows.length > 0) {
    await conn.execute(
      `UPDATE stock_positions
       SET quantity = ?, avg_price = ?, side = ?, margin_used = ?, product_type = ?,
           status = 'open', created_at = CURRENT_TIMESTAMP, last_added_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [qty, avg, sideNorm, margin, productType, openRows[0].id]
    );
    return openRows[0].id;
  }

  const [closedRows] = await conn.execute(
    `SELECT id FROM stock_positions
     WHERE user_id = ? AND instrument_id = ? AND status = 'closed' AND side = ?
     ORDER BY id DESC LIMIT 1 FOR UPDATE`,
    [uid, iid, sideNorm]
  );
  if (closedRows.length > 0) {
    await conn.execute(
      `UPDATE stock_positions
       SET quantity = ?, avg_price = ?, side = ?, margin_used = ?, product_type = ?,
           status = 'open', created_at = CURRENT_TIMESTAMP, last_added_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [qty, avg, sideNorm, margin, productType, closedRows[0].id]
    );
    return closedRows[0].id;
  }

  try {
    const [ins] = await conn.execute(
      `INSERT INTO stock_positions
         (user_id, instrument_id, quantity, avg_price, side, margin_used, product_type, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open')`,
      [uid, iid, qty, avg, sideNorm, margin, productType]
    );
    return ins.insertId;
  } catch (err) {
    // Legacy UNIQUE(user_id, instrument_id) or open-only unique race — reopen existing row.
    if (err?.code !== 'ER_DUP_ENTRY') throw err;
    const [anyRows] = await conn.execute(
      `SELECT id FROM stock_positions WHERE user_id = ? AND instrument_id = ? ORDER BY id DESC LIMIT 1 FOR UPDATE`,
      [uid, iid]
    );
    if (!anyRows.length) throw err;
    await conn.execute(
      `UPDATE stock_positions
       SET quantity = ?, avg_price = ?, side = ?, margin_used = ?, product_type = ?,
           status = 'open', created_at = CURRENT_TIMESTAMP, last_added_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [qty, avg, sideNorm, margin, productType, anyRows[0].id]
    );
    return anyRows[0].id;
  }
}

/** Settle P&L when closing a long stock/index position. */
export async function closeStockLong(conn, {
  userId,
  user,
  positionId,
  instrumentName,
  availableQty,
  avgPrice,
  positionMarginUsed,
  positionBonusMarginUsed = 0,
  closeQty,
  prc,
  paper,
  skipPolicyCheck = false,
  policyMode = 'exit',
  policyHoldAt,
}) {
  const costBasis = avgPrice * closeQty;
  const saleAmount = prc * closeQty;
  const pnl = saleAmount - costBasis;
  if (!skipPolicyCheck && policyHoldAt) {
    const { assertPolicyCloseAllowed } = await import('./tradingPolicy.js');
    await assertPolicyCloseAllowed({
      userId,
      openedAt: policyHoldAt,
      unrealizedPnl: pnl,
      policyMode,
      skipPolicyCheck,
    });
  }
  const marginRelease = positionMarginUsed > 0 ? positionMarginUsed * (closeQty / availableQty) : 0;
  const closeFraction = availableQty > 0 ? closeQty / availableQty : 1;
  const bonusReturn = computeBonusReturn(positionBonusMarginUsed, closeFraction);

  await settleTradeExitWallet(conn, userId, {
    mainCredit: pnl,
    bonusMarginUsed: positionBonusMarginUsed,
    closeFraction,
    refType: 'stock_position',
    refId: positionId,
    instrumentLabel: instrumentName,
  });

  const turnover = prc * closeQty;
  const exitCharges = await calculateStockTransactionCharges(turnover, 'sell', { userId, segment: 'stocks' });
  await deductTradeCharges(conn, userId, exitCharges, { paper });

  const newQty = availableQty - closeQty;
  if (newQty <= 0) {
    await conn.execute(
      "UPDATE stock_positions SET quantity = 0, margin_used = 0, bonus_margin_used = 0, status = 'closed', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [positionId]
    );
    await cleanupGttsOnFullPositionClose(conn, userId, positionId);
  } else {
    await conn.execute(
      'UPDATE stock_positions SET quantity = ?, margin_used = GREATEST(0, margin_used - ?), updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [newQty, marginRelease, positionId]
    );
    await reducePositionBonusMargin(conn, 'stock_positions', positionId, bonusReturn);
  }

  const logTitle = pnl >= 0 ? 'Stock sell (Profit booked)' : 'Stock sell (Loss booked)';
  const bonusSuffix = bonusReturn > 0 ? ` Bonus returned: ₹${bonusReturn.toFixed(2)}.` : '';
  await conn.execute(
    `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
     VALUES (?, 'stock_sell', ?, ?, ?, 'stock_position', ?)`,
    [
      userId,
      logTitle,
      `Sold ${closeQty} share${closeQty > 1 ? 's' : ''} of ${instrumentName} @ ₹${prc.toFixed(2)}${pnl >= 0 ? ` (Profit ₹${pnl.toFixed(2)})` : ` (Loss ₹${Math.abs(pnl).toFixed(2)})`}${marginReleasedSuffix(marginRelease)}${bonusSuffix}`,
      pnl,
      positionId,
    ]
  );
  await bumpMonthlyPnl(conn, userId, pnl);

  return { pnl, remainingQty: newQty };
}

/** Open or add to a short stock/index position with leverage. */
export async function openStockShort(conn, {
  userId,
  instrumentId,
  instrumentName,
  qty,
  prc,
  paper,
}) {
  const grossExposure = qty * prc;
  const openCharges = await calculateStockTransactionCharges(grossExposure, 'sell', { userId, segment: 'stocks' });
  const { marginPortion, leverage } = await computeBuyMarginRequirement({
    grossExposure,
    segment: 'stocks',
    userId,
    charges: openCharges.total,
  });

  const balCol = stockBalanceColumn(paper);
  const [users] = await conn.execute(
    `SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`,
    [userId]
  );
  if (!users[0]) {
    throw Object.assign(new Error('User not found'), { status: 404 });
  }
  const marginResult = await assertMarginAvailableForTrade(conn, userId, {
    marginRequired: marginPortion,
    charges: openCharges.total,
    mainBalance: Number(users[0].balance),
  });

  const [existing] = await conn.execute(
    `SELECT id, quantity, avg_price AS avgPrice, margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed, side
     FROM stock_positions WHERE user_id = ? AND instrument_id = ? AND status = 'open' AND side = 'SELL' FOR UPDATE`,
    [userId, instrumentId]
  );

  let positionId;
  if (existing.length > 0) {
    const pos = existing[0];
    positionId = pos.id;
    const oldQty = Number(pos.quantity) || 0;
    const oldAvg = Number(pos.avgPrice) || 0;
    const newQty = oldQty + qty;
    const newAvg = (oldQty * oldAvg + qty * prc) / newQty;
    await conn.execute(
      `UPDATE stock_positions SET quantity = ?, avg_price = ?, margin_used = margin_used + ?, last_added_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [newQty, newAvg, marginPortion, pos.id]
    );
  } else {
    positionId = await insertOrReopenStockPosition(conn, {
      userId,
      instrumentId,
      quantity: qty,
      avgPrice: prc,
      side: 'SELL',
      marginUsed: marginPortion,
      productType: 'intraday',
    });
  }

  await recordPositionBonusMargin(
    conn,
    'stock_positions',
    positionId,
    marginResult.bonus_used,
    existing.length > 0 ? 'add' : 'set'
  );

  if (openCharges.total > 0) {
    await deductTradeCharges(conn, userId, openCharges, { paper });
  }

  await conn.execute(
    `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
     VALUES (?, 'stock_sell', ?, ?, ?, 'stock_position', ?)`,
    [
      userId,
      'Stock short (open)',
      `Short ${qty} share${qty > 1 ? 's' : ''} of ${instrumentName} @ ₹${prc.toFixed(2)} (${leverage}x, margin ₹${marginPortion.toFixed(2)})`,
      -openCharges.total,
      positionId,
    ]
  );

  return { positionId, marginPortion, leverage };
}

/** Close short when buying to cover. */
export async function closeStockShort(conn, {
  userId,
  user,
  positionId,
  instrumentName,
  availableQty,
  avgPrice,
  positionMarginUsed,
  positionBonusMarginUsed = 0,
  closeQty,
  prc,
  paper,
  skipPolicyCheck = false,
  policyMode = 'exit',
  policyHoldAt,
}) {
  const pnl = (avgPrice - prc) * closeQty;
  if (!skipPolicyCheck && policyHoldAt) {
    const { assertPolicyCloseAllowed } = await import('./tradingPolicy.js');
    await assertPolicyCloseAllowed({
      userId,
      openedAt: policyHoldAt,
      unrealizedPnl: pnl,
      policyMode,
      skipPolicyCheck,
    });
  }
  const marginRelease = positionMarginUsed > 0 ? positionMarginUsed * (closeQty / availableQty) : 0;
  const closeFraction = availableQty > 0 ? closeQty / availableQty : 1;
  const bonusReturn = computeBonusReturn(positionBonusMarginUsed, closeFraction);

  await settleTradeExitWallet(conn, userId, {
    mainCredit: pnl,
    bonusMarginUsed: positionBonusMarginUsed,
    closeFraction,
    refType: 'stock_position',
    refId: positionId,
    instrumentLabel: instrumentName,
  });

  const turnover = prc * closeQty;
  const exitCharges = await calculateStockTransactionCharges(turnover, 'buy', { userId, segment: 'stocks' });
  await deductTradeCharges(conn, userId, exitCharges, { paper });

  const newQty = availableQty - closeQty;
  if (newQty <= 0) {
    await conn.execute(
      "UPDATE stock_positions SET quantity = 0, margin_used = 0, bonus_margin_used = 0, status = 'closed', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [positionId]
    );
    await cleanupGttsOnFullPositionClose(conn, userId, positionId);
  } else {
    await conn.execute(
      'UPDATE stock_positions SET quantity = ?, margin_used = GREATEST(0, margin_used - ?), updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [newQty, marginRelease, positionId]
    );
    await reducePositionBonusMargin(conn, 'stock_positions', positionId, bonusReturn);
  }

  const bonusSuffix = bonusReturn > 0 ? ` Bonus returned: ₹${bonusReturn.toFixed(2)}.` : '';
  await conn.execute(
    `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
     VALUES (?, 'stock_buy', ?, ?, ?, 'stock_position', ?)`,
    [
      userId,
      pnl >= 0 ? 'Stock cover (Profit booked)' : 'Stock cover (Loss booked)',
      `Covered ${closeQty} share${closeQty > 1 ? 's' : ''} short of ${instrumentName} @ ₹${prc.toFixed(2)}. P&L: ₹${pnl.toFixed(2)}.${marginReleasedSuffix(marginRelease)}${bonusSuffix}`,
      pnl,
      positionId,
    ]
  );
  await bumpMonthlyPnl(conn, userId, pnl);

  return { pnl, remainingQty: newQty };
}

function splitOrderQty(requestQty, oppositeQty) {
  const req = Math.max(0, Number(requestQty) || 0);
  const opp = Math.max(0, Number(oppositeQty) || 0);
  const closeQty = Math.min(req, opp);
  return { closeQty, openQty: req - closeQty };
}

/** Close US stock long (exit or reduce). */
export async function closeUsStockLong(conn, {
  userId,
  user,
  positionId,
  instrumentName,
  availableQty,
  avgPrice,
  positionMarginUsed,
  positionBonusMarginUsed = 0,
  closeQty,
  prc,
  skipPolicyCheck = false,
  policyMode = 'exit',
  createdAt,
  lastAddedAt,
}) {
  const pnl = (prc - avgPrice) * closeQty;
  if (!skipPolicyCheck) {
    const { assertPolicyCloseAllowed, policyHoldOpenedAt } = await import('./tradingPolicy.js');
    await assertPolicyCloseAllowed({
      userId,
      openedAt: policyHoldOpenedAt({ createdAt, lastAddedAt }),
      unrealizedPnl: pnl,
      policyMode,
      skipPolicyCheck,
    });
  }

  const marginRelease = positionMarginUsed > 0 ? positionMarginUsed * (closeQty / availableQty) : 0;
  const closeFraction = availableQty > 0 ? closeQty / availableQty : 1;
  const bonusReturn = computeBonusReturn(positionBonusMarginUsed, closeFraction);

  await settleTradeExitWallet(conn, userId, {
    mainCredit: pnl,
    bonusMarginUsed: positionBonusMarginUsed,
    closeFraction,
    refType: 'us_stock_position',
    refId: positionId,
    instrumentLabel: instrumentName,
  });

  const remaining = availableQty - closeQty;
  if (remaining <= 0) {
    await conn.execute(
      "UPDATE us_stock_positions SET quantity = 0, margin_used = 0, bonus_margin_used = 0, status = 'closed', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [positionId]
    );
    await cleanupGttsOnFullPositionClose(conn, userId, positionId);
  } else {
    await conn.execute(
      'UPDATE us_stock_positions SET quantity = ?, margin_used = GREATEST(0, margin_used - ?), updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [remaining, marginRelease, positionId]
    );
    await reducePositionBonusMargin(conn, 'us_stock_positions', positionId, bonusReturn);
  }

  const turnover = prc * closeQty;
  const exitCharges = await calculateStockTransactionCharges(turnover, 'sell', { userId, segment: 'us_stocks' });
  const paper = await isPaperMode();
  await deductTradeCharges(conn, userId, exitCharges, { paper });

  const bonusSuffix = bonusReturn > 0 ? ` Bonus returned: ₹${bonusReturn.toFixed(2)}.` : '';
  await conn.execute(
    `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
     VALUES (?, 'us_stock_sell', ?, ?, ?, 'us_stock_position', ?)`,
    [
      userId,
      pnl >= 0 ? 'US stock sell (Profit booked)' : 'US stock sell (Loss booked)',
      `Sold ${closeQty} share${closeQty > 1 ? 's' : ''} of ${instrumentName} @ ₹${prc.toFixed(2)}. P&L: ₹${pnl.toFixed(2)}.${marginReleasedSuffix(marginRelease, '₹')}${bonusSuffix}`,
      pnl,
      positionId,
    ]
  );
  await bumpMonthlyPnl(conn, userId, pnl);

  return { pnl, remainingQty: remaining, marginRelease };
}

/** Close US stock short when buying to cover. */
export async function closeUsStockShort(conn, {
  userId,
  user,
  positionId,
  instrumentName,
  availableQty,
  avgPrice,
  positionMarginUsed,
  positionBonusMarginUsed = 0,
  closeQty,
  prc,
  skipPolicyCheck = false,
  policyMode = 'exit',
  createdAt,
  lastAddedAt,
}) {
  const pnl = (avgPrice - prc) * closeQty;
  if (!skipPolicyCheck) {
    const { assertPolicyCloseAllowed, policyHoldOpenedAt } = await import('./tradingPolicy.js');
    await assertPolicyCloseAllowed({
      userId,
      openedAt: policyHoldOpenedAt({ createdAt, lastAddedAt }),
      unrealizedPnl: pnl,
      policyMode,
      skipPolicyCheck,
    });
  }

  const marginRelease = positionMarginUsed > 0 ? positionMarginUsed * (closeQty / availableQty) : 0;
  const closeFraction = availableQty > 0 ? closeQty / availableQty : 1;
  const bonusReturn = computeBonusReturn(positionBonusMarginUsed, closeFraction);

  await settleTradeExitWallet(conn, userId, {
    mainCredit: pnl,
    bonusMarginUsed: positionBonusMarginUsed,
    closeFraction,
    refType: 'us_stock_position',
    refId: positionId,
    instrumentLabel: instrumentName,
  });

  const remaining = availableQty - closeQty;
  if (remaining <= 0) {
    await conn.execute(
      "UPDATE us_stock_positions SET quantity = 0, margin_used = 0, bonus_margin_used = 0, status = 'closed', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [positionId]
    );
    await cleanupGttsOnFullPositionClose(conn, userId, positionId);
  } else {
    await conn.execute(
      'UPDATE us_stock_positions SET quantity = ?, margin_used = GREATEST(0, margin_used - ?), updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [remaining, marginRelease, positionId]
    );
    await reducePositionBonusMargin(conn, 'us_stock_positions', positionId, bonusReturn);
  }

  const turnover = prc * closeQty;
  const exitCharges = await calculateStockTransactionCharges(turnover, 'buy', { userId, segment: 'us_stocks' });
  const paper = await isPaperMode();
  await deductTradeCharges(conn, userId, exitCharges, { paper });

  const bonusSuffix = bonusReturn > 0 ? ` Bonus returned: ₹${bonusReturn.toFixed(2)}.` : '';
  await conn.execute(
    `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
     VALUES (?, 'us_stock_buy', ?, ?, ?, 'us_stock_position', ?)`,
    [
      userId,
      pnl >= 0 ? 'US stock cover (Profit booked)' : 'US stock cover (Loss booked)',
      `Covered ${closeQty} share${closeQty > 1 ? 's' : ''} short of ${instrumentName} @ ₹${prc.toFixed(2)}. P&L: ₹${pnl.toFixed(2)}.${marginReleasedSuffix(marginRelease, '₹')}${bonusSuffix}`,
      pnl,
      positionId,
    ]
  );
  await bumpMonthlyPnl(conn, userId, pnl);

  return { pnl, remainingQty: remaining, marginRelease };
}

/** Open/reuse US stock row without duplicate-key errors on closed or legacy rows. */
async function insertOrReopenUsStockPosition(conn, {
  userId,
  usStockInstrumentId,
  quantity,
  avgPrice,
  side = 'BUY',
  marginUsed = 0,
  productType = 'intraday',
}) {
  const qty = Math.max(0, Math.floor(Number(quantity) || 0));
  const avg = Number(avgPrice) || 0;
  const margin = Math.max(0, Number(marginUsed) || 0);
  const sideNorm = String(side || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
  const uid = Number(userId);
  const iid = Number(usStockInstrumentId);

  const [openRows] = await conn.execute(
    `SELECT id FROM us_stock_positions
     WHERE user_id = ? AND us_stock_instrument_id = ? AND status = 'open' AND side = ?
     LIMIT 1 FOR UPDATE`,
    [uid, iid, sideNorm]
  );
  if (openRows.length > 0) {
    return openRows[0].id;
  }

  const [closedRows] = await conn.execute(
    `SELECT id FROM us_stock_positions
     WHERE user_id = ? AND us_stock_instrument_id = ? AND status = 'closed' AND side = ?
     ORDER BY id DESC LIMIT 1 FOR UPDATE`,
    [uid, iid, sideNorm]
  );
  if (closedRows.length > 0) {
    await conn.execute(
      `UPDATE us_stock_positions
       SET quantity = ?, avg_price = ?, side = ?, margin_used = ?, product_type = ?,
           status = 'open', created_at = CURRENT_TIMESTAMP, last_added_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [qty, avg, sideNorm, margin, productType, closedRows[0].id]
    );
    return closedRows[0].id;
  }

  try {
    const [ins] = await conn.execute(
      `INSERT INTO us_stock_positions
         (user_id, us_stock_instrument_id, quantity, avg_price, margin_used, product_type, side, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open')`,
      [uid, iid, qty, avg, margin, productType, sideNorm]
    );
    return ins.insertId;
  } catch (err) {
    if (err?.code !== 'ER_DUP_ENTRY') throw err;
    const [anyRows] = await conn.execute(
      `SELECT id FROM us_stock_positions
       WHERE user_id = ? AND us_stock_instrument_id = ? AND side = ?
       ORDER BY id DESC LIMIT 1 FOR UPDATE`,
      [uid, iid, sideNorm]
    );
    if (!anyRows.length) throw err;
    await conn.execute(
      `UPDATE us_stock_positions
       SET quantity = ?, avg_price = ?, side = ?, margin_used = ?, product_type = ?,
           status = 'open', created_at = CURRENT_TIMESTAMP, last_added_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [qty, avg, sideNorm, margin, productType, anyRows[0].id]
    );
    return anyRows[0].id;
  }
}

/** Open or add to US stock short with leverage margin. */
export async function openUsStockShort(conn, {
  userId,
  usStockInstrumentId,
  instrumentName,
  qty,
  prc,
}) {
  const grossExposure = qty * prc;
  const openCharges = await calculateStockTransactionCharges(grossExposure, 'sell', { userId, segment: 'us_stocks' });
  const { marginPortion, leverage } = await computeBuyMarginRequirement({
    grossExposure,
    segment: 'us_stocks',
    userId,
    charges: openCharges.total,
  });

  const paper = await isPaperMode();
  const balCol = stockBalanceColumn(paper);
  const [users] = await conn.execute(
    `SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`,
    [userId]
  );
  if (!users[0]) {
    throw Object.assign(new Error('User not found'), { status: 404 });
  }
  const marginResult = await assertMarginAvailableForTrade(conn, userId, {
    marginRequired: marginPortion,
    charges: openCharges.total,
    mainBalance: Number(users[0].balance),
  });

  const [existing] = await conn.execute(
    `SELECT id, quantity, avg_price AS avgPrice, margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed, side
     FROM us_stock_positions WHERE user_id = ? AND us_stock_instrument_id = ? AND status = 'open' AND side = 'SELL' FOR UPDATE`,
    [userId, usStockInstrumentId]
  );

  let positionId;
  if (existing.length > 0) {
    const pos = existing[0];
    positionId = pos.id;
    const oldQty = Number(pos.quantity) || 0;
    const newQty = oldQty + qty;
    const newAvg = (oldQty * Number(pos.avgPrice) + qty * prc) / newQty;
    await conn.execute(
      `UPDATE us_stock_positions SET quantity = ?, avg_price = ?, margin_used = margin_used + ?, last_added_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [newQty, newAvg, marginPortion, pos.id]
    );
  } else {
    positionId = await insertOrReopenUsStockPosition(conn, {
      userId,
      usStockInstrumentId,
      quantity: qty,
      avgPrice: prc,
      side: 'SELL',
      marginUsed: marginPortion,
      productType: 'intraday',
    });
  }

  await recordPositionBonusMargin(
    conn,
    'us_stock_positions',
    positionId,
    marginResult.bonus_used,
    existing.length > 0 ? 'add' : 'set'
  );

  if (openCharges.total > 0) {
    await deductTradeCharges(conn, userId, openCharges, { paper });
  }

  await conn.execute(
    `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
     VALUES (?, 'us_stock_sell', ?, ?, ?, 'us_stock_position', ?)`,
    [
      userId,
      'US stock short (open)',
      `Short ${qty} share${qty > 1 ? 's' : ''} of ${instrumentName} @ ₹${prc.toFixed(2)} (${leverage}x, margin ₹${marginPortion.toFixed(2)})`,
      -openCharges.total,
      positionId,
    ]
  );

  return { positionId, marginPortion, leverage };
}

/** Open or add to US stock long with leverage margin. */
export async function openUsStockLong(conn, {
  userId,
  usStockInstrumentId,
  instrumentName,
  qty,
  prc,
  logMeta = null,
}) {
  const grossExposure = qty * prc;
  const openCharges = await calculateStockTransactionCharges(grossExposure, 'buy', { userId, segment: 'us_stocks' });
  const { marginPortion, leverage } = await computeBuyMarginRequirement({
    grossExposure,
    segment: 'us_stocks',
    userId,
    charges: openCharges.total,
  });

  const paper = await isPaperMode();
  const balCol = stockBalanceColumn(paper);
  const [users] = await conn.execute(
    `SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`,
    [userId]
  );
  if (!users[0]) {
    throw Object.assign(new Error('User not found'), { status: 404 });
  }
  const marginResult = await assertMarginAvailableForTrade(conn, userId, {
    marginRequired: marginPortion,
    charges: openCharges.total,
    mainBalance: Number(users[0].balance),
  });

  const [existing] = await conn.execute(
    `SELECT id, quantity, avg_price AS avgPrice, margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed, side
     FROM us_stock_positions WHERE user_id = ? AND us_stock_instrument_id = ? AND status = 'open' AND side = 'BUY' FOR UPDATE`,
    [userId, usStockInstrumentId]
  );

  let positionId;
  if (existing.length > 0) {
    const pos = existing[0];
    positionId = pos.id;
    const oldQty = Number(pos.quantity) || 0;
    const newQty = oldQty + qty;
    const newAvg = oldQty === 0 ? prc : (oldQty * Number(pos.avgPrice) + qty * prc) / newQty;
    const { marginPortion: newMargin } = await computeBuyMarginRequirement({
      grossExposure: newQty * newAvg,
      segment: 'us_stocks',
      userId,
      charges: 0,
    });
    await conn.execute(
      `UPDATE us_stock_positions SET quantity = ?, avg_price = ?, margin_used = ?, side = 'BUY', last_added_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [newQty, newAvg, newMargin, pos.id]
    );
  } else {
    positionId = await insertOrReopenUsStockPosition(conn, {
      userId,
      usStockInstrumentId,
      quantity: qty,
      avgPrice: prc,
      side: 'BUY',
      marginUsed: marginPortion,
      productType: 'intraday',
    });
  }

  await recordPositionBonusMargin(
    conn,
    'us_stock_positions',
    positionId,
    marginResult.bonus_used,
    existing.length > 0 ? 'add' : 'set'
  );

  if (openCharges.total > 0) {
    await deductTradeCharges(conn, userId, openCharges, { paper });
  }

  if (logMeta !== null) {
    const title = logMeta?.title ?? 'US stock buy';
    const description = logMeta?.description
      ?? `Bought ${qty} share${qty > 1 ? 's' : ''} of ${instrumentName} @ ₹${prc.toFixed(2)} (${leverage}x, margin ₹${marginPortion.toFixed(2)})`;
    await conn.execute(
      `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
       VALUES (?, 'us_stock_buy', ?, ?, ?, 'us_stock_position', ?)`,
      [userId, title, description, -openCharges.total, positionId]
    );
  }

  return { positionId, marginPortion, leverage };
}

/**
 * Indian stock buy: cover short first, then open/add long.
 * Mirrors POST /api/user/stocks/buy netting behaviour.
 */
export async function executeIndianStockBuy(conn, {
  userId,
  instrumentId,
  quantity,
  price: prc,
  instrumentName = 'Stock',
  skipPolicyCheck = false,

  logMeta = undefined,
}) {
  const qty = Math.floor(Number(quantity));
  if (!Number.isInteger(qty) || qty <= 0) {
    throw Object.assign(new Error('quantity must be a positive integer'), { status: 400 });
  }

  const paper = await isPaperMode();
  const balCol = stockBalanceColumn(paper);
  const [users] = await conn.execute(
    `SELECT id, ${balCol} AS balance, main_wallet_balance, stocks_balance, loss_limit_percent FROM users WHERE id = ? FOR UPDATE`,
    [userId]
  );
  const user = users[0];
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });

  const netting = await isPositionNettingEnabled('stocks');

  const [shortRows] = await conn.execute(
    `SELECT id, quantity, avg_price AS avgPrice, margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed, created_at AS createdAt, last_added_at AS lastAddedAt
     FROM stock_positions WHERE user_id = ? AND instrument_id = ? AND status = 'open' AND side = 'SELL' FOR UPDATE`,
    [userId, instrumentId]
  );

  if (netting && shortRows.length > 0) {
    const pos = shortRows[0];
    const shortQty = Number(pos.quantity) || 0;
    const { closeQty, openQty: openLongQty } = splitOrderQty(qty, shortQty);
    if (closeQty <= 0) {
      throw Object.assign(new Error('No short position to cover'), { status: 400 });
    }

    const { assertPolicyExitAllowed, policyHoldOpenedAt } = await import('./tradingPolicy.js');
    const exitUnrealizedPnl = (Number(pos.avgPrice) - prc) * closeQty;
    await assertPolicyExitAllowed({
      userId,
      openedAt: policyHoldOpenedAt(pos),
      unrealizedPnl: exitUnrealizedPnl,
      skipPolicyCheck,
    });

    const coverResult = await closeStockShort(conn, {
      userId,
      user,
      positionId: pos.id,
      instrumentName,
      availableQty: shortQty,
      avgPrice: Number(pos.avgPrice) || 0,
      positionMarginUsed: Number(pos.marginUsed) || 0,
      positionBonusMarginUsed: Number(pos.bonusMarginUsed) || 0,
      closeQty,
      prc,
      paper,

    });

    let positionId = pos.id;
    if (openLongQty > 0) {
      const openAmount = openLongQty * prc;
      const openCharges = await calculateStockTransactionCharges(openAmount, 'buy', { userId, segment: 'stocks' });
      const { marginPortion: openMargin } = await computeBuyMarginRequirement({
        grossExposure: openAmount,
        segment: 'stocks',
        userId,
        charges: openCharges.total,
      });
      const openMarginResult = await assertMarginAvailableForTrade(conn, userId, {
        marginRequired: openMargin,
        charges: openCharges.total,
        mainBalance: Number(user.balance),
      });
      positionId = await insertOrReopenStockPosition(conn, {
        userId,
        instrumentId,
        quantity: openLongQty,
        avgPrice: prc,
        side: 'BUY',
        marginUsed: openMargin,
        productType: 'intraday',
      });
      await recordPositionBonusMargin(conn, 'stock_positions', positionId, openMarginResult.bonus_used, 'set');
      if (openCharges.total > 0) {
        await deductTradeCharges(conn, userId, openCharges, { paper });
      }
    }

    return {
      positionId,
      exitedQty: closeQty,
      openedQty: openLongQty,
      pnl: coverResult.pnl,
    };
  }

  const totalAmount = qty * prc;
  const stockCharges = await calculateStockTransactionCharges(totalAmount, 'buy', { userId, segment: 'stocks' });
  const { marginPortion, leverage } = await computeBuyMarginRequirement({
    grossExposure: totalAmount,
    segment: 'stocks',
    userId,
    charges: stockCharges.total,
  });

  const buyMarginResult = await assertMarginAvailableForTrade(conn, userId, {
    marginRequired: marginPortion,
    charges: stockCharges.total,
    mainBalance: Number(user.balance),
  });

  const [existing] = await conn.execute(
    `SELECT id, quantity, avg_price, status, product_type AS productType, side
     FROM stock_positions WHERE user_id = ? AND instrument_id = ? AND status = 'open' AND side = 'BUY' FOR UPDATE`,
    [userId, instrumentId]
  );

  let positionId;
  if (existing.length > 0) {
    const pos = existing[0];
    positionId = pos.id;
    const oldQty = Number(pos.quantity) || 0;
    const newQty = oldQty + qty;
    const newAvg = oldQty === 0 ? prc : (oldQty * Number(pos.avg_price) + qty * prc) / newQty;
    const { marginPortion: newTotalMargin } = await computeBuyMarginRequirement({
      grossExposure: newQty * newAvg,
      segment: 'stocks',
      userId,
      charges: 0,
    });
    await conn.execute(
      `UPDATE stock_positions SET quantity = ?, avg_price = ?, margin_used = ?, side = 'BUY',
       product_type = 'intraday', status = 'open', last_added_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [newQty, newAvg, newTotalMargin, pos.id]
    );
  } else {
    positionId = await insertOrReopenStockPosition(conn, {
      userId,
      instrumentId,
      quantity: qty,
      avgPrice: prc,
      side: 'BUY',
      marginUsed: marginPortion,
      productType: 'intraday',
    });
  }

  await recordPositionBonusMargin(
    conn,
    'stock_positions',
    positionId,
    buyMarginResult.bonus_used,
    existing.length > 0 ? 'add' : 'set'
  );

  if (stockCharges.total > 0) {
    await deductTradeCharges(conn, userId, stockCharges, { paper });
  }

  if (logMeta !== null) {
    const title = logMeta?.title ?? 'Stock buy';
    const description = logMeta?.description
      ?? `Bought ${qty} share${qty > 1 ? 's' : ''} of ${instrumentName} @ ₹${prc.toFixed(2)} (${leverage}x leverage, margin ₹${marginPortion.toFixed(2)})`;
    await conn.execute(
      `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
       VALUES (?, 'stock_buy', ?, ?, ?, 'stock_position', ?)`,
      [userId, title, description, -stockCharges.total, positionId]
    );
  }

  return { positionId, exitedQty: 0, openedQty: qty, pnl: 0, leverage, marginPortion };
}

/**
 * Indian stock sell: close long first, then open short for remainder.
 * Mirrors POST /api/user/stocks/sell netting behaviour.
 */
export async function executeIndianStockSell(conn, {
  userId,
  instrumentId,
  quantity,
  price: prc,
  instrumentName = 'Stock',
  skipPolicyCheck = false,

}) {
  const qty = Math.floor(Number(quantity));
  if (!Number.isInteger(qty) || qty <= 0) {
    throw Object.assign(new Error('quantity must be a positive integer'), { status: 400 });
  }

  const paper = await isPaperMode();
  const [users] = await conn.execute(
    'SELECT id, main_wallet_balance, stocks_balance, loss_limit_percent FROM users WHERE id = ? FOR UPDATE',
    [userId]
  );
  const user = users[0];
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });

  const netting = await isPositionNettingEnabled('stocks');
  if (!netting) {
    const shortResult = await openStockShort(conn, {
      userId,
      instrumentId,
      instrumentName,
      qty,
      prc,
      paper,
    });
    return {
      exitedQty: 0,
      openedShortQty: qty,
      pnl: 0,
      leverage: shortResult?.leverage,
      marginUsed: shortResult?.marginPortion ?? 0,
    };
  }

  const [posRows] = await conn.execute(
    `SELECT id, quantity, avg_price AS avgPrice, margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed, side, created_at AS createdAt, last_added_at AS lastAddedAt
     FROM stock_positions WHERE user_id = ? AND instrument_id = ? AND status = 'open' AND side = 'BUY' FOR UPDATE`,
    [userId, instrumentId]
  );
  const pos = posRows[0];
  const longQty = pos ? Number(pos.quantity) || 0 : 0;
  const { closeQty, openQty: openShortQty } = splitOrderQty(qty, longQty);

  let exitPnl = 0;
  if (closeQty > 0) {
    const avgPx = Number(pos.avgPrice) || 0;
    const exitUnrealizedPnl = (prc - avgPx) * closeQty;
    const { assertPolicyExitAllowed, policyHoldOpenedAt } = await import('./tradingPolicy.js');
    await assertPolicyExitAllowed({
      userId,
      openedAt: policyHoldOpenedAt(pos),
      unrealizedPnl: exitUnrealizedPnl,
      skipPolicyCheck,
    });

    const result = await closeStockLong(conn, {
      userId,
      user,
      positionId: pos.id,
      instrumentName,
      availableQty: longQty,
      avgPrice: Number(pos.avgPrice) || 0,
      positionMarginUsed: Number(pos.marginUsed) || 0,
      positionBonusMarginUsed: Number(pos.bonusMarginUsed) || 0,
      closeQty,
      prc,
      paper,

    });
    exitPnl = result.pnl;
  }

  let shortResult = null;
  if (openShortQty > 0) {
    shortResult = await openStockShort(conn, {
      userId,
      instrumentId,
      instrumentName,
      qty: openShortQty,
      prc,
      paper,
    });
  }

  return {
    exitedQty: closeQty,
    openedShortQty: openShortQty,
    pnl: exitPnl,
    leverage: shortResult?.leverage,
    marginUsed: shortResult?.marginPortion ?? 0,
  };
}

/**
 * US stock buy: cover short first, then open/add long.
 */
export async function executeUsStockBuy(conn, {
  userId,
  usStockInstrumentId,
  quantity,
  price: prc,
  instrumentName = 'US Stock',
  skipPolicyCheck = false,

  logMeta = undefined,
}) {
  const qty = Math.floor(Number(quantity));
  if (!Number.isInteger(qty) || qty <= 0) {
    throw Object.assign(new Error('quantity must be a positive integer'), { status: 400 });
  }

  const [users] = await conn.execute(
    'SELECT id, main_wallet_balance, loss_limit_percent FROM users WHERE id = ? FOR UPDATE',
    [userId]
  );
  const user = users[0];
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });

  const netting = await isPositionNettingEnabled('us_stocks');

  if (netting) {
    const [shortRows] = await conn.execute(
      `SELECT id, quantity, avg_price AS avgPrice, margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed, side, created_at AS createdAt
       FROM us_stock_positions WHERE user_id = ? AND us_stock_instrument_id = ? AND status = 'open' AND side = 'SELL' FOR UPDATE`,
      [userId, usStockInstrumentId]
    );
    const pos = shortRows[0];

    if (pos) {
      const shortQty = Number(pos.quantity) || 0;
      const { closeQty, openQty: openLongQty } = splitOrderQty(qty, shortQty);
      if (closeQty <= 0) {
        throw Object.assign(new Error('No short position to cover'), { status: 400 });
      }

      const coverResult = await closeUsStockShort(conn, {
        userId,
        user,
        positionId: pos.id,
        instrumentName,
        availableQty: shortQty,
        avgPrice: Number(pos.avgPrice) || 0,
        positionMarginUsed: Number(pos.marginUsed) || 0,
      positionBonusMarginUsed: Number(pos.bonusMarginUsed) || 0,
        closeQty,
        prc,

        skipPolicyCheck,
        createdAt: pos.createdAt,
      });

      let positionId = pos.id;
      if (openLongQty > 0) {
        const openResult = await openUsStockLong(conn, {
          userId,
          usStockInstrumentId,
          instrumentName,
          qty: openLongQty,
          prc,
          logMeta: logMeta === undefined
            ? {
                title: 'US stock buy',
                description: `Bought ${openLongQty} share${openLongQty > 1 ? 's' : ''} of ${instrumentName} @ ₹${prc.toFixed(2)}`,
              }
            : logMeta,
        });
        positionId = openResult.positionId;
      }

      return {
        positionId,
        exitedQty: closeQty,
        openedQty: openLongQty,
        pnl: coverResult.pnl,
      };
    }
  }

  const openResult = await openUsStockLong(conn, {
    userId,
    usStockInstrumentId,
    instrumentName,
    qty,
    prc,
    logMeta: logMeta === undefined
      ? {
          title: 'US stock buy',
          description: `Bought ${qty} share${qty > 1 ? 's' : ''} of ${instrumentName} @ ₹${prc.toFixed(2)}`,
        }
      : logMeta,
  });

  return {
    positionId: openResult.positionId,
    exitedQty: 0,
    openedQty: qty,
    pnl: 0,
    leverage: openResult.leverage,
    marginPortion: openResult.marginPortion,
  };
}

/**
 * US stock sell: close long first, then open short for remainder.
 */
export async function executeUsStockSell(conn, {
  userId,
  usStockInstrumentId,
  quantity,
  price: prc,
  instrumentName = 'US Stock',
  skipPolicyCheck = false,

}) {
  const qty = Math.floor(Number(quantity));
  if (!Number.isInteger(qty) || qty <= 0) {
    throw Object.assign(new Error('quantity must be a positive integer'), { status: 400 });
  }

  const [users] = await conn.execute(
    'SELECT id, main_wallet_balance, loss_limit_percent FROM users WHERE id = ? FOR UPDATE',
    [userId]
  );
  const user = users[0];
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });

  const netting = await isPositionNettingEnabled('us_stocks');
  if (!netting) {
    const shortResult = await openUsStockShort(conn, {
      userId,
      usStockInstrumentId,
      instrumentName,
      qty,
      prc,
    });
    return {
      exitedQty: 0,
      openedShortQty: qty,
      pnl: 0,
      leverage: shortResult?.leverage,
      marginUsed: shortResult?.marginPortion ?? 0,
    };
  }

  const [posRows] = await conn.execute(
    `SELECT id, quantity, avg_price AS avgPrice, margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed, side, created_at AS createdAt
     FROM us_stock_positions WHERE user_id = ? AND us_stock_instrument_id = ? AND status = 'open' AND side = 'BUY' FOR UPDATE`,
    [userId, usStockInstrumentId]
  );
  const pos = posRows[0];
  const longQty = pos ? Number(pos.quantity) || 0 : 0;
  const { closeQty, openQty: openShortQty } = splitOrderQty(qty, longQty);

  let exitPnl = 0;
  if (closeQty > 0) {
    const result = await closeUsStockLong(conn, {
      userId,
      user,
      positionId: pos.id,
      instrumentName,
      availableQty: longQty,
      avgPrice: Number(pos.avgPrice) || 0,
      positionMarginUsed: Number(pos.marginUsed) || 0,
      positionBonusMarginUsed: Number(pos.bonusMarginUsed) || 0,
      closeQty,
      prc,

      skipPolicyCheck,
      createdAt: pos.createdAt,
    });
    exitPnl = result.pnl;
  }

  let shortResult = null;
  if (openShortQty > 0) {
    shortResult = await openUsStockShort(conn, {
      userId,
      usStockInstrumentId,
      instrumentName,
      qty: openShortQty,
      prc,
    });
  }

  return {
    exitedQty: closeQty,
    openedShortQty: openShortQty,
    pnl: exitPnl,
    leverage: shortResult?.leverage,
    marginUsed: shortResult?.marginPortion ?? 0,
  };
}

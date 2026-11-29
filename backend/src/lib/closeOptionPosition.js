import { isMarketOpenForOptionInstrument } from './marketStatus.js';
import { calculateOptionExitCharges, deductOptionExitCharges } from './tradingTaxes.js';
import { getOptionInstrumentSegment } from './leverage.js';
import { isPaperMode } from './paperTrading.js';
import { assertPolicyExitAllowed, policyHoldOpenedAt } from './tradingPolicy.js';
import { assertValidLots, assertValidLotsForClose } from './lotStep.js';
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
 * Close (part or all) of an open option position with wallet settlement.
 * Caller must provide an active transaction connection.
 */
export async function closeOptionPosition(conn, {
  positionId,
  userId,
  lots,
  price,
  skipMarketCheck = false,
  skipPolicyCheck = false,
  adminNote = '',
  allowZeroPrice = false,
  skipTransactionLog = false,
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
  if (!Number.isFinite(priceNum) || priceNum < 0 || (priceNum === 0 && !allowZeroPrice)) {
    throw Object.assign(new Error(allowZeroPrice ? 'price must be zero or a positive number' : 'price must be a positive number'), { status: 400 });
  }

  const [posRows] = await conn.execute(
    `SELECT op.id, op.user_id, op.instrument_token, op.display_name, op.option_instrument_id,
            op.strike_id, op.strike_price, op.option_type, op.side, op.lots, op.lot_size,
            op.avg_price, op.margin_used, op.brokerage, op.created_at AS createdAt,
            op.last_added_at AS lastAddedAt, op.bonus_margin_used AS bonusMarginUsed
     FROM option_positions op
     WHERE op.id = ? AND op.user_id = ? AND op.status = 'open'`,
    [positionIdNum, userId]
  );
  if (!posRows || posRows.length === 0) {
    throw Object.assign(new Error('Position not found or already closed'), { status: 404 });
  }
  const pos = posRows[0];

  if (!skipMarketCheck) {
    const marketCheck = await isMarketOpenForOptionInstrument(pos.option_instrument_id, 'close');
    if (!marketCheck.allowed) {
      throw Object.assign(new Error(marketCheck.message || 'Market is closed. Trading is disabled outside market hours.'), { status: 400 });
    }
  }

  const availableLots = Number(pos.lots) || 0;
  const lotSize = Number(pos.lot_size) || 1;
  const avgPrice = Number(pos.avg_price) || 0;
  const positionMarginUsed = Number(pos.margin_used) || 0;
  const positionBonusMarginUsed = Number(pos.bonusMarginUsed) || 0;

  if (lotsNum > availableLots + 1e-6) {
    throw Object.assign(new Error(`Cannot close more than ${availableLots} lot(s)`), { status: 400 });
  }

  const [users] = await conn.execute(
    'SELECT id, main_wallet_balance, options_balance, loss_limit_percent FROM users WHERE id = ? FOR UPDATE',
    [userId]
  );
  const user = users[0];
  if (!user) {
    throw Object.assign(new Error('User not found'), { status: 404 });
  }

  const qty = lotsNum * lotSize;
  const pnl = pos.side === 'BUY' ? (priceNum - avgPrice) * qty : (avgPrice - priceNum) * qty;

  await assertPolicyExitAllowed({
    userId,
    openedAt: policyHoldOpenedAt(pos),
    unrealizedPnl: pnl,
    skipPolicyCheck,
  });

  const marginRelease = positionMarginUsed > 0
    ? positionMarginUsed * (lotsNum / availableLots)
    : 0;
  const closeFraction = availableLots > 0 ? lotsNum / availableLots : 1;
  const bonusReturn = computeBonusReturn(positionBonusMarginUsed, closeFraction);

  const adminSuffix = adminNote ? ` ${adminNote}` : '';
  const logTitle = pnl >= 0 ? 'Option close (Profit booked)' : 'Option close (Loss booked)';
  const bonusSuffix = bonusReturn > 0 ? ` Bonus returned: ₹${bonusReturn.toFixed(2)}.` : '';
  const logDesc = `Closed ${lotsNum} lot(s) ${pos.side === 'SELL' ? 'short of' : 'of'} ${pos.display_name} @ ₹${priceNum.toFixed(2)}. P&L: ₹${pnl.toFixed(2)}.${marginReleasedSuffix(marginRelease)}${bonusSuffix}${adminSuffix}`;

  const paper = await isPaperMode();

  await settleTradeExitWallet(conn, userId, {
    mainCredit: pnl,
    bonusMarginUsed: positionBonusMarginUsed,
    closeFraction,
    refType: 'option_position',
    refId: positionIdNum,
    instrumentLabel: pos.display_name,
  });

  const turnover = priceNum * qty;
  const segment = await getOptionInstrumentSegment(pos.option_instrument_id, pos.option_type);
  const exitCharges = await calculateOptionExitCharges(turnover, pos.side, { userId, segment });
  await deductOptionExitCharges(conn, userId, exitCharges, { paper });

  const newLots = availableLots - lotsNum;
  if (newLots <= 1e-6) {
    await conn.execute(
      "UPDATE option_positions SET lots = 0, margin_used = 0, bonus_margin_used = 0, status = 'closed', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [positionIdNum]
    );
    await cleanupGttsOnFullPositionClose(conn, userId, positionIdNum);
  } else {
    await conn.execute(
      'UPDATE option_positions SET lots = ?, margin_used = GREATEST(0, margin_used - ?), updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [newLots, marginRelease, positionIdNum]
    );
    await reducePositionBonusMargin(conn, 'option_positions', positionIdNum, bonusReturn);
  }

  const logType = adminNote ? 'option_close' : 'option_close';
  const finalTitle = adminNote ? logTitle.replace('Option close', 'Option close (Admin)') : logTitle;

  if (!skipTransactionLog) {
    await conn.execute(
      `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
       VALUES (?, ?, ?, ?, ?, 'option_position', ?)`,
      [userId, logType, finalTitle, logDesc, pnl, positionIdNum]
    );
  }
  await bumpMonthlyPnl(conn, userId, pnl);

  return { closedLots: lotsNum, pnl, avgPrice, exitCharges: exitCharges.total, remainingLots: newLots };
}

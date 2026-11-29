import { query } from '../db/index.js';

let globalPercentCache = { value: 5, at: 0 };
const CACHE_MS = 5000;

export function roundMoney(n) {
  return Math.round(Number(n) * 100) / 100;
}

export async function getGlobalBonusUsagePercent(conn = null) {
  const now = Date.now();
  if (now - globalPercentCache.at < CACHE_MS) return globalPercentCache.value;
  const sql = "SELECT `value` FROM app_settings WHERE `key` = 'bonus_wallet_usage_percent' LIMIT 1";
  let rows;
  if (conn) {
    [rows] = await conn.execute(sql);
  } else {
    rows = await query(sql);
  }
  const raw = rows?.[0]?.value;
  const n = Number(raw);
  const value = Number.isFinite(n) && n >= 0 ? Math.min(n, 100) : 0;
  globalPercentCache = { value, at: now };
  return value;
}

export function invalidateBonusWalletCache() {
  globalPercentCache.at = 0;
}

export async function getUserBonusWallet(userId, conn = null) {
  const uid = Number(userId);
  if (!uid) {
    return { bonus_wallet_balance: 0, bonus_usage_percent: await getGlobalBonusUsagePercent(conn) };
  }
  const sql = 'SELECT bonus_wallet_balance, bonus_usage_percent FROM users WHERE id = ? LIMIT 1';
  let rows;
  if (conn) {
    [rows] = await conn.execute(sql, [uid]);
  } else {
    rows = await query(sql, [uid]);
  }
  const row = rows?.[0] || {};
  const bonus_wallet_balance = Math.max(0, Number(row.bonus_wallet_balance) || 0);
  const userOverride = row.bonus_usage_percent;
  const bonus_usage_percent = userOverride != null && userOverride !== ''
    ? Math.min(100, Math.max(0, Number(userOverride) || 0))
    : await getGlobalBonusUsagePercent(conn);
  return { bonus_wallet_balance, bonus_usage_percent };
}

/**
 * Split order funding between bonus wallet and main (free margin).
 * bonusUsed = min(bonusBalance, totalNeeded * usagePercent / 100)
 */
export function computeBonusWalletSplit({ totalNeeded, bonusBalance, usagePercent }) {
  const total = Math.max(0, Number(totalNeeded) || 0);
  const balance = Math.max(0, Number(bonusBalance) || 0);
  const pct = Math.min(100, Math.max(0, Number(usagePercent) || 0));
  if (total <= 0 || balance <= 0 || pct <= 0) {
    return { bonusUsed: 0, mainRequired: roundMoney(total), totalNeeded: roundMoney(total) };
  }
  const maxFromBonus = roundMoney(total * pct / 100);
  const bonusUsed = roundMoney(Math.min(balance, maxFromBonus));
  const mainRequired = roundMoney(Math.max(0, total - bonusUsed));
  return { bonusUsed, mainRequired, totalNeeded: roundMoney(total) };
}

export async function resolveOrderBonusSplit(userId, totalNeeded, conn = null) {
  const bonus = await getUserBonusWallet(userId, conn);
  const split = computeBonusWalletSplit({
    totalNeeded,
    bonusBalance: bonus.bonus_wallet_balance,
    usagePercent: bonus.bonus_usage_percent,
  });
  return {
    ...split,
    bonus_wallet_balance: bonus.bonus_wallet_balance,
    bonus_usage_percent: bonus.bonus_usage_percent,
  };
}

export async function deductBonusWallet(conn, userId, amount, {
  title = 'Bonus used for trade',
  description = '',
  refType = null,
  refId = null,
  metadata = {},
} = {}) {
  const bonusUsed = roundMoney(amount);
  if (bonusUsed <= 0) return { bonusBefore: 0, bonusAfter: 0, bonusUsed: 0 };

  const [rows] = await conn.execute(
    'SELECT bonus_wallet_balance FROM users WHERE id = ? FOR UPDATE',
    [userId]
  );
  const bonusBefore = Math.max(0, Number(rows?.[0]?.bonus_wallet_balance) || 0);
  if (bonusUsed > bonusBefore) {
    throw Object.assign(
      new Error(`Insufficient bonus wallet balance. Required ₹${bonusUsed.toFixed(2)}, available ₹${bonusBefore.toFixed(2)}.`),
      { status: 400, code: 'INSUFFICIENT_BONUS' }
    );
  }
  const bonusAfter = roundMoney(bonusBefore - bonusUsed);
  await conn.execute(
    'UPDATE users SET bonus_wallet_balance = ? WHERE id = ?',
    [bonusAfter, userId]
  );
  await conn.execute(
    `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id, metadata)
     VALUES (?, 'bonus_trade_usage', ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      title,
      description || `Bonus wallet used ₹${bonusUsed.toFixed(2)} toward trade margin`,
      -bonusUsed,
      refType,
      refId,
      JSON.stringify({ ...metadata, bonusBefore, bonusAfter, bonusUsed }),
    ]
  );
  return { bonusBefore, bonusAfter, bonusUsed };
}

export async function enrichMarginPreview(userId, payload, conn = null) {
  const totalRequired = Number(payload.totalRequired) || 0;
  const split = await resolveOrderBonusSplit(userId, totalRequired, conn);
  return {
    ...payload,
    totalRequired: split.totalNeeded,
    mainRequired: split.mainRequired,
    bonusUsed: split.bonusUsed,
    bonus_wallet_balance: split.bonus_wallet_balance,
    bonus_usage_percent: split.bonus_usage_percent,
  };
}

export const POSITION_BONUS_TABLES = {
  stock_positions: 'stock_positions',
  us_stock_positions: 'us_stock_positions',
  crypto_positions: 'crypto_positions',
  international_positions: 'international_positions',
  option_positions: 'option_positions',
};

/** Record bonus margin consumed when opening or adding to a position. */
export async function recordPositionBonusMargin(conn, table, positionId, bonusUsed, mode = 'add') {
  const tbl = POSITION_BONUS_TABLES[table] || table;
  if (!Object.values(POSITION_BONUS_TABLES).includes(tbl)) return;
  const amt = roundMoney(bonusUsed);
  if (amt <= 0 || positionId == null) return;
  if (mode === 'set') {
    await conn.execute(
      `UPDATE ${tbl} SET bonus_margin_used = ? WHERE id = ?`,
      [amt, positionId]
    );
  } else {
    await conn.execute(
      `UPDATE ${tbl} SET bonus_margin_used = bonus_margin_used + ? WHERE id = ?`,
      [amt, positionId]
    );
  }
}

export function computeBonusReturn(bonusMarginUsed, closeFraction) {
  const total = Math.max(0, Number(bonusMarginUsed) || 0);
  const frac = Math.min(1, Math.max(0, Number(closeFraction) || 0));
  return roundMoney(total * frac);
}

/** Credit bonus wallet when a trade exits (principal returns to bonus, not main). */
export async function creditBonusWallet(conn, userId, amount, {
  title = 'Bonus returned on trade exit',
  description = '',
  refType = null,
  refId = null,
  metadata = {},
} = {}) {
  const credit = roundMoney(amount);
  if (credit <= 0) return { bonusBefore: 0, bonusAfter: 0, bonusCredited: 0 };

  const [rows] = await conn.execute(
    'SELECT bonus_wallet_balance FROM users WHERE id = ? FOR UPDATE',
    [userId]
  );
  const bonusBefore = Math.max(0, Number(rows?.[0]?.bonus_wallet_balance) || 0);
  const bonusAfter = roundMoney(bonusBefore + credit);
  await conn.execute(
    'UPDATE users SET bonus_wallet_balance = ? WHERE id = ?',
    [bonusAfter, userId]
  );
  await conn.execute(
    `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id, metadata)
     VALUES (?, 'bonus_trade_return', ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      title,
      description || `Bonus wallet credited ₹${credit.toFixed(2)} on trade exit`,
      credit,
      refType,
      refId,
      JSON.stringify({ ...metadata, bonusBefore, bonusAfter, bonusCredited: credit }),
    ]
  );
  return { bonusBefore, bonusAfter, bonusCredited: credit };
}

/**
 * Settle exit: P&L (or net credit) to main wallet; bonus margin principal back to bonus wallet.
 * Losses hit main only — bonus principal is always restored on exit.
 */
export async function settleTradeExitWallet(conn, userId, {
  mainCredit = 0,
  bonusMarginUsed = 0,
  closeFraction = 1,
  refType = null,
  refId = null,
  instrumentLabel = '',
} = {}) {
  const main = roundMoney(Number(mainCredit) || 0);
  const bonusReturn = computeBonusReturn(bonusMarginUsed, closeFraction);

  if (main !== 0) {
    await conn.execute(
      'UPDATE users SET main_wallet_balance = main_wallet_balance + ? WHERE id = ?',
      [main, userId]
    );
  }

  if (bonusReturn > 0) {
    const label = instrumentLabel ? ` for ${instrumentLabel}` : '';
    await creditBonusWallet(conn, userId, bonusReturn, {
      title: 'Bonus returned on trade exit',
      description: `Bonus margin ₹${bonusReturn.toFixed(2)} returned to bonus wallet${label} (not credited to main balance)`,
      refType,
      refId,
      metadata: { bonusMarginUsed, closeFraction, mainCredit: main },
    });
  }

  return { mainCredit: main, bonusReturn };
}

/** Reduce tracked bonus margin after partial/full close. */
export async function reducePositionBonusMargin(conn, table, positionId, bonusReleased) {
  const tbl = POSITION_BONUS_TABLES[table] || table;
  if (!Object.values(POSITION_BONUS_TABLES).includes(tbl)) return;
  const amt = roundMoney(bonusReleased);
  if (amt <= 0 || positionId == null) return;
  await conn.execute(
    `UPDATE ${tbl} SET bonus_margin_used = GREATEST(0, bonus_margin_used - ?) WHERE id = ?`,
    [amt, positionId]
  );
}

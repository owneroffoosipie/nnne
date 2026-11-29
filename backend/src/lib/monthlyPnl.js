/**
 * Per-user monthly PnL accumulator for loss-share distributor settlements.
 * Updated on every realized exit / liquidation; reset when admin releases loss-share.
 */

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

/**
 * @param {import('mysql2/promise').PoolConnection | {(sql: string, params?: any[]) => Promise<any>}} connOrExec
 * @param {number} userId
 * @param {number} pnlDelta  signed realized PnL (profit +, loss −)
 */
export async function bumpMonthlyPnl(connOrExec, userId, pnlDelta) {
  const uid = Number(userId);
  const delta = round2(pnlDelta);
  if (!uid || !Number.isFinite(delta) || delta === 0) return;

  const run = async (sql, params) => {
    if (typeof connOrExec.execute === 'function') {
      await connOrExec.execute(sql, params);
      return;
    }
    if (typeof connOrExec === 'function') {
      await connOrExec(sql, params);
      return;
    }
    throw new Error('bumpMonthlyPnl: invalid connection');
  };

  try {
    await run(
      `UPDATE users
       SET monthly_pnl = COALESCE(monthly_pnl, 0) + ?
       WHERE id = ? AND role = 'user'`,
      [delta, uid]
    );
  } catch (err) {
    // Column may not exist until migration 106 — never block a trade close.
    if (err?.code === 'ER_BAD_FIELD_ERROR') return;
    throw err;
  }
}

/**
 * After a loss-share release: zero monthly_pnl and snapshot current main wallet as opening.
 */
export async function resetMonthlyPnlForUsers(conn, userIds) {
  const ids = [...new Set((userIds || []).map(Number).filter((id) => id > 0))];
  if (!ids.length) return;
  const placeholders = ids.map(() => '?').join(', ');
  try {
    await conn.execute(
      `UPDATE users
       SET monthly_pnl = 0,
           monthly_pnl_opening_balance = COALESCE(main_wallet_balance, 0)
       WHERE id IN (${placeholders}) AND role = 'user'`,
      ids
    );
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') return;
    throw err;
  }
}

export { round2 as roundMonthlyPnl };

import { query } from '../db/index.js';

let cached = { type: 'normal', at: 0 };
const CACHE_MS = 3000;

export function invalidateAppTypeCache() {
  cached.at = 0;
}

export async function getAppType() {
  const now = Date.now();
  if (now - cached.at < CACHE_MS) return cached.type;
  const rows = await query(`SELECT \`value\` FROM app_settings WHERE \`key\` = 'app_type'`);
  const raw = String(rows?.[0]?.value || 'normal').toLowerCase();
  cached.type = raw === 'paper' ? 'paper' : 'normal';
  cached.at = now;
  return cached.type;
}

export async function isPaperMode() {
  return (await getAppType()) === 'paper';
}

export function tradingBalanceColumn(paper) {
  return 'main_wallet_balance';
}

export function stockBalanceColumn(paper) {
  return 'main_wallet_balance';
}

export async function deductFromColumn(conn, userId, column, amount) {
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) return;
  await conn.execute(`UPDATE users SET ${column} = ${column} - ? WHERE id = ?`, [amt, userId]);
}

export async function creditToColumn(conn, userId, column, amount) {
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) return;
  await conn.execute(`UPDATE users SET ${column} = ${column} + ? WHERE id = ?`, [amt, userId]);
}

/** Paper mode: all option close proceeds settle to main wallet only. */
export async function settlePaperOptionClose(conn, userId, { side, pnl, saleAmount, marginToRelease, returnAmount }) {
  if (side === 'BUY') {
    await creditToColumn(conn, userId, 'main_wallet_balance', saleAmount);
    return;
  }
  if (pnl >= 0) {
    await creditToColumn(conn, userId, 'main_wallet_balance', marginToRelease + pnl);
  } else {
    await creditToColumn(conn, userId, 'main_wallet_balance', returnAmount);
  }
}

/** Paper mode: stock sell — full sale amount to main. */
export async function settlePaperStockSell(conn, userId, saleAmount) {
  await creditToColumn(conn, userId, 'main_wallet_balance', saleAmount);
}

/**
 * Max open loss % of main wallet for a user (balance-wipe liquidation).
 * Example: 70 → square off worst-loss position when open loss ≥ 70% of wallet.
 * - user.loss_limit_percent = 0 → use global setting
 * - user.loss_limit_percent > 0 → user override
 * - user.loss_limit_percent null → global app_loss_limit_percent
 */
export async function getEffectiveLossLimitPercent(user, appPct = null) {
  if (user.loss_limit_percent !== null && user.loss_limit_percent !== undefined) {
    const userPct = Number(user.loss_limit_percent);
    if (Number.isFinite(userPct) && userPct > 0) return userPct;
    // 0 or invalid → fall through to global
  }
  if (appPct === null) {
    const rows = await query("SELECT `value` FROM app_settings WHERE `key` = 'app_loss_limit_percent' LIMIT 1");
    appPct = rows?.[0]?.value ? Number(rows[0].value) : 0;
  }
  const globalPct = Number(appPct);
  return Number.isFinite(globalPct) && globalPct > 0 ? globalPct : 0;
}

/**
 * Display helper: wallet × max-loss percent / 100
 * (rupee open-loss threshold for the configured %).
 */
export async function getEffectiveLossLimit(user, appPct = null) {
  const pct = await getEffectiveLossLimitPercent(user, appPct);
  if (pct <= 0) return 0;
  const bal = Number(user.main_wallet_balance) || 0;
  return bal * (pct / 100);
}

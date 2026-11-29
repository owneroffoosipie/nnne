/**
 * Portfolio Monitor Service
 * Tick-driven balance-wipe liquidation (with 5s full safety scan).
 *
 * Covers options, stocks, US stocks, crypto, forex, comex, indices.
 * Cancels pending GTT liens when wiping so blocked margin frees.
 *
 * Trigger: open loss ≥ max_balance_loss_percent of main wallet
 *   e.g. wallet ₹1000, threshold 70 → act when open loss ≥ ₹700
 * Closes maximum-loss positions first; settles P&L to wallet on each close; rechecks.
 */
import { query, getConnection } from './db/index.js';
import { isPaperMode } from './lib/paperTrading.js';
import { getUserMarginRiskSummary, liquidatePositionsByWorstLoss, shouldLiquidateByBalanceWipe } from './lib/marginRisk.js';
import { onPriceUpdate, normalizePriceToken } from './lib/priceUpdateBus.js';

let intervalId = null;
let indexRefreshId = null;
let flushTimer = null;
let isRunning = false;
let lastError = null;
let processing = false;
let unsubscribePrice = null;

/** Prevent overlapping liquidation for the same user across poll ticks. */
const liquidatingUsers = new Set();
const dirtyUsers = new Set();
/** @type {Map<string, Set<number>>} token -> userIds */
let tokenToUsers = new Map();

const INDEX_REFRESH_MS = 5000;
const FLUSH_COALESCE_MS = 50;
const SAFETY_FLUSH_MS = 500;

export function isPortfolioMonitorRunning() {
  return isRunning;
}

export function getPortfolioMonitorLastError() {
  return lastError;
}

async function refreshPositionIndex() {
  let rows;
  // Cast tokens to the same charset/collation — tables mix BIGINT tokens (NSE/NFO)
  // with VARCHAR tokens (crypto / forex / …), which breaks UNION otherwise.
  const tok = (expr) => `CONVERT(CAST(${expr} AS CHAR) USING utf8mb4) COLLATE utf8mb4_unicode_ci`;
  try {
    rows = await query(
      `SELECT user_id, ${tok('instrument_token')} AS instrument_token
       FROM option_positions WHERE status = 'open' AND lots > 0
       UNION ALL
       SELECT sp.user_id, ${tok('i.instrument_token')} AS instrument_token
       FROM stock_positions sp
       JOIN instruments i ON i.id = sp.instrument_id
       WHERE sp.status = 'open' AND sp.quantity > 0
       UNION ALL
       SELECT user_id, ${tok('instrument_token')} AS instrument_token
       FROM crypto_positions WHERE status = 'open' AND lots > 0
       UNION ALL
       SELECT user_id, ${tok('instrument_token')} AS instrument_token
       FROM international_positions WHERE status = 'open' AND lots > 0
       UNION ALL
       SELECT sp.user_id,
              ${tok("LOWER(CONCAT('stocks:', REPLACE(UPPER(TRIM(u.symbol)), '/', '')))")} AS instrument_token
       FROM us_stock_positions sp
       JOIN us_stocks_instruments u ON u.id = sp.us_stock_instrument_id
       WHERE sp.status = 'open' AND sp.quantity > 0`
    );
  } catch (err) {
    console.warn('[portfolioMonitor] full index query failed, falling back:', err.message);
    rows = await query(
      `SELECT user_id, ${tok('instrument_token')} AS instrument_token
       FROM option_positions WHERE status = 'open'
       UNION ALL
       SELECT sp.user_id, ${tok('i.instrument_token')} AS instrument_token
       FROM stock_positions sp
       JOIN instruments i ON i.id = sp.instrument_id
       WHERE sp.status = 'open' AND sp.quantity > 0`
    );
  }

  const nextTokenToUsers = new Map();
  const nextUsers = new Set();
  for (const row of rows || []) {
    const userId = Number(row.user_id);
    if (!Number.isFinite(userId)) continue;
    nextUsers.add(userId);
    let tok = normalizePriceToken(row.instrument_token);
    if (!tok && row.instrument_token) {
      // intl may store bare symbols in some rows — try as-is
      tok = normalizePriceToken(String(row.instrument_token));
    }
    if (!tok) continue;
    if (!nextTokenToUsers.has(tok)) nextTokenToUsers.set(tok, new Set());
    nextTokenToUsers.get(tok).add(userId);
  }

  tokenToUsers = nextTokenToUsers;

  // After index rebuild, re-check everyone once (wallet changes / missed ticks).
  for (const userId of nextUsers) dirtyUsers.add(userId);
  scheduleFlush();
}

function scheduleFlush() {
  if (!isRunning || flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    processUsers().catch((err) => {
      console.error('[portfolioMonitor] flush error:', err.message);
      lastError = err.message;
    });
  }, FLUSH_COALESCE_MS);
}

function onTokenPriceUpdate(token) {
  const users = tokenToUsers.get(token);
  if (!users || users.size === 0) return;
  for (const userId of users) dirtyUsers.add(userId);
  scheduleFlush();
}

async function processUserLiquidation(userId) {
  if (liquidatingUsers.has(userId)) return;
  const userRows = await query(
    'SELECT id, main_wallet_balance, loss_limit_percent FROM users WHERE id = ?',
    [userId]
  );
  const user = userRows?.[0];
  if (!user) return;

  const risk = await getUserMarginRiskSummary(userId, user.main_wallet_balance, user);
  const threshold = Number(risk.max_balance_loss_percent ?? risk.liquidation_margin_level) || 0;

  if (threshold <= 0) return;
  if (!shouldLiquidateByBalanceWipe(risk)) return;

  liquidatingUsers.add(userId);
  const conn = await getConnection();
  try {
    await conn.beginTransaction();

    const wallet = Number(risk.main_wallet_balance) || 0;
    const openLoss = Math.max(0, -(Number(risk.unrealized_pnl) || 0));
    const lossPct = Number(risk.balance_loss_pct);
    const lossPctLabel = Number.isFinite(lossPct) ? lossPct.toFixed(1) : 'n/a';
    const adminNote = `(Open loss ${lossPctLabel}% of wallet ₹${openLoss.toFixed(2)} / ₹${wallet.toFixed(2)} ≥ ${threshold}% threshold)`;
    const result = await liquidatePositionsByWorstLoss(conn, userId, {
      liquidationLevel: threshold,
      adminNote,
    });

    const closedCount =
      (result.closedOptions || 0) + (result.closedStocks || 0) + (result.closedOther || 0);
    if (closedCount <= 0) {
      await conn.commit();
      return;
    }

    const closedSummary = result.closedLabels.length
      ? result.closedLabels.join('; ')
      : '';
    const title = closedSummary
      ? `Squared off: ${closedSummary}`.slice(0, 120)
      : 'Positions squared off (balance loss)';
    const detailRaw =
      (closedSummary ? `Closed positions: ${closedSummary}. ` : '') +
      `Open loss ${lossPctLabel}% of wallet (₹${openLoss.toFixed(2)} / ₹${wallet.toFixed(2)}) ` +
      `at or above threshold ${threshold}%. ` +
      `Closed ${closedCount} position(s) (worst loss first). ` +
      `Margin released ₹${result.marginReleased.toFixed(2)}. ` +
      `Realized P&L ₹${result.totalPnl.toFixed(2)} applied to wallet.`;
    // Keep under legacy varchar limits if column was not migrated; TEXT is preferred.
    const detail = detailRaw.length > 2000 ? `${detailRaw.slice(0, 1997)}...` : detailRaw;

    await conn.execute(
      `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
       VALUES (?, 'portfolio_square_off', ?, ?, ?, 'user', ?)`,
      [
        userId,
        title,
        detail,
        result.totalPnl,
        userId,
      ]
    );

    await conn.commit();
    console.log(
      `[portfolioMonitor] User #${userId} liquidated: open loss ${lossPctLabel}% ≥ ${threshold}%, ` +
        `closed ${closedCount}, margin released ₹${result.marginReleased.toFixed(2)}, P&L ₹${result.totalPnl.toFixed(2)}`
    );
  } catch (err) {
    await conn.rollback();
    console.error(`[portfolioMonitor] User #${userId} liquidation failed:`, err.message);
    lastError = err.message;
  } finally {
    conn.release();
    liquidatingUsers.delete(userId);
  }
}

async function processUsers() {
  if (processing || !isRunning) return;
  if (await isPaperMode()) {
    dirtyUsers.clear();
    return;
  }
  processing = true;
  try {
    const userIds = [...dirtyUsers];
    dirtyUsers.clear();
    if (userIds.length === 0) return;

    for (const userId of userIds) {
      try {
        await processUserLiquidation(userId);
      } catch (err) {
        console.error(`[portfolioMonitor] User #${userId} check failed:`, err.message);
        lastError = err.message;
      }
    }
  } finally {
    processing = false;
  }
}

export async function startPortfolioMonitorService() {
  if (isRunning) {
    return { ok: true, message: 'Portfolio monitor already running' };
  }
  isRunning = true;
  lastError = null;
  processing = false;
  dirtyUsers.clear();

  try {
    await refreshPositionIndex();
  } catch (err) {
    console.error('[portfolioMonitor] initial index load failed:', err.message);
    lastError = err.message;
  }

  unsubscribePrice = onPriceUpdate(onTokenPriceUpdate);
  indexRefreshId = setInterval(() => {
    refreshPositionIndex().catch((err) => {
      console.error('[portfolioMonitor] index refresh failed:', err.message);
      lastError = err.message;
    });
  }, INDEX_REFRESH_MS);

  intervalId = setInterval(() => {
    if (dirtyUsers.size > 0) scheduleFlush();
  }, SAFETY_FLUSH_MS);

  console.log(
    '[portfolioMonitor] Started (tick-driven dirty users + 5s index/full safety scan)'
  );
  return { ok: true, message: 'Portfolio monitor started (tick-driven).' };
}

export async function stopPortfolioMonitorService() {
  if (!isRunning && !intervalId) {
    return { ok: true, message: 'Portfolio monitor was not running' };
  }
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  if (indexRefreshId) {
    clearInterval(indexRefreshId);
    indexRefreshId = null;
  }
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (unsubscribePrice) {
    unsubscribePrice();
    unsubscribePrice = null;
  }
  tokenToUsers = new Map();
  dirtyUsers.clear();
  isRunning = false;
  console.log('[portfolioMonitor] Stopped');
  return { ok: true, message: 'Portfolio monitor stopped' };
}

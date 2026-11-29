import { query } from '../db/index.js';
import { parseCryptoToken } from '../cryptoTickEngine.js';
import { getWalletSummary } from './leverage.js';
import { getEffectiveLossLimitPercent } from './paperTrading.js';
import { closeOptionPosition } from './closeOptionPosition.js';
import { closeCryptoPosition } from './cryptoPosition.js';
import {
  closeInternationalPosition,
  getInternationalSpreadPrice,
  getInternationalInstrument,
  segmentForMarket,
} from './internationalPosition.js';
import { closeStockLong, closeStockShort, closeUsStockLong, closeUsStockShort } from './stockPosition.js';
import { isPaperMode } from './paperTrading.js';
import { unrealizedOptionPnl, unrealizedStockPnl } from './portfolioPnl.js';
import { toLtpToken } from './internationalSymbol.js';
import { getPositionMarkPrice, getOptionPositionMarkPrice, getSpreadAwarePrice } from './spreadMarketPrice.js';

const RISK_KEYS = ['app_loss_limit_percent', 'margin_call_level_percent'];

let cached = { settings: null, at: 0 };
const CACHE_MS = 3000;

export async function getMarginRiskSettings() {
  const now = Date.now();
  if (cached.settings && now - cached.at < CACHE_MS) return cached.settings;
  const rows = await query(
    `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN (${RISK_KEYS.map(() => '?').join(',')})`,
    RISK_KEYS
  );
  const map = {};
  for (const k of RISK_KEYS) map[k] = '';
  (rows || []).forEach(({ key, value }) => { map[key] = value ?? ''; });

  const liquidation = Number(map.app_loss_limit_percent);
  const marginCall = Number(map.margin_call_level_percent);

  cached.settings = {
    /**
     * Max open loss as % of main wallet before worst-loss square-off.
     * Example: 70 on ₹1000 wallet → act when open loss ≥ ₹700.
     * (Stored in app_loss_limit_percent; field name kept for compatibility.)
     */
    max_balance_loss_percent: Number.isFinite(liquidation) && liquidation > 0 ? liquidation : 0,
    /** @deprecated alias — same as max_balance_loss_percent */
    liquidation_margin_level: Number.isFinite(liquidation) && liquidation > 0 ? liquidation : 0,
    /** Warning band — still based on broker margin level for UI. */
    margin_call_level: Number.isFinite(marginCall) && marginCall > 0 ? marginCall : 120,
  };
  cached.at = now;
  return cached.settings;
}

export function invalidateMarginRiskCache() {
  cached.at = 0;
}

/** Margin Level = (Equity / Used Margin) × 100. Null when no open margin. Display-only. */
export function computeMarginLevel(equity, usedMargin) {
  const used = Number(usedMargin) || 0;
  if (used <= 0) return null;
  const eq = Number(equity) || 0;
  return (eq / used) * 100;
}

/**
 * Open loss as % of wallet cash.
 * Wallet ₹1000, unrealized −₹700 → 70.
 */
export function computeBalanceLossPct(walletBalance, unrealizedPnl) {
  const wallet = Number(walletBalance) || 0;
  if (wallet <= 0) return null;
  const openLoss = Math.max(0, -(Number(unrealizedPnl) || 0));
  return (openLoss / wallet) * 100;
}

export function shouldLiquidateByBalanceWipe(risk) {
  const threshold = Number(risk?.max_balance_loss_percent ?? risk?.liquidation_margin_level) || 0;
  if (threshold <= 0) return false;

  const candidatesUsed = Number(risk?.margin_used) || 0;
  const hasExposure = candidatesUsed > 0
    || (Number(risk?.unrealized_pnl) || 0) !== 0;

  const wallet = Number(risk?.main_wallet_balance) || 0;
  if (wallet <= 0 && hasExposure) return true;

  const lossPct = risk?.balance_loss_pct;
  if (lossPct == null || !Number.isFinite(Number(lossPct))) return false;
  return Number(lossPct) >= threshold;
}

/**
 * Enrich wallet summary with risk fields.
 * Liquidation trigger = open loss % of wallet ≥ threshold (per-user / global).
 * Margin level kept for display / margin-call warning only.
 */
export function enrichWalletWithRisk(wallet, {
  liquidation_margin_level = 0,
  max_balance_loss_percent = null,
  margin_call_level = 120,
  user_liquidation_override = null,
} = {}) {
  const thresholdRaw = user_liquidation_override != null && user_liquidation_override > 0
    ? user_liquidation_override
    : (max_balance_loss_percent != null ? max_balance_loss_percent : liquidation_margin_level);
  const threshold = Number(thresholdRaw) > 0 ? Number(thresholdRaw) : 0;

  const margin_level = computeMarginLevel(wallet.equity, wallet.margin_used);
  const free_margin = wallet.margin_available;
  const balance_loss_pct = computeBalanceLossPct(wallet.main_wallet_balance, wallet.unrealized_pnl);

  const enriched = {
    ...wallet,
    free_margin,
    margin_level,
    balance_loss_pct,
    max_balance_loss_percent: threshold,
    /** Alias for older clients / UI */
    liquidation_margin_level: threshold,
    margin_call_level,
    in_margin_call: margin_level != null && margin_call_level > 0 && margin_level <= margin_call_level,
  };
  enriched.at_liquidation_risk = shouldLiquidateByBalanceWipe(enriched);
  return enriched;
}

export async function getUserMarginRiskSummary(userId, mainBalance, user = null, conn = null) {
  const wallet = await getWalletSummary(userId, mainBalance, conn);
  const riskSettings = await getMarginRiskSettings();
  const userPct = user ? await getEffectiveLossLimitPercent(user) : null;
  return enrichWalletWithRisk(wallet, {
    liquidation_margin_level: riskSettings.liquidation_margin_level,
    max_balance_loss_percent: riskSettings.max_balance_loss_percent,
    margin_call_level: riskSettings.margin_call_level,
    user_liquidation_override: userPct,
  });
}

/** List open positions with live MTM, sorted worst loss first (all markets). */
export async function listOpenPositionsForLiquidation(userId, conn) {
  const [optRows] = await conn.execute(
    `SELECT op.id, op.instrument_token AS instrumentToken, op.display_name AS displayName,
            op.lots, op.lot_size AS lotSize, op.avg_price AS avgPrice, op.side,
            op.margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed, op.option_type AS optionType, op.strike_id AS strikeId,
            oi.spread_deviation AS spreadDeviation, oi.is_mcx AS isMcx,
            oi.option_spread_percent AS optionSpreadPercent, oi.option_spread_cap_rs AS optionSpreadCapRs
     FROM option_positions op
     LEFT JOIN option_instruments oi ON oi.id = op.option_instrument_id
     WHERE op.user_id = ? AND op.status = 'open' AND op.lots > 0`,
    [userId]
  );
  const [stockRows] = await conn.execute(
    `SELECT sp.id, sp.quantity, sp.avg_price AS avgPrice, sp.margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed, sp.side,
            i.name AS instrumentName, i.instrument_token AS instrumentToken,
            i.spread_deviation AS spreadDeviation
     FROM stock_positions sp
     JOIN instruments i ON i.id = sp.instrument_id
     WHERE sp.user_id = ? AND sp.status = 'open' AND sp.quantity > 0`,
    [userId]
  );

  let cryptoRows = [];
  try {
    const [rows] = await conn.execute(
      `SELECT cp.id, cp.instrument_token AS instrumentToken, cp.display_name AS displayName, cp.symbol,
              cp.lots, cp.lot_size AS lotSize, cp.avg_price AS avgPrice, cp.side,
              cp.margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed, ci.spread_deviation AS spreadDeviation
       FROM crypto_positions cp
       LEFT JOIN crypto_instruments ci ON ci.id = cp.crypto_instrument_id
       WHERE cp.user_id = ? AND cp.status = 'open' AND cp.lots > 0`,
      [userId]
    );
    cryptoRows = rows || [];
  } catch (_) {}

  let intlRows = [];
  try {
    const [rows] = await conn.execute(
      `SELECT id, market, instrument_id AS instrumentId, instrument_token AS instrumentToken, display_name AS displayName, symbol,
              lots, lot_size AS lotSize, avg_price AS avgPrice, side, margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed
       FROM international_positions
       WHERE user_id = ? AND status = 'open' AND lots > 0`,
      [userId]
    );
    intlRows = rows || [];
  } catch (_) {}

  let usRows = [];
  try {
    const [rows] = await conn.execute(
      `SELECT sp.id, sp.quantity, sp.avg_price AS avgPrice, sp.margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed, sp.side,
              u.name AS instrumentName, u.symbol, u.spread_deviation AS spreadDeviation
       FROM us_stock_positions sp
       JOIN us_stocks_instruments u ON u.id = sp.us_stock_instrument_id
       WHERE sp.user_id = ? AND sp.status = 'open' AND sp.quantity > 0`,
      [userId]
    );
    usRows = rows || [];
  } catch (_) {}

  const items = [];

  for (const pos of optRows || []) {
    const ltpNum = getOptionPositionMarkPrice(pos) ?? Number(pos.avgPrice);
    const unrealizedPnl = unrealizedOptionPnl(pos, ltpNum) ?? 0;
    items.push({
      kind: 'option',
      id: pos.id,
      label: pos.displayName || 'Option',
      unrealizedPnl,
      marginUsed: Number(pos.marginUsed) || 0,
      ltp: ltpNum,
      option: pos,
    });
  }

  for (const pos of stockRows || []) {
    const ltpNum = getPositionMarkPrice(
      pos.instrumentToken,
      pos.spreadDeviation ?? 0,
      pos.side || 'BUY'
    ) ?? Number(pos.avgPrice);
    const unrealizedPnl = unrealizedStockPnl(pos, ltpNum) ?? 0;
    items.push({
      kind: 'stock',
      id: pos.id,
      label: pos.instrumentName || 'Stock',
      unrealizedPnl,
      marginUsed: Number(pos.marginUsed) || 0,
      ltp: ltpNum,
      stock: pos,
    });
  }

  for (const pos of cryptoRows) {
    const sym = parseCryptoToken(pos.instrumentToken) || pos.symbol;
    const token = pos.instrumentToken || (sym ? `crypto:${String(sym).toUpperCase()}` : null);
    const ltpNum = getPositionMarkPrice(token, pos.spreadDeviation ?? 0, pos.side || 'BUY')
      ?? Number(pos.avgPrice);
    const qty = (Number(pos.lots) || 0) * (Number(pos.lotSize) || 1);
    const avg = Number(pos.avgPrice) || 0;
    const unrealizedPnl = pos.side === 'SELL' ? (avg - ltpNum) * qty : (ltpNum - avg) * qty;
    items.push({
      kind: 'crypto',
      id: pos.id,
      label: pos.displayName || sym || 'Crypto',
      unrealizedPnl,
      marginUsed: Number(pos.marginUsed) || 0,
      ltp: ltpNum,
      crypto: pos,
    });
  }

  const intlSpreadCache = new Map();
  for (const pos of intlRows) {
    const cacheKey = `${pos.market}:${pos.instrumentId}`;
    let intlSpread = intlSpreadCache.get(cacheKey);
    if (intlSpread == null) {
      const inst = await getInternationalInstrument(pos.market, pos.instrumentId).catch(() => null);
      intlSpread = Number(inst?.spreadDeviation) || 0;
      intlSpreadCache.set(cacheKey, intlSpread);
    }
    const markSide = pos.side === 'SELL' ? 'BUY' : 'SELL';
    const ltpRaw = getInternationalSpreadPrice(pos.instrumentToken, intlSpread, markSide);
    const ltpNum = ltpRaw != null && !isNaN(Number(ltpRaw)) ? Number(ltpRaw) : Number(pos.avgPrice);
    const qty = (Number(pos.lots) || 0) * (Number(pos.lotSize) || 1);
    const avg = Number(pos.avgPrice) || 0;
    const unrealizedPnl = pos.side === 'SELL' ? (avg - ltpNum) * qty : (ltpNum - avg) * qty;
    items.push({
      kind: 'intl',
      id: pos.id,
      label: pos.displayName || pos.symbol || pos.market,
      unrealizedPnl,
      marginUsed: Number(pos.marginUsed) || 0,
      ltp: ltpNum,
      intl: pos,
    });
  }

  for (const pos of usRows) {
    const token = toLtpToken('stocks', pos.symbol);
    const ltpNum = getPositionMarkPrice(token, pos.spreadDeviation ?? 0, pos.side || 'BUY')
      ?? getSpreadAwarePrice(token, pos.spreadDeviation ?? 0, pos.side === 'SELL' ? 'BUY' : 'SELL')
      ?? Number(pos.avgPrice);
    const unrealizedPnl = unrealizedStockPnl(pos, ltpNum) ?? 0;
    items.push({
      kind: 'us_stock',
      id: pos.id,
      label: pos.instrumentName || pos.symbol || 'US Stock',
      unrealizedPnl,
      marginUsed: Number(pos.marginUsed) || 0,
      ltp: ltpNum,
      usStock: pos,
    });
  }

  items.sort((a, b) => a.unrealizedPnl - b.unrealizedPnl);
  return items;
}

async function cancelPendingGtts(conn, userId) {
  await conn.execute(
    "UPDATE option_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND status = 'pending'",
    [userId]
  );
  try {
    await conn.execute(
      "UPDATE market_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND status = 'pending'",
      [userId]
    );
  } catch (_) {}
}

async function closeOneLiquidationPosition(conn, userId, user, paper, item, adminNote) {
  if (item.kind === 'option') {
    const pos = item.option;
    const lots = Number(pos.lots) || 0;
    return closeOptionPosition(conn, {
      positionId: pos.id,
      userId,
      lots,
      price: item.ltp,
      skipMarketCheck: true,
      skipPolicyCheck: true,
      adminNote,
    });
  }

  if (item.kind === 'crypto') {
    const pos = item.crypto;
    return closeCryptoPosition(conn, {
      positionId: pos.id,
      userId,
      lots: pos.lots,
      price: item.ltp,
      skipPolicyCheck: true,
      adminNote,
    });
  }

  if (item.kind === 'intl') {
    const pos = item.intl;
    return closeInternationalPosition(conn, {
      positionId: pos.id,
      userId,
      lots: pos.lots,
      price: item.ltp,
      segment: segmentForMarket(pos.market),
      skipPolicyCheck: true,
      adminNote,
    });
  }

  if (item.kind === 'us_stock') {
    const pos = item.usStock;
    const closeQty = Number(pos.quantity) || 0;
    const side = pos.side || 'BUY';
    const common = {
      userId,
      user,
      positionId: pos.id,
      instrumentName: pos.instrumentName || pos.symbol || 'US Stock',
      availableQty: closeQty,
      avgPrice: Number(pos.avgPrice) || 0,
      positionMarginUsed: Number(pos.marginUsed) || 0,
      positionBonusMarginUsed: Number(pos.bonusMarginUsed ?? pos.bonus_margin_used) || 0,
      closeQty,
      prc: Number(item.ltp) || 0,
      skipPolicyCheck: true,
      createdAt: pos.createdAt,
      adminNote,
    };
    const result = side === 'SELL'
      ? await closeUsStockShort(conn, common)
      : await closeUsStockLong(conn, common);
    return { pnl: Number(result.pnl) || 0, marginRelease: Number(result.marginRelease) || 0 };
  }

  const pos = item.stock;
  const closeQty = Number(pos.quantity) || 0;
  const side = pos.side || 'BUY';
  const common = {
    userId,
    user,
    positionId: pos.id,
    instrumentName: pos.instrumentName || 'Stock',
    availableQty: closeQty,
    avgPrice: Number(pos.avgPrice) || 0,
    positionMarginUsed: Number(pos.marginUsed) || 0,
    positionBonusMarginUsed: Number(pos.bonusMarginUsed ?? pos.bonus_margin_used) || 0,
    closeQty,
    prc: item.ltp,
    paper,
    adminNote,
  };
  if (side === 'SELL') return closeStockShort(conn, common);
  return closeStockLong(conn, common);
}

/**
 * Close positions starting with maximum open loss until wallet loss % is under threshold.
 * Example: wallet ₹1000, threshold 70 → keep closing worst loss while open loss ≥ ₹700.
 */
export async function liquidatePositionsByWorstLoss(conn, userId, {
  liquidationLevel,
  adminNote = '(Balance-loss liquidation)',
} = {}) {
  const [users] = await conn.execute(
    'SELECT id, main_wallet_balance, stocks_balance, loss_limit_percent FROM users WHERE id = ? FOR UPDATE',
    [userId]
  );
  const user = users[0];
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });

  const paper = await isPaperMode();
  let totalPnl = 0;
  let marginReleased = 0;
  let closedOptions = 0;
  let closedStocks = 0;
  let closedOther = 0;
  const closedLabels = [];

  // Free limit-order blocked margin so the account can recover after closes.
  await cancelPendingGtts(conn, userId);

  const maxIterations = 100;
  for (let i = 0; i < maxIterations; i += 1) {
    const [balRows] = await conn.execute(
      'SELECT main_wallet_balance FROM users WHERE id = ?',
      [userId]
    );
    const mainBal = Number(balRows[0]?.main_wallet_balance) || 0;
    const risk = await getUserMarginRiskSummary(userId, mainBal, user, conn);
    const threshold = Number(liquidationLevel) > 0
      ? Number(liquidationLevel)
      : Number(risk.max_balance_loss_percent) || 0;

    if (threshold <= 0) break;

    const candidates = await listOpenPositionsForLiquidation(userId, conn);
    if (!candidates.length) break;

    const riskForCheck = { ...risk, max_balance_loss_percent: threshold, liquidation_margin_level: threshold };
    if (!shouldLiquidateByBalanceWipe(riskForCheck)) break;

    const worst = candidates[0];
    const result = await closeOneLiquidationPosition(conn, userId, user, paper, worst, adminNote);
    const pnl = Number(result.pnl) || 0;
    totalPnl += pnl;
    marginReleased += Number(worst.marginUsed) || 0;
    closedLabels.push(`${worst.label} (MTM ₹${worst.unrealizedPnl.toFixed(2)})`);
    if (worst.kind === 'option') closedOptions += 1;
    else if (worst.kind === 'stock' || worst.kind === 'us_stock') closedStocks += 1;
    else closedOther += 1;
  }

  const remaining = await listOpenPositionsForLiquidation(userId, conn);
  if (remaining.length) {
    const [balRows] = await conn.execute(
      'SELECT main_wallet_balance FROM users WHERE id = ?',
      [userId]
    );
    const mainBal = Number(balRows[0]?.main_wallet_balance) || 0;
    const risk = await getUserMarginRiskSummary(userId, mainBal, user, conn);
    const threshold = Number(liquidationLevel) > 0
      ? Number(liquidationLevel)
      : Number(risk.max_balance_loss_percent) || 0;
    const riskForCheck = { ...risk, max_balance_loss_percent: threshold, liquidation_margin_level: threshold };
    if (shouldLiquidateByBalanceWipe(riskForCheck)) {
      const flush = await liquidateAllUserPositions(conn, userId, { adminNote });
      totalPnl += Number(flush.totalPnl) || 0;
      closedOptions += flush.closedOptions || 0;
      closedStocks += flush.closedStocks || 0;
      closedOther += (flush.closedCrypto || 0) + (flush.closedIntl || 0) + (flush.closedUs || 0);
      closedLabels.push('(remaining positions — full square-off)');
    }
  }

  return {
    totalPnl,
    marginReleased,
    closedOptions,
    closedStocks,
    closedOther,
    closedLabels,
  };
}

/** Square off all open positions across markets (forced liquidation). */
export async function liquidateAllUserPositions(conn, userId, { adminNote = '(Balance-loss liquidation)' } = {}) {
  const [users] = await conn.execute(
    'SELECT id, main_wallet_balance, stocks_balance, loss_limit_percent FROM users WHERE id = ? FOR UPDATE',
    [userId]
  );
  const user = users[0];
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });

  const paper = await isPaperMode();
  let totalPnl = 0;
  const candidates = await listOpenPositionsForLiquidation(userId, conn);
  let closedOptions = 0;
  let closedStocks = 0;
  let closedCrypto = 0;
  let closedIntl = 0;
  let closedUs = 0;

  for (const item of candidates) {
    try {
      const result = await closeOneLiquidationPosition(conn, userId, user, paper, item, adminNote);
      totalPnl += Number(result.pnl) || 0;
      if (item.kind === 'option') closedOptions += 1;
      else if (item.kind === 'stock') closedStocks += 1;
      else if (item.kind === 'crypto') closedCrypto += 1;
      else if (item.kind === 'intl') closedIntl += 1;
      else if (item.kind === 'us_stock') closedUs += 1;
    } catch (err) {
      console.error('[marginRisk] liquidateAll close failed', item.kind, item.id, err.message);
    }
  }

  await cancelPendingGtts(conn, userId);

  return {
    totalPnl,
    closedOptions,
    closedStocks,
    closedCrypto,
    closedIntl,
    closedUs,
  };
}

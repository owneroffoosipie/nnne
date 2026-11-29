import { query } from '../db/index.js';
import { getCombinedUnrealizedPnl } from './portfolioPnl.js';
import {
  computeBonusWalletSplit,
  deductBonusWallet,
  getUserBonusWallet,
} from './bonusWallet.js';

const LEVERAGE_KEYS = [
  'leverage_stocks_intraday', 'leverage_stocks_carry',
  'leverage_options_intraday', 'leverage_options_carry',
  'leverage_futures_intraday', 'leverage_futures_carry',
  'leverage_nfo_index_intraday', 'leverage_nfo_index_carry',
  'leverage_mcx_intraday', 'leverage_mcx_carry',
  'leverage_crypto_intraday', 'leverage_crypto_carry',
  'leverage_forex_intraday', 'leverage_forex_carry',
  'leverage_comex_intraday', 'leverage_comex_carry',
  'leverage_indices_intraday', 'leverage_indices_carry',
  'leverage_us_stocks_intraday', 'leverage_us_stocks_carry',
];

export { LEVERAGE_KEYS };

let cached = { settings: null, at: 0 };
const CACHE_MS = 3000;

export async function getLeverageSettings() {
  const now = Date.now();
  if (cached.settings && now - cached.at < CACHE_MS) return cached.settings;
  const rows = await query(
    `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN (${LEVERAGE_KEYS.map(() => '?').join(',')})`,
    LEVERAGE_KEYS
  );
  const settings = {};
  for (const k of LEVERAGE_KEYS) settings[k] = '1';
  (rows || []).forEach(({ key, value }) => { settings[key] = value ?? '1'; });
  cached.settings = settings;
  cached.at = now;
  return settings;
}

export function invalidateLeverageCache() {
  cached.at = 0;
}

/** stocks | options | futures | nfo_index | mcx | crypto | forex | comex | indices | us_stocks */
export function normalizeLeverageOptionType(optionType, ctx = {}) {
  const raw = optionType ?? ctx.type ?? null;
  if (raw != null && raw !== '') {
    const u = String(raw).toUpperCase();
    if (u === 'INDEX') return 'IDX';
    if (u === 'IDX' || u === 'FUT' || u === 'CE' || u === 'PE') return u;
    return String(raw);
  }
  const instType = String(ctx.instrumentType || ctx.instrument_type || '').toLowerCase();
  if (instType === 'index' && ctx.strikeId == null && ctx.strike_id == null) return 'IDX';
  return raw;
}

export function isNfoIndexUnderlying({ isMcx, isFuture } = {}) {
  return !isMcx && !isFuture;
}

export function resolveTradingSegment({
  kind,
  isMcx,
  isFuture,
  optionType,
  isCrypto,
  isForex,
  isComex,
  isUsStock,
  instrumentType,
  strikeId,
}) {
  if (kind === 'forex' || isForex) return 'forex';
  if (kind === 'comex' || isComex) return 'comex';
  if (kind === 'indices') return 'indices';
  if (kind === 'us_stock' || kind === 'us_stocks' || isUsStock) return 'us_stocks';
  if (kind === 'crypto' || isCrypto) return 'crypto';
  if (kind === 'stock' || kind === 'stocks') return 'stocks';
  if (isMcx) return 'mcx';
  const opt = String(normalizeLeverageOptionType(optionType, { instrumentType, strikeId }) || '').toUpperCase();
  if (kind === 'nfo_index') return 'nfo_index';
  if (isFuture || opt === 'FUT') return 'futures';
  // NFO index spot (IDX) only — CE/PE use options leverage, not nfo_index.
  if (opt === 'IDX') return 'nfo_index';
  if (opt === 'CE' || opt === 'PE') return 'options';
  return 'options';
}

/** Per-instrument leverage override (MCX, futures, NFO index rows); null = use global segment setting. */
export function getInstrumentLeverageOverride(instrument, productType = 'intraday', optionType = null, segment = null) {
  if (!instrument) return null;
  const isMcx = !!(instrument.is_mcx ?? instrument.isMcx);
  const isFuture = !!(instrument.is_future ?? instrument.isFuture);
  const seg = segment || resolveTradingSegment({
    isMcx,
    isFuture,
    optionType,
  });
  const allowsOverride = isMcx || isFuture || seg === 'nfo_index';
  if (!allowsOverride) return null;
  const raw = productType === 'carry'
    ? (instrument.leverage_carry ?? instrument.leverageCarry)
    : (instrument.leverage_intraday ?? instrument.leverageIntraday);
  if (raw == null || raw === '') return null;
  const val = Number(raw);
  return Number.isFinite(val) && val >= 1 ? val : null;
}

export function getLeverageMultiplier(settings, segment, productType = 'intraday', instrument = null, optionType = null) {
  const override = getInstrumentLeverageOverride(instrument, productType, optionType, segment);
  if (override != null) return override;
  const suffix = productType === 'carry' ? 'carry' : 'intraday';
  const key = `leverage_${segment}_${suffix}`;
  const val = Number(settings?.[key]);
  return Number.isFinite(val) && val >= 1 ? val : 1;
}

export function computeLeveragedMargin(grossExposure, leverage) {
  const lev = Math.max(1, Number(leverage) || 1);
  const gross = Math.max(0, Number(grossExposure) || 0);
  return gross / lev;
}

export async function getOptionInstrumentSegment(optionInstrumentId, optionType, pos = {}, inst = null) {
  let instrument = inst;
  if (!instrument) {
    const rows = await query(
      'SELECT is_mcx AS isMcx, is_future AS isFuture FROM option_instruments WHERE id = ?',
      [optionInstrumentId]
    );
    instrument = rows?.[0] || {};
  }
  const resolved = resolveMarginOptionType(optionType, instrument, pos);
  return resolveTradingSegment({
    isMcx: !!instrument.isMcx,
    isFuture: !!instrument.isFuture,
    optionType: resolved,
    strikeId: pos.strikeId ?? pos.strike_id,
  });
}

/** Infer CE/PE/FUT/IDX for margin when option_type is missing or ambiguous. */
export function resolveMarginOptionType(rawType, inst, pos = {}) {
  const resolved = normalizeLeverageOptionType(rawType, {
    instrumentType: pos.instrumentType ?? pos.instrument_type,
    strikeId: pos.strikeId ?? pos.strike_id,
  });
  if (resolved) return resolved;

  const isMcx = !!(inst?.isMcx ?? inst?.is_mcx);
  const isFuture = !!(inst?.isFuture ?? inst?.is_future);
  if (isFuture) return 'FUT';
  if (resolved === 'IDX' || resolved === 'CE' || resolved === 'PE' || resolved === 'FUT') return resolved;
  if (!isMcx && !isFuture && (pos.strikeId != null || pos.strike_id != null)) return 'CE';
  return rawType || 'CE';
}

/** Sum of margin+charges reserved (lien) on pending limit/GTT buy and open-short orders. */
export async function getPendingGttReservedAmount(userId, conn = null, {
  excludeOptionGttId = null,
  excludeMarketGttId = null,
} = {}) {
  const optionSql = `
    SELECT COALESCE(SUM(total_amount), 0) AS total
    FROM option_gtt_orders
    WHERE user_id = ? AND status = 'pending' AND total_amount > 0
    ${excludeOptionGttId ? 'AND id != ?' : ''}`;
  const marketSql = `
    SELECT COALESCE(SUM(total_amount), 0) AS total
    FROM market_gtt_orders
    WHERE user_id = ? AND status = 'pending' AND total_amount > 0
    ${excludeMarketGttId ? 'AND id != ?' : ''}`;

  const optionParams = excludeOptionGttId ? [userId, excludeOptionGttId] : [userId];
  const marketParams = excludeMarketGttId ? [userId, excludeMarketGttId] : [userId];

  if (conn) {
    const [optRows] = await conn.execute(optionSql, optionParams);
    const [mktRows] = await conn.execute(marketSql, marketParams);
    return Number(optRows[0]?.total || 0) + Number(mktRows[0]?.total || 0);
  }

  const optRows = await query(optionSql, optionParams);
  const mktRows = await query(marketSql, marketParams);
  return Number(optRows?.[0]?.total || 0) + Number(mktRows?.[0]?.total || 0);
}

export async function getUserUsedMargin(userId, conn = null) {
  const stockSql = "SELECT COALESCE(SUM(margin_used), 0) AS total FROM stock_positions WHERE user_id = ? AND status = 'open'";
  const optSql = "SELECT COALESCE(SUM(margin_used), 0) AS total FROM option_positions WHERE user_id = ? AND status = 'open'";
  const cryptoSql = "SELECT COALESCE(SUM(margin_used), 0) AS total FROM crypto_positions WHERE user_id = ? AND status = 'open'";

  const intlSql = "SELECT COALESCE(SUM(margin_used), 0) AS total FROM international_positions WHERE user_id = ? AND status = 'open'";
  const usSql = "SELECT COALESCE(SUM(margin_used), 0) AS total FROM us_stock_positions WHERE user_id = ? AND status = 'open'";

  if (conn) {
    const [stockRows] = await conn.execute(stockSql, [userId]);
    const [optRows] = await conn.execute(optSql, [userId]);
    const [cryptoRows] = await conn.execute(cryptoSql, [userId]).catch(() => [[{ total: 0 }]]);
    const [intlRows] = await conn.execute(intlSql, [userId]).catch(() => [[{ total: 0 }]]);
    const [usRows] = await conn.execute(usSql, [userId]).catch(() => [[{ total: 0 }]]);
    return Number(stockRows[0]?.total || 0) + Number(optRows[0]?.total || 0) + Number(cryptoRows[0]?.total || 0)
      + Number(intlRows[0]?.total || 0) + Number(usRows[0]?.total || 0);
  }

  const stockRows = await query(stockSql, [userId]);
  const optRows = await query(optSql, [userId]);
  const cryptoRows = await query(cryptoSql, [userId]).catch(() => [{ total: 0 }]);
  const intlRows = await query(intlSql, [userId]).catch(() => [{ total: 0 }]);
  const usRows = await query(usSql, [userId]).catch(() => [{ total: 0 }]);
  return Number(stockRows?.[0]?.total || 0) + Number(optRows?.[0]?.total || 0) + Number(cryptoRows?.[0]?.total || 0)
    + Number(intlRows?.[0]?.total || 0) + Number(usRows?.[0]?.total || 0);
}

export async function getAdminMarginHold(userId, conn = null) {
  const uid = Number(userId);
  if (!uid) return 0;
  const sql = 'SELECT admin_margin_hold FROM users WHERE id = ? LIMIT 1';
  let rows;
  if (conn) {
    [rows] = await conn.execute(sql, [uid]);
  } else {
    rows = await query(sql, [uid]);
  }
  return Math.max(0, Number(rows?.[0]?.admin_margin_hold) || 0);
}

export async function getWalletSummary(userId, mainBalance, conn = null, gttExclude = {}) {
  const main = Number(mainBalance) || 0;
  const position_margin_used = await getUserUsedMargin(userId, conn);
  const gtt_margin_reserved = await getPendingGttReservedAmount(userId, conn, gttExclude);
  const admin_margin_hold = await getAdminMarginHold(userId, conn);
  const margin_used = position_margin_used + gtt_margin_reserved + admin_margin_hold;
  const unrealized_pnl = await getCombinedUnrealizedPnl(userId, conn);
  const equity = main + unrealized_pnl;
  const margin_available = equity - margin_used;
  return {
    main_wallet_balance: main,
    position_margin_used,
    gtt_margin_reserved,
    admin_margin_hold,
    margin_used,
    unrealized_pnl,
    equity,
    margin_available,
    used_margin: margin_used,
    available_balance: margin_available,
  };
}

/**
 * Validate user can open a new position using live margin available:
 * main wallet − margin used + combined unrealized P&L on open positions.
 *
 * Also enforces admin `min_free_margin_to_trade`: free margin must be at least
 * that floor before any new trade (trade size may be smaller).
 *
 * @param {object} opts
 * @param {number} opts.marginRequired - margin to block on the new position
 * @param {number} [opts.charges=0] - brokerage/taxes deducted from wallet
 * @param {number} [opts.premiumCredit=0] - premium received (short options), reduces cash needed
 */
export async function assertMarginAvailableForTrade(conn, userId, {
  marginRequired = 0,
  charges = 0,
  premiumCredit = 0,
  mainBalance = null,
  excludeOptionGttId = null,
  excludeMarketGttId = null,
  deductBonus = true,
} = {}) {
  let main = mainBalance;
  if (main == null) {
    const [users] = await conn.execute(
      'SELECT main_wallet_balance AS balance FROM users WHERE id = ?',
      [userId]
    );
    main = Number(users[0]?.balance) || 0;
  }

  const wallet = await getWalletSummary(userId, main, conn, {
    excludeOptionGttId,
    excludeMarketGttId,
  });
  const marginReq = Math.max(0, Number(marginRequired) || 0);
  const chargeAmt = Math.max(0, Number(charges) || 0);
  const premium = Math.max(0, Number(premiumCredit) || 0);
  const cashNeeded = Math.max(0, chargeAmt - premium);
  const totalNeeded = marginReq + cashNeeded;
  const bonusInfo = await getUserBonusWallet(userId, conn);
  const { bonusUsed, mainRequired } = computeBonusWalletSplit({
    totalNeeded,
    bonusBalance: bonusInfo.bonus_wallet_balance,
    usagePercent: bonusInfo.bonus_usage_percent,
  });
  const free = Number(wallet.margin_available) || 0;

  const minFree = await getMinFreeMarginToTrade(conn);
  if (minFree > 0 && free < minFree) {
    const err = Object.assign(
      new Error(
        `Minimum free margin ₹${minFree.toFixed(2)} required to open a new trade. ` +
        `Your free margin is ₹${free.toFixed(2)}.`
      ),
      {
        status: 400,
        code: 'MIN_FREE_MARGIN',
        min_free_margin: minFree,
        available: free,
        margin_available: free,
        required: totalNeeded,
        margin_required: marginReq,
        used_margin: wallet.margin_used,
        equity: wallet.equity,
      }
    );
    throw err;
  }

  if (minFree > 0 && marginReq > 0 && marginReq < minFree) {
    const err = Object.assign(
      new Error(
        `Minimum trade margin ₹${minFree.toFixed(2)} required to open a new trade. ` +
        `This order needs ₹${marginReq.toFixed(2)} margin.`
      ),
      {
        status: 400,
        code: 'MIN_TRADE_MARGIN',
        min_trade_margin: minFree,
        margin_required: marginReq,
        available: free,
        margin_available: free,
      }
    );
    throw err;
  }

  if (mainRequired > free) {
    const pnlPart = wallet.unrealized_pnl !== 0
      ? `, MTM P&L ${wallet.unrealized_pnl >= 0 ? '+' : ''}₹${wallet.unrealized_pnl.toFixed(2)}`
      : '';
    const lienPart = wallet.gtt_margin_reserved > 0
      ? `, limit-order lien ₹${wallet.gtt_margin_reserved.toFixed(2)}`
      : '';
    const adminHoldPart = wallet.admin_margin_hold > 0
      ? `, admin hold ₹${wallet.admin_margin_hold.toFixed(2)}`
      : '';
    const bonusPart = bonusUsed > 0
      ? ` (bonus ₹${bonusUsed.toFixed(2)} + main ₹${mainRequired.toFixed(2)})`
      : '';
    const err = Object.assign(
      new Error(
        `Insufficient free margin. Required ₹${mainRequired.toFixed(2)} from main wallet${bonusPart}` +
        ` for total ₹${totalNeeded.toFixed(2)} ` +
        `(margin ₹${marginReq.toFixed(2)}${cashNeeded > 0 ? ` + charges ₹${cashNeeded.toFixed(2)}` : ''}), ` +
        `free margin ₹${free.toFixed(2)} ` +
        `(equity ₹${wallet.equity.toFixed(2)} − used ₹${wallet.margin_used.toFixed(2)}${lienPart}${adminHoldPart}${pnlPart}).`
      ),
      {
        status: 400,
        required: mainRequired,
        total_required: totalNeeded,
        margin_required: marginReq,
        charges_required: cashNeeded,
        bonus_used: bonusUsed,
        main_required: mainRequired,
        available: free,
        available_balance: free,
        margin_available: free,
        used_margin: wallet.margin_used,
        gtt_margin_reserved: wallet.gtt_margin_reserved,
        unrealized_pnl: wallet.unrealized_pnl,
        equity: wallet.equity,
      }
    );
    throw err;
  }

  if (deductBonus && bonusUsed > 0) {
    await deductBonusWallet(conn, userId, bonusUsed, {
      title: 'Bonus applied to trade',
      description: `Bonus wallet used ₹${bonusUsed.toFixed(2)} (${bonusInfo.bonus_usage_percent}% of order)`,
      metadata: {
        totalNeeded,
        mainRequired,
        bonusUsagePercent: bonusInfo.bonus_usage_percent,
      },
    });
  }

  return {
    ...wallet,
    total_required: totalNeeded,
    bonus_used: bonusUsed,
    main_required: mainRequired,
    bonus_wallet_balance: bonusInfo.bonus_wallet_balance,
    bonus_usage_percent: bonusInfo.bonus_usage_percent,
  };
}

let minFreeMarginCache = { value: 0, at: 0 };
const MIN_FREE_CACHE_MS = 5000;

/** Admin floor: free margin must be ≥ this to open any new trade (0 = disabled). */
export async function getMinFreeMarginToTrade(conn = null) {
  const now = Date.now();
  if (now - minFreeMarginCache.at < MIN_FREE_CACHE_MS) return minFreeMarginCache.value;
  try {
    let rows;
    if (conn) {
      const [r] = await conn.execute(
        "SELECT `value` FROM app_settings WHERE `key` = 'min_free_margin_to_trade' LIMIT 1"
      );
      rows = r;
    } else {
      rows = await query(
        "SELECT `value` FROM app_settings WHERE `key` = 'min_free_margin_to_trade' LIMIT 1"
      );
    }
    const raw = rows?.[0]?.value;
    const n = Number(raw);
    const value = Number.isFinite(n) && n > 0 ? n : 0;
    minFreeMarginCache = { value, at: now };
    return value;
  } catch {
    return 0;
  }
}

export function invalidateMinFreeMarginCache() {
  minFreeMarginCache.at = 0;
}

/**
 * Margin required to open a long/buy position with leverage.
 * Returns marginPortion (blocked) + charges (deducted from main wallet).
 */
export async function computeBuyMarginRequirement({
  grossExposure,
  segment,
  productType = 'intraday',
  charges = 0,
  instrument = null,
  optionType = null,
  userId = null,
}) {
  const { getEffectiveLeverageSettings } = await import('./userLeverage.js');
  const settings = userId
    ? await getEffectiveLeverageSettings(userId)
    : await getLeverageSettings();
  const leverage = getLeverageMultiplier(settings, segment, productType, instrument, optionType);
  const marginPortion = computeLeveragedMargin(grossExposure, leverage);
  const totalRequired = marginPortion + Math.max(0, Number(charges) || 0);
  return { leverage, marginPortion, totalRequired, settings };
}

/** @deprecated Use assertMarginAvailableForTrade */
export async function assertAvailableForTrade(conn, userId, mainBalance, totalRequired) {
  return assertMarginAvailableForTrade(conn, userId, {
    marginRequired: totalRequired,
    mainBalance,
  });
}

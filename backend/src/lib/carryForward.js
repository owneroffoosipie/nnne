import { query } from '../db/index.js';
import { getCryptoSpreadPrice, parseCryptoToken } from '../cryptoTickEngine.js';
import {
  getLeverageMultiplier,
  resolveMarginOptionType,
  resolveTradingSegment,
  computeLeveragedMargin,
  getWalletSummary,
} from './leverage.js';
import { getEffectiveLeverageSettings } from './userLeverage.js';
import {
  computeOptionShortMarginRequirement,
} from './optionShortMargin.js';
import { closeOptionPosition } from './closeOptionPosition.js';
import { closeStockLong, closeStockShort, closeUsStockLong, closeUsStockShort } from './stockPosition.js';
import { closeCryptoPosition } from './cryptoPosition.js';
import { closeInternationalPosition, getInternationalSpreadPrice, segmentForMarket } from './internationalPosition.js';
import { getSpreadAwarePrice, getPositionMarkPrice } from './spreadMarketPrice.js';
import { toLtpToken } from './internationalSymbol.js';
import { isPaperMode } from './paperTrading.js';

const SETTINGS_KEYS = ['carry_forward_check_time', 'carry_forward_last_run_date'];

let settingsCache = { at: 0, checkTime: '15:15', lastRunDate: '' };
const CACHE_MS = 5000;

export function productTypeToTag(productType, kind = 'option') {
  if (productType === 'carry') return kind === 'stock' ? 'CNC' : 'NRML';
  return kind === 'stock' ? 'MIS' : 'MIS';
}

export async function getCarryForwardSettings() {
  const now = Date.now();
  if (now - settingsCache.at < CACHE_MS) return settingsCache;
  const rows = await query(
    `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN (${SETTINGS_KEYS.map(() => '?').join(',')})`,
    SETTINGS_KEYS
  );
  const map = {};
  for (const k of SETTINGS_KEYS) map[k] = '';
  (rows || []).forEach(({ key, value }) => { map[key] = value ?? ''; });
  settingsCache = {
    at: now,
    checkTime: map.carry_forward_check_time || '15:15',
    lastRunDate: map.carry_forward_last_run_date || '',
  };
  return settingsCache;
}

export function invalidateCarryForwardSettingsCache() {
  settingsCache.at = 0;
}

export async function setCarryForwardLastRunDate(dateStr) {
  await query(
    'INSERT INTO app_settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
    ['carry_forward_last_run_date', dateStr]
  );
  invalidateCarryForwardSettingsCache();
}

/** Current date/time parts in IST. */
export function getIstNowParts() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const get = (type) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    hour: Number(get('hour')) || 0,
    minute: Number(get('minute')) || 0,
  };
}

export function parseCheckTime(timeStr) {
  const normalized = String(timeStr || '15:15').trim().slice(0, 5);
  const [h, m] = normalized.split(':');
  return { hour: Number(h) || 15, minute: Number(m) || 15 };
}

export function minutesSinceMidnightIst(parts) {
  return (Number(parts.hour) || 0) * 60 + (Number(parts.minute) || 0);
}

/** True when current IST is within windowMinutes of admin check time (same hour). */
export function isWithinCarryForwardWindow(checkTime, windowMinutes = 1) {
  const target = parseCheckTime(checkTime);
  const ist = getIstNowParts();
  if (ist.hour !== target.hour) return false;
  return Math.abs(ist.minute - target.minute) <= windowMinutes;
}

/**
 * True when current IST is at or after the scheduled check time today.
 * Pair with lastRunDate so the job runs once, then stays silent until tomorrow.
 */
export function isCarryForwardDue(checkTime, lastRunDate = '') {
  const ist = getIstNowParts();
  if (lastRunDate && lastRunDate === ist.date) return false;
  const target = parseCheckTime(checkTime);
  const nowMins = minutesSinceMidnightIst(ist);
  const targetMins = target.hour * 60 + target.minute;
  return nowMins >= targetMins;
}

/**
 * IST calendar date this scheduled run settles.
 * Early-morning times (before 06:00) settle the previous calendar day's positions
 * (e.g. 02:30 AM carries overnight MIS from the prior day).
 */
export function getCarryForwardSettlementDate(checkTime, istParts = null) {
  const ist = istParts || getIstNowParts();
  const target = parseCheckTime(checkTime);
  if (target.hour < 6) {
    return shiftIstDate(ist.date, -1);
  }
  return ist.date;
}

/** Shift YYYY-MM-DD by deltaDays in Asia/Kolkata calendar terms. */
export function shiftIstDate(dateStr, deltaDays) {
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const utc = Date.UTC(y, m - 1, d + deltaDays, 6, 30, 0); // noon IST ≈ 06:30 UTC
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(utc));
  const get = (type) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

async function loadOptionInstrument(conn, optionInstrumentId) {
  const [rows] = await conn.execute(
    `SELECT id, lot_size AS lotSize, sell_margin_atm AS sellMarginAtm, is_mcx AS isMcx, is_future AS isFuture,
            leverage_intraday AS leverageIntraday, leverage_carry AS leverageCarry
     FROM option_instruments WHERE id = ?`,
    [optionInstrumentId]
  );
  return rows[0] || null;
}

export async function computeStockCarryMarginRequired(pos, settings) {
  const qty = Number(pos.quantity) || 0;
  if (qty <= 0) return 0;
  const price = Number(pos.avgPrice ?? pos.avg_price) || 0;
  const gross = price * qty;
  const lev = getLeverageMultiplier(settings, 'stocks', 'carry');
  return computeLeveragedMargin(gross, lev);
}

export async function computeOptionCarryMarginRequired(pos, inst, settings) {
  const lots = Number(pos.lots) || 0;
  if (lots <= 0) return 0;
  const lotSize = Number(pos.lotSize ?? pos.lot_size) || 1;
  const price = Number(pos.avgPrice ?? pos.avg_price) || 0;
  const side = pos.side || 'BUY';
  const intradayMargin = Number(pos.marginUsed ?? pos.margin_used) || 0;
  const optionType = resolveMarginOptionType(pos.optionType ?? pos.option_type, inst, pos);

  if (side === 'SELL') {
    const marginCalc = await computeOptionShortMarginRequirement({
      inst,
      optionType,
      lots,
      price,
      lotSize,
      chargesTotal: 0,
      productType: 'carry',
      userId: pos.userId ?? pos.user_id ?? null,
    });
    return Math.max(marginCalc.marginPortion, intradayMargin);
  }

  const segment = resolveTradingSegment({
    isMcx: !!(inst?.is_mcx ?? inst?.isMcx),
    isFuture: !!(inst?.is_future ?? inst?.isFuture),
    optionType,
    strikeId: pos.strikeId ?? pos.strike_id,
  });
  const lev = getLeverageMultiplier(settings, segment, 'carry', inst, optionType);
  const gross = price * lots * lotSize;
  return Math.max(computeLeveragedMargin(gross, lev), intradayMargin);
}

export function computeCryptoCarryMarginRequired(pos, settings) {
  const lots = Number(pos.lots) || 0;
  if (lots <= 0) return 0;
  const lotSize = Number(pos.lotSize ?? pos.lot_size) || 1;
  const price = Number(pos.avgPrice ?? pos.avg_price) || 0;
  const gross = price * lots * lotSize;
  const lev = getLeverageMultiplier(settings, 'crypto', 'carry');
  return computeLeveragedMargin(gross, lev);
}

export function computeInternationalCarryMarginRequired(pos, settings) {
  const lots = Number(pos.lots) || 0;
  if (lots <= 0) return 0;
  const lotSize = Number(pos.lotSize ?? pos.lot_size) || 1;
  const price = Number(pos.avgPrice ?? pos.avg_price) || 0;
  const market = String(pos.market || 'forex').toLowerCase();
  const segment = market === 'comex' ? 'comex' : market === 'indices' ? 'indices' : 'forex';
  const gross = price * lots * lotSize;
  const lev = getLeverageMultiplier(settings, segment, 'carry');
  return computeLeveragedMargin(gross, lev);
}

export function computeUsStockCarryMarginRequired(pos, settings) {
  const qty = Number(pos.quantity) || 0;
  if (qty <= 0) return 0;
  const price = Number(pos.avgPrice ?? pos.avg_price) || 0;
  const gross = price * qty;
  const lev = getLeverageMultiplier(settings, 'us_stocks', 'carry');
  return computeLeveragedMargin(gross, lev);
}

async function resolveCarryMargin(kind, pos, inst, settings, carryMargin) {
  if (carryMargin != null) return carryMargin;
  if (kind === 'stock') return computeStockCarryMarginRequired(pos, settings);
  if (kind === 'option') return computeOptionCarryMarginRequired(pos, inst, settings);
  if (kind === 'crypto') return computeCryptoCarryMarginRequired(pos, settings);
  if (kind === 'intl') return computeInternationalCarryMarginRequired(pos, settings);
  if (kind === 'us_stock') return computeUsStockCarryMarginRequired(pos, settings);
  return Number(pos.marginUsed) || 0;
}

function markPriceForCandidate(candidate) {
  const { kind, pos, inst } = candidate;
  if (kind === 'crypto') {
    const sym = parseCryptoToken(pos.instrumentToken) || pos.symbol;
    const markSide = pos.side === 'SELL' ? 'BUY' : 'SELL';
    const ltpRaw = sym ? getCryptoSpreadPrice(sym, pos.spreadDeviation ?? 0, markSide) : null;
    return ltpRaw != null && !isNaN(Number(ltpRaw)) ? Number(ltpRaw) : Number(pos.avgPrice) || 0;
  }
  if (kind === 'intl') {
    const markSide = pos.side === 'SELL' ? 'BUY' : 'SELL';
    const ltpRaw = getInternationalSpreadPrice(pos.instrumentToken, 0, markSide);
    return ltpRaw != null && !isNaN(Number(ltpRaw)) ? Number(ltpRaw) : Number(pos.avgPrice) || 0;
  }
  if (kind === 'us_stock') {
    const token = toLtpToken('stocks', pos.symbol);
    const ltpRaw = getPositionMarkPrice(token, pos.spreadDeviation ?? 0, pos.side || 'BUY')
      ?? getSpreadAwarePrice(token, pos.spreadDeviation ?? 0, pos.side === 'SELL' ? 'BUY' : 'SELL');
    return ltpRaw != null && !isNaN(Number(ltpRaw)) ? Number(ltpRaw) : Number(pos.avgPrice) || 0;
  }
  if (kind === 'stock') {
    const ltpRaw = pos.instrumentToken
      ? getPositionMarkPrice(pos.instrumentToken, pos.spreadDeviation ?? 0, pos.side || 'BUY')
      : null;
    return ltpRaw != null && !isNaN(Number(ltpRaw)) ? Number(ltpRaw) : Number(pos.avgPrice) || 0;
  }
  if (kind === 'option') {
    const spread = pos.spreadDeviation ?? inst?.spread_deviation ?? inst?.spreadDeviation ?? 0;
    const ltpRaw = getPositionMarkPrice(pos.instrumentToken, spread, pos.side || 'BUY', {
      optionType: pos.optionType,
      strikeId: pos.strikeId,
      isMcx: !!(inst?.is_mcx ?? inst?.isMcx),
      optionInstrument: inst,
    });
    return ltpRaw != null && !isNaN(Number(ltpRaw)) ? Number(ltpRaw) : Number(pos.avgPrice) || 0;
  }
  const ltpRaw = getPositionMarkPrice(pos.instrumentToken, pos.spreadDeviation ?? 0, pos.side || 'BUY');
  return ltpRaw != null && !isNaN(Number(ltpRaw)) ? Number(ltpRaw) : Number(pos.avgPrice) || 0;
}

async function fetchOpenPositions(userId, conn) {
  const stockSql = `SELECT sp.id, sp.quantity, sp.avg_price AS avgPrice, sp.margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed, sp.side,
            sp.product_type AS productType, i.instrument_token AS instrumentToken, i.name AS instrumentName,
            i.spread_deviation AS spreadDeviation
     FROM stock_positions sp
     JOIN instruments i ON i.id = sp.instrument_id
     WHERE sp.user_id = ? AND sp.status = 'open' AND sp.quantity > 0`;
  const optSql = `SELECT op.id, op.instrument_token AS instrumentToken, op.display_name AS displayName, op.option_instrument_id AS optionInstrumentId,
            op.lots, op.lot_size AS lotSize, op.avg_price AS avgPrice, op.side, op.option_type AS optionType,
            op.strike_id AS strikeId, op.margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed, op.product_type AS productType,
            oi.spread_deviation AS spreadDeviation, oi.is_mcx AS isMcx
     FROM option_positions op
     LEFT JOIN option_instruments oi ON oi.id = op.option_instrument_id
     WHERE op.user_id = ? AND op.status = 'open' AND op.lots > 0`;
  const cryptoSql = `SELECT cp.id, cp.lots, cp.lot_size AS lotSize, cp.avg_price AS avgPrice, cp.margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed,
            cp.side, cp.product_type AS productType, cp.instrument_token AS instrumentToken,
            cp.display_name AS displayName, cp.symbol, ci.spread_deviation AS spreadDeviation
     FROM crypto_positions cp
     LEFT JOIN crypto_instruments ci ON ci.id = cp.crypto_instrument_id
     WHERE cp.user_id = ? AND cp.status = 'open' AND cp.lots > 0`;
  const intlSql = `SELECT id, market, lots, lot_size AS lotSize, avg_price AS avgPrice, margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed,
            side, product_type AS productType, instrument_token AS instrumentToken,
            display_name AS displayName, symbol
     FROM international_positions WHERE user_id = ? AND status = 'open' AND lots > 0`;
  const usStockSql = `SELECT sp.id, sp.quantity, sp.avg_price AS avgPrice, sp.margin_used AS marginUsed, bonus_margin_used AS bonusMarginUsed, sp.side,
            sp.product_type AS productType, u.name AS instrumentName, u.symbol, u.spread_deviation AS spreadDeviation
     FROM us_stock_positions sp
     JOIN us_stocks_instruments u ON u.id = sp.us_stock_instrument_id
     WHERE sp.user_id = ? AND sp.status = 'open' AND sp.quantity > 0`;

  if (conn) {
    const [stockRows] = await conn.execute(stockSql, [userId]);
    const [optRows] = await conn.execute(optSql, [userId]);
    const [cryptoRows] = await conn.execute(cryptoSql, [userId]).catch(() => [[]]);
    const [intlRows] = await conn.execute(intlSql, [userId]).catch(() => [[]]);
    const [usStockRows] = await conn.execute(usStockSql, [userId]).catch(() => [[]]);
    return {
      stocks: stockRows || [],
      options: optRows || [],
      crypto: cryptoRows || [],
      international: intlRows || [],
      usStocks: usStockRows || [],
    };
  }

  const stockRows = await query(stockSql, [userId]);
  const optRows = await query(optSql, [userId]);
  const cryptoRows = await query(cryptoSql, [userId]).catch(() => []);
  const intlRows = await query(intlSql, [userId]).catch(() => []);
  const usStockRows = await query(usStockSql, [userId]).catch(() => []);
  return {
    stocks: stockRows || [],
    options: optRows || [],
    crypto: cryptoRows || [],
    international: intlRows || [],
    usStocks: usStockRows || [],
  };
}

/**
 * Holding margin = carry-forward margin required for all open intraday (MIS) positions.
 * User can carry when equity >= carry_margin_used + holding_margin.
 */
export async function getUserCarryForwardSummary(userId, mainBalance, conn = null) {
  const wallet = await getWalletSummary(userId, mainBalance, conn);
  const settings = await getEffectiveLeverageSettings(userId);
  const { stocks, options, crypto, international, usStocks } = await fetchOpenPositions(userId, conn);

  let holdingMargin = 0;
  let intradayMarginUsed = 0;
  let carryMarginUsed = 0;
  let intradayCount = 0;

  const trackIntraday = async (pos, carryFn) => {
    const used = Number(pos.marginUsed) || 0;
    const pt = pos.productType || 'intraday';
    if (pt === 'carry') {
      carryMarginUsed += used;
    } else {
      intradayCount += 1;
      intradayMarginUsed += used;
      holdingMargin += Math.max(await carryFn(), used);
    }
  };

  for (const pos of stocks) {
    await trackIntraday(pos, () => computeStockCarryMarginRequired(pos, settings));
  }

  for (const pos of options) {
    await trackIntraday(pos, async () => {
      const inst = conn
        ? await loadOptionInstrument(conn, pos.optionInstrumentId)
        : (await query(
            `SELECT id, lot_size AS lotSize, sell_margin_atm AS sellMarginAtm, is_mcx AS isMcx, is_future AS isFuture,
                    leverage_intraday AS leverageIntraday, leverage_carry AS leverageCarry
             FROM option_instruments WHERE id = ?`,
            [pos.optionInstrumentId]
          ))[0];
      if (inst) return computeOptionCarryMarginRequired(pos, inst, settings);
      return Number(pos.marginUsed) || 0;
    });
  }

  for (const pos of crypto) {
    await trackIntraday(pos, async () => computeCryptoCarryMarginRequired(pos, settings));
  }

  for (const pos of international) {
    await trackIntraday(pos, async () => computeInternationalCarryMarginRequired(pos, settings));
  }

  for (const pos of usStocks) {
    await trackIntraday(pos, async () => computeUsStockCarryMarginRequired(pos, settings));
  }

  const totalMarginIfCarried = carryMarginUsed + holdingMargin;
  const canCarryForward = intradayCount === 0 || wallet.equity >= totalMarginIfCarried;

  let carriableCount = 0;
  let carriableMargin = 0;
  if (intradayCount > 0 && conn) {
    const candidates = await buildIntradayCarryCandidates(userId, conn);
    const selected = selectPositionsToCarry(candidates, wallet.equity, carryMarginUsed);
    carriableCount = selected.length;
    carriableMargin = selected.reduce((s, c) => s + c.carryMargin, 0);
  } else if (intradayCount > 0 && !conn) {
    carriableCount = canCarryForward ? intradayCount : 0;
    carriableMargin = canCarryForward ? holdingMargin : 0;
  }

  return {
    equity: wallet.equity,
    holding_margin: holdingMargin,
    intraday_margin_used: intradayMarginUsed,
    carry_margin_used: carryMarginUsed,
    total_margin_if_carried: totalMarginIfCarried,
    intraday_position_count: intradayCount,
    can_carry_forward: canCarryForward,
    can_carry_partial: !canCarryForward && carriableCount > 0 && carriableCount < intradayCount,
    carriable_position_count: carriableCount,
    carriable_margin: carriableMargin,
    margin_shortfall: canCarryForward ? 0 : Math.max(0, totalMarginIfCarried - wallet.equity),
  };
}

/** Build intraday positions with required carry (NRML) margin at avg entry price. */
async function buildIntradayCarryCandidates(userId, conn) {
  const settings = await getEffectiveLeverageSettings(userId);
  const { stocks, options, crypto, international, usStocks } = await fetchOpenPositions(userId, conn);
  const items = [];

  for (const pos of stocks) {
    if ((pos.productType || 'intraday') !== 'intraday') continue;
    items.push({
      key: `stock-${pos.id}`,
      kind: 'stock',
      id: pos.id,
      label: pos.instrumentName || 'Stock',
      carryMargin: await computeStockCarryMarginRequired(pos, settings),
      pos,
      inst: null,
    });
  }

  for (const pos of options) {
    if ((pos.productType || 'intraday') !== 'intraday') continue;
    const inst = await loadOptionInstrument(conn, pos.optionInstrumentId);
    if (!inst) continue;
    items.push({
      key: `option-${pos.id}`,
      kind: 'option',
      id: pos.id,
      label: pos.displayName || 'Option',
      carryMargin: await computeOptionCarryMarginRequired(pos, inst, settings),
      pos,
      inst,
    });
  }

  for (const pos of crypto) {
    if ((pos.productType || 'intraday') !== 'intraday') continue;
    items.push({
      key: `crypto-${pos.id}`,
      kind: 'crypto',
      id: pos.id,
      label: pos.displayName || pos.symbol || 'Crypto',
      carryMargin: computeCryptoCarryMarginRequired(pos, settings),
      pos,
      inst: null,
    });
  }

  for (const pos of international) {
    if ((pos.productType || 'intraday') !== 'intraday') continue;
    items.push({
      key: `intl-${pos.id}`,
      kind: 'intl',
      id: pos.id,
      label: pos.displayName || pos.symbol || pos.market || 'International',
      carryMargin: computeInternationalCarryMarginRequired(pos, settings),
      pos,
      inst: null,
    });
  }

  for (const pos of usStocks) {
    if ((pos.productType || 'intraday') !== 'intraday') continue;
    items.push({
      key: `us_stock-${pos.id}`,
      kind: 'us_stock',
      id: pos.id,
      label: pos.instrumentName || pos.symbol || 'US Stock',
      carryMargin: computeUsStockCarryMarginRequired(pos, settings),
      pos,
      inst: null,
    });
  }

  return items;
}

/** Build existing carry (NRML/CNC) positions with recalculated carry margin for revalidation. */
async function buildCarryPositionCandidates(userId, conn) {
  const settings = await getEffectiveLeverageSettings(userId);
  const { stocks, options, crypto, international, usStocks } = await fetchOpenPositions(userId, conn);
  const items = [];

  for (const pos of stocks) {
    if ((pos.productType || 'intraday') !== 'carry') continue;
    items.push({
      key: `stock-${pos.id}`,
      kind: 'stock',
      id: pos.id,
      label: pos.instrumentName || 'Stock',
      carryMargin: await computeStockCarryMarginRequired(pos, settings),
      pos,
      inst: null,
    });
  }

  for (const pos of options) {
    if ((pos.productType || 'intraday') !== 'carry') continue;
    const inst = await loadOptionInstrument(conn, pos.optionInstrumentId);
    if (!inst) continue;
    items.push({
      key: `option-${pos.id}`,
      kind: 'option',
      id: pos.id,
      label: pos.displayName || 'Option',
      carryMargin: await computeOptionCarryMarginRequired(pos, inst, settings),
      pos,
      inst,
    });
  }

  for (const pos of crypto) {
    if ((pos.productType || 'intraday') !== 'carry') continue;
    items.push({
      key: `crypto-${pos.id}`,
      kind: 'crypto',
      id: pos.id,
      label: pos.displayName || pos.symbol || 'Crypto',
      carryMargin: computeCryptoCarryMarginRequired(pos, settings),
      pos,
      inst: null,
    });
  }

  for (const pos of international) {
    if ((pos.productType || 'intraday') !== 'carry') continue;
    items.push({
      key: `intl-${pos.id}`,
      kind: 'intl',
      id: pos.id,
      label: pos.displayName || pos.symbol || pos.market || 'International',
      carryMargin: computeInternationalCarryMarginRequired(pos, settings),
      pos,
      inst: null,
    });
  }

  for (const pos of usStocks) {
    if ((pos.productType || 'intraday') !== 'carry') continue;
    items.push({
      key: `us_stock-${pos.id}`,
      kind: 'us_stock',
      id: pos.id,
      label: pos.instrumentName || pos.symbol || 'US Stock',
      carryMargin: computeUsStockCarryMarginRequired(pos, settings),
      pos,
      inst: null,
    });
  }

  return items;
}

/** True when equity covers recalculated carry holding margin (>= comparison). */
export function isCarryMarginEligible(equity, holdingMargin) {
  return Number(equity) >= Number(holdingMargin) - 1e-6;
}

export function sumRecalculatedCarryMargin(candidates) {
  return (candidates || []).reduce((s, c) => s + (Number(c.carryMargin) || 0), 0);
}

/**
 * Revalidate existing carry positions: recheck equity vs recalculated holding margin.
 * Does NOT change product_type or margin_used when eligible — audit/revalidation only.
 */
export async function revalidateExistingCarryPositions(conn, userId, user) {
  let candidates = await buildCarryPositionCandidates(userId, conn);
  if (!candidates.length) {
    return {
      revalidated: 0,
      carryLiquidated: 0,
      totalPnl: 0,
      revalidatedLabels: [],
      liquidatedLabels: [],
      equity: null,
      holdingMargin: 0,
    };
  }

  let mainBal = Number(user.main_wallet_balance) || 0;
  let totalPnl = 0;
  let carryLiquidated = 0;
  const liquidatedLabels = [];
  const adminNote = '(Carry forward monitor: insufficient equity for carry position revalidation)';

  while (candidates.length > 0) {
    const wallet = await getWalletSummary(userId, mainBal, conn);
    const equity = wallet.equity;
    const holdingMargin = sumRecalculatedCarryMargin(candidates);

    if (isCarryMarginEligible(equity, holdingMargin)) break;

    const toLiquidate = pickLiquidationCandidate(candidates);
    if (!toLiquidate) break;

    const { pnl, label } = await liquidateSingleCandidate(conn, userId, user, toLiquidate, adminNote);
    totalPnl += pnl;
    carryLiquidated += 1;
    liquidatedLabels.push(label);
    candidates = candidates.filter((c) => c.key !== toLiquidate.key);

    const [freshBal] = await conn.execute(
      'SELECT main_wallet_balance FROM users WHERE id = ?',
      [userId]
    );
    mainBal = Number(freshBal[0]?.main_wallet_balance) || mainBal;
  }

  const wallet = await getWalletSummary(userId, mainBal, conn);

  return {
    revalidated: candidates.length,
    carryLiquidated,
    totalPnl,
    revalidatedLabels: candidates.map((c) => c.label),
    liquidatedLabels,
    equity: wallet.equity,
    holdingMargin: sumRecalculatedCarryMargin(candidates),
  };
}

/** Resolve monitor action when carry revalidation and intraday phases are combined. */
export function resolveCombinedCarryForwardAction(reval, intraday) {
  const intradayAction = intraday?.action || null;
  const hasIntradayWork = intradayAction && intradayAction !== 'skipped';

  if (hasIntradayWork) return intradayAction;

  if (reval.carryLiquidated > 0 && reval.revalidated === 0) return 'carry_liquidated';
  if (reval.revalidated > 0) return 'revalidated';
  return 'skipped';
}

export function selectPositionsToCarry(candidates, equity, existingCarryMargin = 0) {
  const budget = Number(equity) || 0;
  const base = Number(existingCarryMargin) || 0;
  const sorted = [...candidates].sort((a, b) => a.carryMargin - b.carryMargin);
  const selected = [];
  let added = 0;

  for (const c of sorted) {
    const nextTotal = base + added + c.carryMargin;
    if (nextTotal <= budget + 1e-6) {
      selected.push(c);
      added += c.carryMargin;
    }
  }

  return selected;
}

function sortCandidatesByMarginDesc(candidates) {
  return [...candidates].sort((a, b) => {
    const score = (c) => Math.max(Number(c.pos?.marginUsed) || 0, Number(c.carryMargin) || 0);
    return score(b) - score(a);
  });
}

function estimateCandidateClosePnl(candidate) {
  const { kind, pos } = candidate;
  const prc = markPriceForCandidate(candidate);

  if (kind === 'stock') {
    const qty = Number(pos.quantity) || 0;
    const avg = Number(pos.avgPrice) || 0;
    const side = pos.side || 'BUY';
    return side === 'SELL' ? (avg - prc) * qty : (prc - avg) * qty;
  }

  if (kind === 'crypto' || kind === 'intl') {
    const lots = Number(pos.lots) || 0;
    const lotSize = Number(pos.lotSize) || 1;
    const avg = Number(pos.avgPrice) || 0;
    const qty = lots * lotSize;
    const side = pos.side || 'BUY';
    return side === 'SELL' ? (avg - prc) * qty : (prc - avg) * qty;
  }

  if (kind === 'us_stock') {
    const qty = Number(pos.quantity) || 0;
    const avg = Number(pos.avgPrice) || 0;
    const side = pos.side || 'BUY';
    return side === 'SELL' ? (avg - prc) * qty : (prc - avg) * qty;
  }

  const lots = Number(pos.lots) || 0;
  const lotSize = Number(pos.lotSize) || 1;
  const avg = Number(pos.avgPrice) || 0;
  const qty = lots * lotSize;
  const side = pos.side || 'BUY';
  return side === 'SELL' ? (avg - prc) * qty : (prc - avg) * qty;
}

function effectiveCarryMargin(candidate) {
  const carry = Number(candidate?.carryMargin) || 0;
  const intraday = Number(candidate?.pos?.marginUsed ?? candidate?.pos?.margin_used) || 0;
  return Math.max(carry, intraday);
}

async function canCarryCandidates(candidates, userId, mainBal, conn, equityOverride = null) {
  if (!candidates.length) return true;
  const summary = await getUserCarryForwardSummary(userId, mainBal, conn);
  const equity = equityOverride != null ? equityOverride : summary.equity;
  const needed = summary.carry_margin_used + candidates.reduce((s, c) => s + effectiveCarryMargin(c), 0);
  return equity >= needed - 1e-6;
}

async function equityAfterLiquidatingCandidate(userId, mainBal, conn, candidate) {
  const summary = await getUserCarryForwardSummary(userId, mainBal, conn);
  return summary.equity + estimateCandidateClosePnl(candidate);
}

/**
 * Pick the highest-margin position to liquidate when that unlocks carrying all others.
 * Otherwise liquidate the highest-margin position to free margin and retry.
 */
export function pickLiquidationCandidate(candidates) {
  if (!candidates.length) return null;
  return sortCandidatesByMarginDesc(candidates)[0];
}

export async function pickStrategicLiquidation(candidates, userId, mainBal, conn) {
  const sorted = sortCandidatesByMarginDesc(candidates);
  for (const c of sorted) {
    const others = candidates.filter((x) => x.key !== c.key);
    if (!others.length) continue;
    const projectedEquity = await equityAfterLiquidatingCandidate(userId, mainBal, conn, c);
    if (await canCarryCandidates(others, userId, mainBal, conn, projectedEquity)) {
      return c;
    }
  }
  return sorted[0] || null;
}

async function liquidateSingleCandidate(conn, userId, user, candidate, adminNote) {
  const paper = await isPaperMode();
  const { kind, pos } = candidate;

  if (kind === 'option') {
    const ltpNum = markPriceForCandidate(candidate);
    const result = await closeOptionPosition(conn, {
      positionId: pos.id,
      userId,
      lots: pos.lots,
      price: ltpNum,
      skipMarketCheck: true,

      skipPolicyCheck: true,
      adminNote,
    });
    return { pnl: Number(result.pnl) || 0, label: candidate.label };
  }

  if (kind === 'crypto') {
    const result = await closeCryptoPosition(conn, {
      positionId: pos.id,
      userId,
      lots: pos.lots,
      price: markPriceForCandidate(candidate),
      skipPolicyCheck: true,

      adminNote,
    });
    return { pnl: Number(result.pnl) || 0, label: candidate.label };
  }

  if (kind === 'intl') {
    const result = await closeInternationalPosition(conn, {
      positionId: pos.id,
      userId,
      lots: pos.lots,
      price: markPriceForCandidate(candidate),
      segment: segmentForMarket(pos.market),
      skipPolicyCheck: true,

    });
    return { pnl: Number(result.pnl) || 0, label: candidate.label };
  }

  if (kind === 'us_stock') {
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
      prc: markPriceForCandidate(candidate),
      skipPolicyCheck: true,
      createdAt: pos.createdAt,
    };
    const result = side === 'SELL'
      ? await closeUsStockShort(conn, common)
      : await closeUsStockLong(conn, common);
    return { pnl: Number(result.pnl) || 0, label: candidate.label };
  }

  const prc = markPriceForCandidate(candidate);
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
    prc,
    paper,

  };
  const result = side === 'SELL'
    ? await closeStockShort(conn, common)
    : await closeStockLong(conn, common);
  return { pnl: Number(result.pnl) || 0, label: candidate.label };
}

async function convertCandidatesToCarry(conn, userId, candidates) {
  const settings = await getEffectiveLeverageSettings(userId);
  let converted = 0;
  let marginIncrease = 0;

  for (const candidate of candidates) {
    const { kind, id, pos, inst, carryMargin, label } = candidate;
    const oldMargin = Number(pos.marginUsed) || 0;
    const newMargin = Math.max(
      Number(await resolveCarryMargin(kind, pos, inst, settings, carryMargin)) || 0,
      oldMargin
    );

    if (kind === 'stock') {
      await conn.execute(
        "UPDATE stock_positions SET product_type = 'carry', margin_used = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [newMargin, id]
      );
    } else if (kind === 'option') {
      await conn.execute(
        "UPDATE option_positions SET product_type = 'carry', margin_used = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [newMargin, id]
      );
    } else if (kind === 'crypto') {
      await conn.execute(
        "UPDATE crypto_positions SET product_type = 'carry', margin_used = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [newMargin, id]
      );
    } else if (kind === 'intl') {
      await conn.execute(
        "UPDATE international_positions SET product_type = 'carry', margin_used = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [newMargin, id]
      );
    } else if (kind === 'us_stock') {
      await conn.execute(
        "UPDATE us_stock_positions SET product_type = 'carry', margin_used = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [newMargin, id]
      );
    } else {
      continue;
    }

    const delta = Math.max(0, newMargin - oldMargin);
    marginIncrease += delta;
    converted += 1;

    const tag = kind === 'stock' ? 'CNC' : 'NRML';
    const refType =
      kind === 'stock' ? 'stock_position'
        : kind === 'option' ? 'option_position'
          : kind === 'crypto' ? 'crypto_position'
            : kind === 'intl' ? 'international_position'
              : 'us_stock_position';
    const title =
      kind === 'stock' ? 'Stock carry forward (CNC)'
        : kind === 'option' ? 'Option carry forward (NRML)'
          : kind === 'crypto' ? 'Crypto carry forward (NRML)'
            : kind === 'intl' ? 'International carry forward (NRML)'
              : 'US stock carry forward (NRML)';

    await conn.execute(
      `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
       VALUES (?, 'carry_forward', ?, ?, ?, ?, ?)`,
      [
        userId,
        title,
        `${label || 'Position'}: MIS → ${tag}. Blocked margin ₹${oldMargin.toFixed(2)} → ₹${newMargin.toFixed(2)}` +
          (delta > 0 ? ` (+₹${delta.toFixed(2)}).` : '.'),
        delta > 0 ? -delta : 0,
        refType,
        id,
      ]
    );
  }

  return { converted, marginIncrease };
}

async function convertIntradayToCarry(conn, userId) {
  const candidates = await buildIntradayCarryCandidates(userId, conn);
  return convertCandidatesToCarry(conn, userId, candidates);
}

async function liquidateIntradayPositions(conn, userId, adminNote, { carryKeys = null } = {}) {
  const [users] = await conn.execute(
    'SELECT id, main_wallet_balance, stocks_balance, loss_limit_percent FROM users WHERE id = ? FOR UPDATE',
    [userId]
  );
  const user = users[0];
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });

  let totalPnl = 0;
  let closed = 0;
  const closedLabels = [];

  const candidates = await buildIntradayCarryCandidates(userId, conn);
  for (const candidate of candidates) {
    if (carryKeys && carryKeys.has(candidate.key)) continue;
    const { pnl, label } = await liquidateSingleCandidate(conn, userId, user, candidate, adminNote);
    totalPnl += pnl;
    closed += 1;
    closedLabels.push(label);
  }

  return { totalPnl, closed, closedLabels };
}

/**
 * Intraday (MIS) → carry transition at cutoff. Unchanged first-time conversion logic.
 */
async function processIntradayCarryForward(conn, userId, user) {
  let mainBal = Number(user.main_wallet_balance) || 0;
  let candidates = await buildIntradayCarryCandidates(userId, conn);

  if (candidates.length === 0) {
    return {
      action: 'skipped',
      reason: 'no_intraday_positions',
      converted: 0,
      closed: 0,
      totalPnl: 0,
      marginIncrease: 0,
      carriedLabels: [],
      closedLabels: [],
    };
  }

  const adminLiquidationNote = '(Carry forward monitor: liquidated to release margin for remaining MIS positions)';
  let totalPnl = 0;
  let closed = 0;
  let converted = 0;
  let marginIncrease = 0;
  const closedLabels = [];
  const carriedLabels = [];

  while (candidates.length > 0) {
    if (await canCarryCandidates(candidates, userId, mainBal, conn)) {
      break;
    }

    const toLiquidate = await pickStrategicLiquidation(candidates, userId, mainBal, conn);
    if (!toLiquidate) break;

    const { pnl, label } = await liquidateSingleCandidate(
      conn,
      userId,
      user,
      toLiquidate,
      adminLiquidationNote
    );
    totalPnl += pnl;
    closed += 1;
    closedLabels.push(label);
    candidates = candidates.filter((c) => c.key !== toLiquidate.key);

    const [freshBal] = await conn.execute(
      'SELECT main_wallet_balance FROM users WHERE id = ?',
      [userId]
    );
    mainBal = Number(freshBal[0]?.main_wallet_balance) || mainBal;
  }

  if (candidates.length > 0 && await canCarryCandidates(candidates, userId, mainBal, conn)) {
    const carryResult = await convertCandidatesToCarry(conn, userId, candidates);
    converted = carryResult.converted;
    marginIncrease = carryResult.marginIncrease;
    carriedLabels.push(...candidates.map((c) => c.label));
    candidates = [];
  } else if (candidates.length > 0) {
    for (const c of sortCandidatesByMarginDesc(candidates)) {
      const { pnl, label } = await liquidateSingleCandidate(
        conn,
        userId,
        user,
        c,
        adminLiquidationNote
      );
      totalPnl += pnl;
      closed += 1;
      closedLabels.push(label);
      const [freshBal] = await conn.execute(
        'SELECT main_wallet_balance FROM users WHERE id = ?',
        [userId]
      );
      mainBal = Number(freshBal[0]?.main_wallet_balance) || mainBal;
    }
  }

  let action = 'skipped';
  if (converted > 0 && closed === 0) action = 'carried';
  else if (converted > 0 && closed > 0) action = 'partial';
  else if (converted === 0 && closed > 0) action = 'liquidated';

  return {
    action,
    converted,
    closed,
    totalPnl,
    marginIncrease,
    carriedLabels,
    closedLabels,
  };
}

/**
 * At carry-forward cutoff:
 * 1. Revalidate existing carry positions (equity vs recalculated holding margin).
 * 2. For intraday (MIS): convert to carry if eligible, else liquidate strategically.
 */
export async function processUserCarryForward(conn, userId) {
  const [balRows] = await conn.execute(
    'SELECT main_wallet_balance, stocks_balance, loss_limit_percent FROM users WHERE id = ? FOR UPDATE',
    [userId]
  );
  const user = balRows[0];
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });

  const carryRevalidation = await revalidateExistingCarryPositions(conn, userId, user);

  const [freshBalRows] = await conn.execute(
    'SELECT main_wallet_balance, stocks_balance, loss_limit_percent FROM users WHERE id = ?',
    [userId]
  );
  const freshUser = freshBalRows[0] || user;

  const intradayResult = await processIntradayCarryForward(conn, userId, freshUser);

  const mainBal = Number(freshUser.main_wallet_balance) || 0;
  const summary = await getUserCarryForwardSummary(userId, mainBal, conn);

  const action = resolveCombinedCarryForwardAction(carryRevalidation, intradayResult);
  const skipReason = action === 'skipped'
    ? (carryRevalidation.revalidated === 0
      && carryRevalidation.carryLiquidated === 0
      && intradayResult.reason === 'no_intraday_positions'
      ? 'no_open_positions'
      : intradayResult.reason || 'nothing_to_process')
    : undefined;

  return {
    action,
    reason: skipReason,
    converted: intradayResult.converted,
    closed: intradayResult.closed + carryRevalidation.carryLiquidated,
    totalPnl: intradayResult.totalPnl + carryRevalidation.totalPnl,
    marginIncrease: intradayResult.marginIncrease,
    carriedLabels: intradayResult.carriedLabels,
    closedLabels: [
      ...carryRevalidation.liquidatedLabels,
      ...intradayResult.closedLabels,
    ],
    carryRevalidation,
    intradayEventType: intradayResult.converted > 0 ? 'FIRST_CARRY_FORWARD' : null,
    ...summary,
  };
}

/** Users with open intraday OR carry positions — monitor processes both. */
export async function getUsersForCarryForwardMonitor(conn = null) {
  const sql = `SELECT DISTINCT user_id FROM (
    SELECT user_id FROM stock_positions WHERE status = 'open' AND quantity > 0 AND product_type IN ('intraday', 'carry')
    UNION
    SELECT user_id FROM option_positions WHERE status = 'open' AND lots > 0 AND product_type IN ('intraday', 'carry')
    UNION
    SELECT user_id FROM crypto_positions WHERE status = 'open' AND lots > 0 AND product_type IN ('intraday', 'carry')
    UNION
    SELECT user_id FROM international_positions WHERE status = 'open' AND lots > 0 AND product_type IN ('intraday', 'carry')
    UNION
    SELECT user_id FROM us_stock_positions WHERE status = 'open' AND quantity > 0 AND product_type IN ('intraday', 'carry')
  ) t`;
  if (conn) {
    const [rows] = await conn.execute(sql);
    return rows || [];
  }
  return query(sql);
}

/** @deprecated Use getUsersForCarryForwardMonitor — kept for compatibility. */
export async function getUsersWithIntradayPositions(conn = null) {
  return getUsersForCarryForwardMonitor(conn);
}

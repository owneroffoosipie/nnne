import {
  computeBuyMarginRequirement,
  assertMarginAvailableForTrade,
  resolveTradingSegment,
} from './leverage.js';
import { computeOptionShortMarginRequirement, resolveShortOptionType } from './optionShortMargin.js';
import { calculateOptionTransactionCharges, calculateStockTransactionCharges } from './tradingTaxes.js';
import { segmentForMarket } from './internationalPosition.js';

function segmentOfMarket(market) {
  const m = String(market || '').toLowerCase();
  if (m === 'crypto') return 'crypto';
  if (m === 'us_stocks') return 'us_stocks';
  if (m === 'stocks') return 'stocks';
  return segmentForMarket(m);
}

function normalizeMarket(market) {
  return String(market || 'crypto').toLowerCase().replace(/-/g, '_');
}

/** Pending order opens a new long (buy limit). */
export function isGttOpenLongBuy(order) {
  return String(order?.side || '').toUpperCase() === 'BUY' && !order?.position_id;
}

/** Pending order opens a new short (sell limit). */
export function isGttOpenShortSell(order) {
  return String(order?.side || '').toUpperCase() === 'SELL' && !order?.position_id;
}

/** Exit SL/TP linked to an open position (no margin lien). */
export function isGttExitOrder(order) {
  return order?.position_id != null && order?.position_id !== '';
}

/** Cover-short exit: side BUY + linked short position. */
export function isGttCoverShortExit(order) {
  return isGttExitOrder(order)
    && String(order?.side || '').toUpperCase() === 'BUY'
    && String(order?.position_side || order?.positionSide || '').toUpperCase() === 'SELL';
}

/** Long exit SL/TP: side SELL + linked long position. */
export function isGttLongExit(order) {
  return isGttExitOrder(order)
    && String(order?.side || '').toUpperCase() === 'SELL'
    && String(order?.position_side || order?.positionSide || '').toUpperCase() !== 'SELL';
}

export function gttRequiresMarginLien(order) {
  return isGttOpenLongBuy(order) || isGttOpenShortSell(order);
}

export async function computeOptionOpenBuyGttRequirement({
  userId,
  gtt,
  inst,
  triggerPrice,
  lots,
}) {
  const triggerNum = Number(triggerPrice);
  const lotsNum = Number(lots);
  const lotSize = Number(gtt.lot_size ?? gtt.lotSize) || 1;
  const turnover = lotsNum * lotSize * triggerNum;
  const segment = resolveTradingSegment({
    isMcx: !!(inst?.is_mcx ?? inst?.isMcx ?? gtt.is_mcx ?? gtt.isMcx),
    isFuture: !!(inst?.is_future ?? inst?.isFuture ?? gtt.is_future ?? gtt.isFuture),
    optionType: gtt.option_type ?? gtt.optionType,
  });
  const orderCharges = await calculateOptionTransactionCharges(turnover, 'buy', { userId, segment });
  const { marginPortion, totalRequired, leverage } = await computeBuyMarginRequirement({
    grossExposure: turnover,
    segment,
    userId,
    charges: orderCharges.total,
    instrument: inst,
  });
  return {
    marginPortion,
    totalRequired,
    leverage,
    orderCharges,
    segment,
  };
}

export async function computeOptionOpenSellGttRequirement({
  userId,
  gtt,
  inst,
  triggerPrice,
  lots,
}) {
  const triggerNum = Number(triggerPrice);
  const lotsNum = Number(lots);
  const lotSize = Number(gtt.lot_size ?? gtt.lotSize) || 1;
  const effectiveOptionType = resolveShortOptionType(gtt.option_type ?? gtt.optionType, inst || gtt);
  const segment = resolveTradingSegment({
    isMcx: !!(inst?.is_mcx ?? inst?.isMcx ?? gtt.is_mcx ?? gtt.isMcx),
    isFuture: !!(inst?.is_future ?? inst?.isFuture ?? gtt.is_future ?? gtt.isFuture),
    optionType: effectiveOptionType,
  });
  const turnover = lotsNum * lotSize * triggerNum;
  const orderCharges = await calculateOptionTransactionCharges(turnover, 'sell', { userId, segment });
  const marginCalc = await computeOptionShortMarginRequirement({
    inst: inst || gtt,
    optionType: effectiveOptionType,
    lots: lotsNum,
    price: triggerNum,
    lotSize,
    chargesTotal: orderCharges.total,
    productType: 'intraday',
    userId,
  });
  return {
    marginPortion: marginCalc.marginPortion,
    totalRequired: marginCalc.totalRequired,
    leverage: marginCalc.leverage,
    premiumCredit: marginCalc.premium ?? 0,
    orderCharges,
    segment,
  };
}

export async function computeMarketOpenGttRequirement({
  userId,
  gtt,
  inst,
  triggerPrice,
  lots,
  side,
}) {
  const m = normalizeMarket(gtt.market);
  const triggerNum = Number(triggerPrice);
  const lotsNum = Number(lots);
  const lotSize = Number(gtt.lot_size ?? gtt.lotSize) || Number(inst?.lotSize) || (m === 'crypto' ? 0.001 : 1);
  const turnover = lotsNum * lotSize * triggerNum;
  const segment = segmentOfMarket(gtt.market);
  const txSide = String(side).toUpperCase() === 'SELL' ? 'sell' : 'buy';
  const charges = m === 'stocks' || m === 'us_stocks'
    ? await calculateStockTransactionCharges(turnover, txSide, { userId, segment })
    : await calculateOptionTransactionCharges(turnover, txSide, { userId, segment });
  const { marginPortion, totalRequired, leverage } = await computeBuyMarginRequirement({
    grossExposure: turnover,
    segment,
    userId,
    charges: charges.total,
    instrument: inst,
  });
  return {
    marginPortion,
    totalRequired,
    leverage,
    charges,
    segment,
  };
}

/**
 * Assert user has enough free margin for modified open GTT (excluding current order lien).
 */
export async function assertGttModifyMargin(conn, userId, {
  marginPortion,
  charges,
  premiumCredit = 0,
  mainBalance,
  excludeOptionGttId = null,
  excludeMarketGttId = null,
}) {
  return assertMarginAvailableForTrade(conn, userId, {
    marginRequired: marginPortion,
    charges,
    premiumCredit,
    mainBalance,
    excludeOptionGttId,
    excludeMarketGttId,
  });
}

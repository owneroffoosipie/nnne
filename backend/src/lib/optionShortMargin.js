import { query } from '../db/index.js';
import {
  getLeverageSettings,
  getLeverageMultiplier,
  resolveTradingSegment,
  computeLeveragedMargin,
} from './leverage.js';

/** True for index/MCX futures — LTP exposure + leverage on short. */
export function isLeveragedShortInstrument(optionType, inst) {
  const t = String(optionType || '').toUpperCase();
  if (t === 'FUT' || t === 'IDX') return true;
  return !!(inst?.is_future ?? inst?.isFuture);
}

/** True for CE/PE option writing — fixed admin margin, no leverage. */
export function isFixedMarginOptionShort(optionType, inst) {
  if (isLeveragedShortInstrument(optionType, inst)) return false;
  const t = String(optionType || 'CE').toUpperCase();
  return t === 'CE' || t === 'PE';
}

export function resolveShortOptionType(optionType, inst) {
  const raw = String(optionType || '').toUpperCase();
  if (raw === 'IDX') return 'IDX';
  if (isLeveragedShortInstrument(optionType, inst)) return 'FUT';
  const t = String(optionType || 'CE').toUpperCase();
  return t === 'PE' ? 'PE' : 'CE';
}

let _fixedMarginCache = null;
let _fixedMarginCacheAt = 0;
const FIXED_MARGIN_CACHE_MS = 15_000;

/**
 * Global fixed ₹ / lot for CE/PE option selling (intraday MIS vs carry NRML).
 */
export async function getOptionSellFixedMargins(executor = query) {
  const now = Date.now();
  if (_fixedMarginCache && now - _fixedMarginCacheAt < FIXED_MARGIN_CACHE_MS) {
    return _fixedMarginCache;
  }
  try {
    const rows = await executor(
      `SELECT \`key\`, \`value\` FROM app_settings
       WHERE \`key\` IN ('option_sell_intraday_margin', 'option_sell_carry_margin')`
    );
    const map = Object.fromEntries((rows || []).map((r) => [r.key, r.value]));
    let intraday = Math.max(0, Number(map.option_sell_intraday_margin) || 0);
    let carry = Math.max(0, Number(map.option_sell_carry_margin) || 0);
    // Carry must be at least intraday so top-up is never negative
    if (carry > 0 && intraday > 0 && carry < intraday) carry = intraday;
    _fixedMarginCache = { intraday, carry };
    _fixedMarginCacheAt = now;
    return _fixedMarginCache;
  } catch {
    return { intraday: 0, carry: 0 };
  }
}

export function clearOptionSellFixedMarginCache() {
  _fixedMarginCache = null;
  _fixedMarginCacheAt = 0;
}

/**
 * Fixed sell margin per lot for CE/PE.
 * Uses app_settings by product type; falls back to instrument sell_margin_atm if unset.
 */
export async function computeOptionSellMarginPerLot(inst, productType = 'intraday') {
  const margins = await getOptionSellFixedMargins();
  const isCarry = String(productType || 'intraday').toLowerCase() === 'carry';
  let perLot = isCarry ? margins.carry : margins.intraday;
  if (!(perLot > 0)) {
    perLot = Number(inst?.sell_margin_atm ?? inst?.sellMarginAtm) || 0;
  }
  return perLot;
}

/**
 * Gross margin before leverage.
 * - CE/PE short: fixed ₹ per lot × lots (no leverage)
 * - Futures / index short: LTP × lot_size × lots
 */
export async function computeShortGrossMargin({
  inst,
  optionType,
  lots,
  price,
  lotSize,
  productType = 'intraday',
}) {
  const lotsNum = Number(lots) || 0;
  const priceNum = Number(price) || 0;
  const lotSizeNum = Number(lotSize) || 1;

  if (isLeveragedShortInstrument(optionType, inst)) {
    return lotsNum * lotSizeNum * priceNum;
  }

  const perLot = await computeOptionSellMarginPerLot(inst, productType);
  return perLot * lotsNum;
}

/**
 * Short sell margin. CE/PE options: fixed margin (no leverage). Futures/index/MCX FUT: LTP + leverage.
 */
export async function computeOptionShortMarginRequirement({
  inst,
  optionType,
  lots,
  price,
  lotSize,
  chargesTotal = 0,
  productType = 'intraday',
  userId = null,
}) {
  const lotsNum = Number(lots) || 0;
  const priceNum = Number(price) || 0;
  const lotSizeNum = Number(lotSize) || 1;
  const resolvedType = resolveShortOptionType(optionType, inst);
  const leveragedShort = isLeveragedShortInstrument(resolvedType, inst);

  const grossMargin = await computeShortGrossMargin({
    inst,
    optionType: resolvedType,
    lots: lotsNum,
    price: priceNum,
    lotSize: lotSizeNum,
    productType,
  });

  let leverage = 1;
  let marginPortion = grossMargin;

  if (leveragedShort) {
    const segment = resolveTradingSegment({
      isMcx: !!(inst.is_mcx ?? inst.isMcx),
      isFuture: !!(inst.is_future ?? inst.isFuture) || resolvedType === 'FUT',
      optionType: resolvedType,
    });
    const { getEffectiveLeverageSettings } = await import('./userLeverage.js');
    const settings = userId
      ? await getEffectiveLeverageSettings(userId)
      : await getLeverageSettings();
    leverage = getLeverageMultiplier(settings, segment, productType, inst, resolvedType);
    marginPortion = computeLeveragedMargin(grossMargin, leverage);
  }

  const turnover = priceNum * lotsNum * lotSizeNum;
  const charges = Math.max(0, Number(chargesTotal) || 0);
  const isOptionPremiumShort = isFixedMarginOptionShort(resolvedType, inst);
  const premium = isOptionPremiumShort ? turnover : 0;
  const cashNeeded = Math.max(0, charges - premium);
  const totalRequired = marginPortion + cashNeeded;

  const perLotFixed = leveragedShort
    ? null
    : await computeOptionSellMarginPerLot(inst, productType);

  return {
    leverage,
    grossMargin,
    marginPortion,
    premium,
    turnover,
    totalRequired,
    perLotFixed,
    marginMode: leveragedShort ? 'ltp_exposure' : 'fixed_per_lot',
    resolvedOptionType: resolvedType,
    productType: String(productType || 'intraday').toLowerCase() === 'carry' ? 'carry' : 'intraday',
  };
}

/** Release fixed margin per lot on close (legacy positions without margin_used). */
export async function computeLegacyShortMarginRelease(inst, lots, productType = 'intraday') {
  const perLot = await computeOptionSellMarginPerLot(inst, productType);
  if (perLot > 0) {
    return Number(lots) * perLot;
  }
  return 0;
}

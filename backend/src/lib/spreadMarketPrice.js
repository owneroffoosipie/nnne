import { getLtp, getBid, getAsk } from '../tickEngine.js';
import { getCryptoLtp, parseCryptoToken } from '../cryptoTickEngine.js';
import { getInternationalLtp } from '../lseTickEngine.js';
import { marketPriceWithSpread, parseSpreadDeviation, closeOrderSide } from './spreadQuote.js';
import {
  resolveOptionSpreadDeviation,
  resolveOptionSpreadFromRow,
} from './optionSpread.js';
import { priceUnavailableError } from './tradingPriceMode.js';

/** CE/PE strikes use LTP + percentage spread (not feed depth). */
export function isStrikeOptionType(optionType, strikeId) {
  const t = String(optionType || '').toUpperCase();
  return (t === 'CE' || t === 'PE') && strikeId != null && strikeId !== '';
}

/** @deprecated Feed depth no longer used for Kite — LTP mode only. */
export function usesFeedDepthPricing() {
  return false;
}

/** Raw last traded price — no feed bid/ask. */
export function getRawLtp(instrumentToken) {
  const tok = String(instrumentToken ?? '').trim();
  if (!tok) return null;
  const lower = tok.toLowerCase();
  if (lower.startsWith('crypto:')) {
    const sym = parseCryptoToken(lower);
    return sym ? getCryptoLtp(sym) : null;
  }
  if (/^(forex|comex|indices|stocks):/i.test(lower)) {
    return getInternationalLtp(lower);
  }
  const n = Number(tok);
  if (Number.isFinite(n) && n > 0) return getLtp(n);
  return getLtp(tok);
}

/** Buy at ask (LTP + spread), sell at bid (LTP − spread). */
export function getSpreadAwarePrice(instrumentToken, spreadDeviation, side) {
  const ltp = getRawLtp(instrumentToken);
  return marketPriceWithSpread(ltp, parseSpreadDeviation(spreadDeviation), side);
}

/** CE/PE vs index/futures/stocks → fixed spread deviation. */
export function getTradePrice(instrumentToken, spreadDeviation, side, ctx = {}) {
  const { optionType, strikeId, optionInstrument, isMcx } = ctx;
  if (isStrikeOptionType(optionType, strikeId)) {
    const ltp = getRawLtp(instrumentToken);
    const spreadCfg = resolveOptionSpreadFromRow({
      ...(optionInstrument || {}),
      isMcx: optionInstrument?.isMcx ?? optionInstrument?.is_mcx ?? isMcx,
      is_mcx: optionInstrument?.is_mcx ?? optionInstrument?.isMcx ?? isMcx,
    });
    const dev = resolveOptionSpreadDeviation(ltp, spreadCfg);
    return marketPriceWithSpread(ltp, dev, side);
  }
  return getSpreadAwarePrice(instrumentToken, spreadDeviation, side);
}

/** Build option instrument row for spread-aware CE/PE marks. */
export function buildOptionMarkInstrument(row = {}) {
  const isMcx = !!(row.is_mcx ?? row.isMcx);
  const pct = row.optionSpreadPercent ?? row.option_spread_percent;
  const cap = row.optionSpreadCapRs ?? row.option_spread_cap_rs;
  return {
    is_mcx: isMcx,
    isMcx,
    optionSpreadPercent: pct,
    optionSpreadCapRs: cap,
    option_spread_percent: pct,
    option_spread_cap_rs: cap,
  };
}

/** Mark price for an option position row (bid/ask via spread, not raw LTP). */
export function getOptionPositionMarkPrice(row) {
  if (!row?.instrumentToken) return null;
  return getPositionMarkPrice(
    row.instrumentToken,
    Number(row.spreadDeviation ?? row.spread_deviation) || 0,
    row.side || 'BUY',
    {
      optionType: row.optionType ?? row.option_type,
      strikeId: row.strikeId ?? row.strike_id,
      isMcx: !!(row.isMcx ?? row.is_mcx),
      optionInstrument: buildOptionMarkInstrument(row),
    }
  );
}

/** Server-side market order price: buy → ask, sell → bid. */
export function resolveMarketOrderPrice({
  instrumentToken,
  spreadDeviation,
  side,
  optionType,
  strikeId,
  isMcx,
  optionInstrument,
}) {
  const s = String(side || '').toUpperCase();
  const price = getTradePrice(instrumentToken, spreadDeviation, s, {
    optionType,
    strikeId,
    optionInstrument,
  });
  const n = price != null ? Number(price) : null;
  if (n == null || !Number.isFinite(n) || n <= 0) {
    return {
      ok: false,
      error: priceUnavailableError(s),
    };
  }
  return { ok: true, price: n };
}

/** Server-side exit price from position side: long close → bid, short close → ask. */
export function resolveCloseOrderPrice({
  instrumentToken,
  spreadDeviation,
  positionSide,
  optionType,
  strikeId,
  isMcx,
  optionInstrument,
}) {
  return resolveMarketOrderPrice({
    instrumentToken,
    spreadDeviation,
    side: closeOrderSide(positionSide),
    optionType,
    strikeId,
    isMcx,
    optionInstrument,
  });
}

/**
 * Open-position mark for PnL display (same rule as close / portfolio UI).
 * Long → bid (LTP−spread); short → ask (LTP+spread).
 */
export function getPositionMarkPrice(
  instrumentToken,
  spreadDeviation,
  positionSide = 'BUY',
  { optionType, strikeId, isMcx, optionInstrument } = {}
) {
  const price = getTradePrice(instrumentToken, spreadDeviation, closeOrderSide(positionSide), {
    optionType,
    strikeId,
    isMcx,
    optionInstrument: optionInstrument ?? (isMcx != null ? { isMcx, is_mcx: isMcx } : undefined),
  });
  const n = price != null ? Number(price) : null;
  return Number.isFinite(n) && n > 0 ? n : null;
}

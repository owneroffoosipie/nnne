import { query } from '../db/index.js';
import { checkMarketAccess, normalizeMarketKey } from './marketStatus.js';

const MARKET_TABLES = {
  forex: 'forex_instruments',
  comex: 'comex_instruments',
  indices: 'indices_instruments',
  us_stocks: 'us_stocks_instruments',
};

function formatTimeValue(value) {
  if (value == null || value === '') return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  return `${String(match[1]).padStart(2, '0')}:${match[2]}`;
}

/** Build override object from a DB row or API payload. */
export function instrumentHoursFromRow(row) {
  if (!row) return null;
  const useCustom = row.useCustomHours === 1 || row.useCustomHours === true
    || row.use_custom_hours === 1;
  if (!useCustom) return null;
  const marketStart = formatTimeValue(row.marketStart ?? row.market_start);
  const marketEnd = formatTimeValue(row.marketEnd ?? row.market_end);
  if (!marketStart || !marketEnd) return null;
  const cutoff = formatTimeValue(row.newTradeCutoff ?? row.new_trade_cutoff);
  return {
    useCustomHours: true,
    marketStart,
    marketEnd,
    newTradeCutoff: cutoff,
  };
}

export async function loadInstrumentHoursForMarket(market, instrumentId) {
  const id = Number(instrumentId);
  if (!Number.isFinite(id) || id <= 0) return null;
  const table = MARKET_TABLES[normalizeMarketKey(market)];
  if (!table) return null;
  const rows = await query(
    `SELECT use_custom_hours AS useCustomHours, market_start AS marketStart,
            market_end AS marketEnd, new_trade_cutoff AS newTradeCutoff
     FROM ${table} WHERE id = ? LIMIT 1`,
    [id]
  );
  return instrumentHoursFromRow(rows?.[0]);
}

export async function checkMarketAccessForInstrument(market, instrumentRow, action = 'open') {
  const hours = instrumentHoursFromRow(instrumentRow);
  return checkMarketAccess(normalizeMarketKey(market), action, hours);
}

export function parseInstrumentHoursBody(body = {}) {
  const useCustomHours = body.use_custom_hours ?? body.useCustomHours;
  const enabled = useCustomHours === true || useCustomHours === 1 || useCustomHours === '1';
  if (useCustomHours === false || useCustomHours === 0 || useCustomHours === '0') {
    return { useCustomHours: false, marketStart: null, marketEnd: null, newTradeCutoff: null };
  }
  if (!enabled) return null;
  const marketStart = formatTimeValue(body.market_start ?? body.marketStart);
  const marketEnd = formatTimeValue(body.market_end ?? body.marketEnd);
  if (!marketStart || !marketEnd) {
    const err = new Error('Custom hours require market start and end (HH:MM IST).');
    err.status = 400;
    throw err;
  }
  const cutoffRaw = body.new_trade_cutoff ?? body.newTradeCutoff;
  const newTradeCutoff = cutoffRaw === '' || cutoffRaw == null ? null : formatTimeValue(cutoffRaw);
  return { useCustomHours: true, marketStart, marketEnd, newTradeCutoff };
}

/** Sell may close a long and/or open a short — respects per-instrument hours. */
export async function assertSellAllowedForInstrument(market, instrumentRow, { longQty = 0, sellQty = 0 } = {}) {
  const open = await checkMarketAccessForInstrument(market, instrumentRow, 'open');
  if (open.canOpen) return { ok: true, ...open };
  const close = await checkMarketAccessForInstrument(market, instrumentRow, 'close');
  if (!close.canClose) {
    return { ok: false, message: close.message || 'Market is closed.', ...close };
  }
  const long = Math.max(0, Number(longQty) || 0);
  const sell = Math.max(0, Number(sellQty) || 0);
  if (sell > long) {
    return {
      ok: false,
      message: open.message || 'New trades stopped — you can only close or reduce existing positions.',
      ...open,
    };
  }
  return { ok: true, ...close };
}

export async function assertMarketGttExecutionAllowed(market, instrumentRow, isExit) {
  const m = normalizeMarketKey(market);
  const action = isExit ? 'close' : 'open';
  if (m === 'crypto') {
    const r = await checkMarketAccess('crypto', action);
    return isExit ? r.canClose : r.canOpen;
  }
  if (m === 'equity' || m === 'mcx') {
    const r = await checkMarketAccess(m, action);
    return isExit ? r.canClose : r.canOpen;
  }
  const r = await checkMarketAccessForInstrument(m, instrumentRow, action);
  return isExit ? r.canClose : r.canOpen;
}

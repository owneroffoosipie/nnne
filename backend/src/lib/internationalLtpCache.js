import { query } from '../db/index.js';

const pending = new Map();
let flushTimer = null;
let tableReady = null;

async function ensureTable() {
  if (tableReady === true) return true;
  if (tableReady === false) return false;
  tableReady = query('SELECT 1 FROM international_ltp_cache LIMIT 1')
    .then(() => true)
    .catch(() => false);
  return tableReady;
}

export async function loadInternationalLtpCache() {
  if (!(await ensureTable())) return [];
  const rows = await query(
    `SELECT instrument_token, market, symbol, last_price, bid, ask, updated_at
     FROM international_ltp_cache
     ORDER BY updated_at DESC`
  ).catch(() => []);
  return (rows || []).map((row) => ({
    instrument_token: String(row.instrument_token),
    market: String(row.market),
    symbol: String(row.symbol),
    last_price: Number(row.last_price),
    bid: row.bid != null ? Number(row.bid) : null,
    ask: row.ask != null ? Number(row.ask) : null,
    updated_at: row.updated_at,
  })).filter((row) => row.instrument_token && Number.isFinite(row.last_price));
}

export function queueInternationalLtpSave(entry) {
  const token = String(entry?.instrument_token || '').trim();
  const price = Number(entry?.last_price);
  if (!token || !Number.isFinite(price)) return;

  pending.set(token, {
    instrument_token: token,
    market: String(entry.market || '').trim(),
    symbol: String(entry.symbol || '').trim(),
    last_price: price,
    bid: entry.bid != null && Number.isFinite(Number(entry.bid)) ? Number(entry.bid) : null,
    ask: entry.ask != null && Number.isFinite(Number(entry.ask)) ? Number(entry.ask) : null,
  });

  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushInternationalLtpCache().catch(() => {});
    }, 2000);
  }
}

export async function flushInternationalLtpCache() {
  if (!(await ensureTable()) || pending.size === 0) return;

  const batch = [...pending.values()];
  pending.clear();

  const placeholders = batch.map(() => '(?, ?, ?, ?, ?, ?)').join(', ');
  const params = batch.flatMap((row) => [
    row.instrument_token,
    row.market,
    row.symbol,
    row.last_price,
    row.bid,
    row.ask,
  ]);

  await query(
    `INSERT INTO international_ltp_cache
      (instrument_token, market, symbol, last_price, bid, ask)
     VALUES ${placeholders}
     ON DUPLICATE KEY UPDATE
       market = VALUES(market),
       symbol = VALUES(symbol),
       last_price = VALUES(last_price),
       bid = VALUES(bid),
       ask = VALUES(ask),
       updated_at = CURRENT_TIMESTAMP`,
    params
  ).catch(() => {});
}

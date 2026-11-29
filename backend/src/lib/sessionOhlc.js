/**
 * Persist per-token daily baselines so non-Kite markets (crypto / forex / etc.)
 * can show accurate day change: LTP − previous close (or 24h open).
 */
import { query } from '../db/index.js';

function todayIst() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function num(v) {
  const n = v != null ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

const mem = new Map(); // token -> { tradeDate, open, high, low, close, last }
const lastWriteAt = new Map();
const WRITE_EVERY_MS = 4000;

function memKey(token) {
  return String(token || '').trim();
}

/**
 * Update in-memory + DB baseline for a token.
 * @param {string} token  e.g. crypto:BTCUSDT | forex:EURUSD | 256265
 * @param {number} price  latest LTP
 * @param {{ open?: number, high?: number, low?: number, close?: number, source?: string }} hint
 * @returns {{ open, high, low, close, last, change, changePct } | null}
 */
export async function touchSessionOhlc(token, price, hint = {}) {
  const key = memKey(token);
  const last = num(price);
  if (!key || last == null) return null;

  const tradeDate = todayIst();
  let row = mem.get(key);
  if (!row || row.tradeDate !== tradeDate) {
    // Load today's row, else yesterday's last as prev close
    const todayRows = await query(
      `SELECT open_price AS open, high_price AS high, low_price AS low,
              close_price AS close, last_price AS last
       FROM instrument_daily_ohlc
       WHERE instrument_token = ? AND trade_date = ? LIMIT 1`,
      [key, tradeDate]
    ).catch(() => []);
    if (todayRows?.[0]) {
      row = {
        tradeDate,
        open: num(todayRows[0].open) ?? last,
        high: num(todayRows[0].high) ?? last,
        low: num(todayRows[0].low) ?? last,
        close: num(todayRows[0].close) ?? num(hint.close) ?? last,
        last: num(todayRows[0].last) ?? last,
      };
    } else {
      const prevRows = await query(
        `SELECT last_price AS last, close_price AS close
         FROM instrument_daily_ohlc
         WHERE instrument_token = ? AND trade_date < ?
         ORDER BY trade_date DESC LIMIT 1`,
        [key, tradeDate]
      ).catch(() => []);
      const prevClose =
        num(hint.close) ??
        num(prevRows?.[0]?.last) ??
        num(prevRows?.[0]?.close) ??
        last;
      row = {
        tradeDate,
        open: num(hint.open) ?? last,
        high: Math.max(num(hint.high) ?? last, last),
        low: Math.min(num(hint.low) ?? last, last),
        close: prevClose,
        last,
      };
    }
  }

  const open = num(hint.open) ?? row.open ?? last;
  const close = num(hint.close) ?? row.close ?? open;
  const high = Math.max(row.high ?? last, last, num(hint.high) ?? last);
  const low = Math.min(row.low ?? last, last, num(hint.low) ?? last);
  row = { tradeDate, open, high, low, close, last };
  mem.set(key, row);

  const change = last - close;
  const changePct = close !== 0 ? (change / close) * 100 : null;

  const now = Date.now();
  if (!lastWriteAt.has(key) || now - lastWriteAt.get(key) >= WRITE_EVERY_MS) {
    lastWriteAt.set(key, now);
    query(
      `INSERT INTO instrument_daily_ohlc
         (instrument_token, trade_date, open_price, high_price, low_price, close_price,
          last_price, change_abs, change_pct, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         open_price = COALESCE(VALUES(open_price), open_price),
         high_price = GREATEST(COALESCE(high_price, VALUES(high_price)), VALUES(high_price)),
         low_price = LEAST(COALESCE(low_price, VALUES(low_price)), VALUES(low_price)),
         close_price = COALESCE(close_price, VALUES(close_price)),
         last_price = VALUES(last_price),
         change_abs = VALUES(change_abs),
         change_pct = VALUES(change_pct),
         source = VALUES(source),
         synced_at = CURRENT_TIMESTAMP`,
      [
        key,
        tradeDate,
        open,
        high,
        low,
        close,
        last,
        change,
        changePct != null ? Math.round(changePct * 1e6) / 1e6 : null,
        hint.source || 'session',
      ]
    ).catch(() => {});
  }

  return { open, high, low, close, last, change, changePct };
}

/** Sync snapshot for crypto 24h window (close baseline = 24h open). */
export function cryptoOhlcFromMiniTicker({ last, open, high, low }) {
  const l = num(last);
  const o = num(open);
  if (l == null) return null;
  const baseline = o ?? l;
  const change = l - baseline;
  const changePct = baseline !== 0 ? (change / baseline) * 100 : null;
  return {
    open: o ?? l,
    high: num(high) ?? l,
    low: num(low) ?? l,
    close: baseline,
    last: l,
    change,
    changePct,
  };
}

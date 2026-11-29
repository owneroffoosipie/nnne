/**
 * Binance Tick Worker — miniTicker stream (LTP, ~1 update/sec per symbol).
 * Runs in a separate process; parent is cryptoTickEngine.js.
 *
 * Uses @miniTicker instead of @bookTicker — crypto pricing on Aura Trade
 * is LTP ± admin spread, so real-time order book is not needed.
 */
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import WebSocket from 'ws';
import { query } from './db/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/** Coalesce ticks before IPC (miniTicker is already 1s; extra guard). 0 = disable. */
const TICK_THROTTLE_MS = (() => {
  const n = Number(process.env.BINANCE_TICK_THROTTLE_MS);
  return Number.isFinite(n) && n >= 0 ? n : 0;
})();

/** @type {Map<string, object>} */
const pendingTicks = new Map();
let flushTimer = null;

function flushPendingTicks() {
  flushTimer = null;
  if (pendingTicks.size === 0) return;
  for (const payload of pendingTicks.values()) {
    process.send?.(payload);
  }
  pendingTicks.clear();
}

function scheduleTickFlush() {
  if (TICK_THROTTLE_MS <= 0) return;
  if (flushTimer) return;
  flushTimer = setTimeout(flushPendingTicks, TICK_THROTTLE_MS);
}

function queueTick(payload) {
  if (TICK_THROTTLE_MS <= 0) {
    process.send?.(payload);
    return;
  }
  pendingTicks.set(payload.symbol, payload);
  scheduleTickFlush();
}

async function loadSymbols() {
  const enabled = await query(
    "SELECT `value` FROM app_settings WHERE `key` = 'binance_enabled' LIMIT 1"
  ).catch(() => []);
  if (enabled[0]?.value !== '1' && enabled[0]?.value !== 1) return [];

  const rows = await query(
    'SELECT symbol FROM crypto_instruments WHERE is_active = 1 ORDER BY sort_order ASC'
  );
  return (rows || []).map((r) => String(r.symbol).toUpperCase()).filter(Boolean);
}

async function getWsBase() {
  const rows = await query(
    "SELECT `value` FROM app_settings WHERE `key` = 'binance_ws_base_url' LIMIT 1"
  ).catch(() => []);
  const base = (rows[0]?.value || 'wss://stream.binance.com:9443').trim().replace(/\/$/, '');
  return base || 'wss://stream.binance.com:9443';
}

function parseMiniTicker(msg) {
  const symbol = String(msg.s || '').toUpperCase();
  const last = Number(msg.c);
  if (!symbol || !Number.isFinite(last) || last <= 0) return null;
  const open = Number(msg.o);
  const high = Number(msg.h);
  const low = Number(msg.l);
  const openOk = Number.isFinite(open) && open > 0 ? open : null;
  const change = openOk != null ? last - openOk : null;
  const changePct = openOk != null ? (change / openOk) * 100 : null;
  return {
    symbol,
    last_price: last,
    open: openOk,
    high: Number.isFinite(high) && high > 0 ? high : null,
    low: Number.isFinite(low) && low > 0 ? low : null,
    volume: Number(msg.v) || null,
    change,
    change_pct: changePct,
    // Frontend day-move uses ohlc.close as previous-close baseline.
    // For Binance 24h miniTicker, baseline = rolling 24h open.
    ohlc: {
      open: openOk,
      high: Number.isFinite(high) && high > 0 ? high : null,
      low: Number.isFinite(low) && low > 0 ? low : null,
      close: openOk,
    },
  };
}

let ws = null;
let reconnectTimer = null;
let symbols = [];

function connect() {
  if (!symbols.length) {
    process.send?.({ type: 'status', message: 'No active crypto symbols' });
    return;
  }

  const streams = symbols.map((s) => `${s.toLowerCase()}@miniTicker`).join('/');
  const base = process.env._BINANCE_WS_BASE || 'wss://stream.binance.com:9443';
  const url = `${base}/stream?streams=${streams}`;

  if (ws) {
    try { ws.terminate(); } catch {}
    ws = null;
  }

  ws = new WebSocket(url);

  ws.on('open', () => {
    process.send?.({
      type: 'connected',
      count: symbols.length,
      stream: 'miniTicker',
      tickThrottleMs: TICK_THROTTLE_MS,
    });
  });

  ws.on('message', (raw) => {
    try {
      const envelope = JSON.parse(raw.toString());
      const data = envelope?.data ?? envelope;
      const tick = parseMiniTicker(data);
      if (!tick) return;
      queueTick({
        type: 'tick',
        symbol: tick.symbol,
        instrument_token: `crypto:${tick.symbol}`,
        last_price: tick.last_price,
        bid: null,
        ask: null,
        bid_qty: null,
        ask_qty: null,
        change: tick.change,
        change_pct: tick.change_pct,
        ohlc: tick.ohlc,
      });
    } catch {}
  });

  ws.on('close', () => {
    process.send?.({ type: 'disconnected' });
    scheduleReconnect();
  });

  ws.on('error', (err) => {
    process.send?.({ type: 'error', message: err?.message || 'WebSocket error' });
  });
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, 5000);
}

async function main() {
  try {
    process.env._BINANCE_WS_BASE = await getWsBase();
    symbols = await loadSymbols();
    if (!symbols.length) {
      process.send?.({ type: 'error', message: 'Binance disabled or no crypto instruments' });
      setInterval(async () => {
        symbols = await loadSymbols();
        if (symbols.length) connect();
      }, 30000);
      return;
    }
    connect();

    setInterval(async () => {
      const next = await loadSymbols();
      const changed = next.length !== symbols.length || next.some((s, i) => s !== symbols[i]);
      if (changed) {
        symbols = next;
        connect();
      }
    }, 60000);
  } catch (err) {
    process.send?.({ type: 'error', message: err?.message || 'Worker failed' });
    process.exit(1);
  }
}

process.on('SIGTERM', () => {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  flushPendingTicks();
  if (ws) try { ws.close(); } catch {}
  process.exit(0);
});

main();

/**
 * Tick Engine Worker — runs in a SEPARATE process from the main backend.
 * When Kite token expires or the Kite library crashes, only this process dies.
 * The main backend (API, auth, wallet, FD, etc.) keeps running.
 *
 * Communicates with parent via process.send() / IPC.
 */

import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { KiteTicker } from 'kiteconnect';
import { query } from './db/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import { parseBidAsk } from './lib/quote.js';

/** Coalesce Kite ticks before IPC to cut worker→main traffic (~20/sec max burst). 0 = disable. */
const TICK_THROTTLE_MS = (() => {
  const n = Number(process.env.KITE_TICK_THROTTLE_MS);
  return Number.isFinite(n) && n >= 0 ? n : 50;
})();

/** @type {Map<number, object>} */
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
  pendingTicks.set(payload.instrument_token, payload);
  scheduleTickFlush();
}

async function loadSubscribedTokens() {
  const tokens = new Set();
  const instRows = await query(
    `SELECT instrument_token FROM option_instruments WHERE is_active = 1 AND instrument_token IS NOT NULL AND instrument_token != ''`
  );
  for (const r of instRows) {
    const t = parseInt(r.instrument_token, 10);
    if (!isNaN(t)) tokens.add(t);
  }
  const stockRows = await query(
    `SELECT instrument_token FROM instruments WHERE is_active = 1 AND instrument_token IS NOT NULL AND instrument_token != ''`
  ).catch(() => []);
  for (const r of stockRows) {
    const t = parseInt(r.instrument_token, 10);
    if (!isNaN(t)) tokens.add(t);
  }
  const strikeRows = await query(
    `SELECT s.ce_token AS ceToken, s.pe_token AS peToken
     FROM option_instrument_strikes s
     JOIN option_instrument_expires e ON e.id = s.option_instrument_expire_id
     JOIN option_instruments o ON o.id = e.option_instrument_id
     WHERE o.is_active = 1`
  );
  for (const r of strikeRows) {
    for (const field of ['ceToken', 'peToken']) {
      const val = r[field];
      if (val) {
        const t = parseInt(String(val).trim(), 10);
        if (!isNaN(t)) tokens.add(t);
      }
    }
  }

  const futureRows = await query(
    `SELECT e.future_token AS futureToken
     FROM option_instrument_expires e
     JOIN option_instruments o ON o.id = e.option_instrument_id
     WHERE o.is_active = 1 AND e.future_token IS NOT NULL AND e.future_token != ''`
  ).catch(() => []);
  for (const r of futureRows) {
    const t = parseInt(String(r.futureToken).trim(), 10);
    if (!isNaN(t)) tokens.add(t);
  }

  return Array.from(tokens);
}

async function main() {
  try {
    const rows = await query(
      `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN ('kite_api_key', 'kite_access_token')`
    );
    const settings = {};
    rows.forEach(({ key, value }) => { settings[key] = value ?? ''; });
    const apiKey = (settings.kite_api_key || '').trim();
    const accessToken = (settings.kite_access_token || '').trim();
    if (!apiKey || !accessToken) {
      process.send?.({ type: 'error', message: 'Kite API credentials not configured in Admin → Settings → Kite API' });
      process.exit(1);
    }
    if (apiKey === accessToken) {
      process.send?.({
        type: 'error',
        message: 'Kite API Key and Access Token are identical. Fix them in Admin → Settings → Kite API.',
      });
      process.exit(1);
    }

    const tokens = await loadSubscribedTokens();
    if (tokens.length === 0) {
      process.send?.({ type: 'error', message: 'No instrument tokens to subscribe' });
      process.exit(1);
    }

    const ticker = new KiteTicker({
      api_key: apiKey,
      access_token: accessToken,
      reconnect: true,
      max_retry: 10,
      max_delay: 30,
    });

    ticker.on('ticks', (ticks) => {
      for (const t of ticks) {
        const { bid, ask, bidQty, askQty } = parseBidAsk(t);
        queueTick({
          type: 'tick',
          instrument_token: t.instrument_token,
          last_price: t.last_price,
          last_trade_time: t.last_trade_time,
          ohlc: t.ohlc,
          change: t.change,
          bid,
          ask,
          bid_qty: bidQty,
          ask_qty: askQty,
          depth: t.depth || null,
        });
      }
    });

    ticker.on('connect', () => {
      ticker.subscribe(tokens);
      // Quote mode includes OHLC + day change (needed for sparkline / up-down %).
      ticker.setMode(ticker.modeQuote, tokens);
      process.send?.({
        type: 'connected',
        tokenCount: tokens.length,
        tokens,
        tickThrottleMs: TICK_THROTTLE_MS,
      });
    });

    ticker.on('disconnect', (err) => {
      process.send?.({ type: 'disconnect', message: err?.message || 'unknown' });
    });

    ticker.on('error', (err) => {
      const raw = err?.message || 'Kite error';
      const message = /403/.test(raw)
        ? 'Kite rejected connection (403). Check API Key + today\'s Access Token in Admin → Settings → Kite API.'
        : raw;
      process.send?.({ type: 'error', message });
    });

    ticker.on('noreconnect', () => {
      process.send?.({
        type: 'stopped',
        message: 'Token expired or max retries. Refresh token and restart.',
      });
      ticker.autoReconnect?.(false);
      ticker.disconnect?.();
      process.exit(0);
    });

    process.on('message', (msg) => {
      if (msg?.type === 'shutdown') {
        if (flushTimer) {
          clearTimeout(flushTimer);
          flushTimer = null;
        }
        flushPendingTicks();
        ticker.autoReconnect?.(false);
        ticker.disconnect?.();
        process.exit(0);
      }
      if (msg?.type === 'set_mode' && Array.isArray(msg.tokens) && msg.tokens.length > 0) {
        const modeMap = {
          full: ticker.modeFull,
          quote: ticker.modeQuote,
          ltp: ticker.modeLTP,
        };
        const mode = modeMap[msg.mode] || ticker.modeLTP;
        try {
          ticker.setMode(mode, msg.tokens);
        } catch (e) {
          process.send?.({ type: 'error', message: e?.message || 'setMode failed' });
        }
      }
    });

    ticker.connect();
  } catch (err) {
    process.send?.({ type: 'error', message: err?.message || 'Failed to start' });
    process.exit(1);
  }
}

main();

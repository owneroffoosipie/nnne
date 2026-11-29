/**
 * Tick Engine — LTP storage and Socket.IO broadcast.
 * Kite WebSocket runs in a SEPARATE process (tickEngineWorker.js).
 * When Kite token expires or crashes, only the worker dies — main backend stays up.
 */
import { fork } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { executablePrice } from './lib/quote.js';
import { processTickForCharts } from './chartCandleEngine.js';
import { emitLtpTick } from './ltpSubscriptionEngine.js';
import {
  getCryptoExecutablePrice,
  getCryptoMarkPrice,
  parseCryptoToken,
} from './cryptoTickEngine.js';
import { notifyPriceUpdate } from './lib/priceUpdateBus.js';
import { pushServiceLog } from './lib/serviceLogBuffer.js';
import { drainWorkerStreams } from './lib/drainWorkerStreams.js';
import { killStaleChildWorkers, prepareWorkerRestart, stopWorkerProcess } from './lib/workerLifecycle.js';
import { persistTickOhlc } from './lib/ohlcSync.js';
import { sampleSparklinePoint, getSparklinePoints } from './lib/sparklineCache.js';

const WORKER_SCRIPT = 'tickEngineWorker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let workerProcess = null;
let io = null;
let isRunning = false;
let lastError = null;

/** Throttle DB OHLC writes per token (ms). */
const OHLC_PERSIST_MS = 60_000;
const ohlcPersistAt = new Map();

function scheduleOhlcPersist(token, ohlc, lastPrice, change) {
  const key = String(token);
  const now = Date.now();
  const prev = ohlcPersistAt.get(key) || 0;
  if (now - prev < OHLC_PERSIST_MS) return;
  ohlcPersistAt.set(key, now);
  void persistTickOhlc(key, ohlc, lastPrice, change);
}

/** Map<instrument_token, quote snapshot> */
const ltpMap = new Map();

function getQuoteEntry(instrumentToken) {
  return ltpMap.get(Number(instrumentToken)) ?? null;
}

export function getLtpMap() {
  return ltpMap;
}

export function getLtp(instrumentToken) {
  const entry = getQuoteEntry(instrumentToken);
  return entry?.last_price ?? null;
}

export function getBid(instrumentToken) {
  const entry = getQuoteEntry(instrumentToken);
  return entry?.bid ?? null;
}

export function getAsk(instrumentToken) {
  const entry = getQuoteEntry(instrumentToken);
  return entry?.ask ?? null;
}

/** Buy at ask, sell at bid; falls back to last traded price. */
export function getExecutablePrice(instrumentToken, side) {
  const tok = String(instrumentToken ?? '');
  if (tok.startsWith('crypto:')) {
    const sym = parseCryptoToken(tok);
    return sym ? getCryptoExecutablePrice(sym, side) : null;
  }
  return executablePrice(getQuoteEntry(instrumentToken), side);
}

/** Mark-to-market: long/BUY at bid, short/SELL at ask. */
export function getMarkPrice(instrumentToken, positionSide = 'BUY') {
  const tok = String(instrumentToken ?? '');
  if (tok.startsWith('crypto:')) {
    const sym = parseCryptoToken(tok);
    return sym ? getCryptoMarkPrice(sym, positionSide) : null;
  }
  const posSide = String(positionSide || 'BUY').toUpperCase();
  const execSide = posSide === 'SELL' ? 'BUY' : 'SELL';
  return getExecutablePrice(instrumentToken, execSide);
}

export function getAllLtp() {
  const out = {};
  for (const [token, data] of ltpMap) {
    const spark = getSparklinePoints(token);
    out[token] = {
      ltp: data.last_price,
      last_price: data.last_price,
      bid: data.bid ?? null,
      ask: data.ask ?? null,
      ohlc: data.ohlc ?? null,
      change: data.change ?? null,
      lastTradeTime: data.last_trade_time,
      sparkline: spark.length ? spark : undefined,
    };
  }
  return out;
}

export function isTickServiceRunning() {
  return isRunning;
}

export function getLastError() {
  return lastError;
}

export async function startTickService(socketIo) {
  if (isRunning && workerProcess) {
    return { ok: true, message: 'Tick service already running' };
  }

  await prepareWorkerRestart(WORKER_SCRIPT, workerProcess);
  workerProcess = null;

  io = socketIo;
  lastError = null;

  const workerPath = path.join(__dirname, WORKER_SCRIPT);
  workerProcess = fork(workerPath, [], {
    stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
    cwd: path.resolve(__dirname, '../..'),
    env: { ...process.env, NODE_ENV: process.env.NODE_ENV },
  });
  drainWorkerStreams(workerProcess);

  workerProcess.on('message', (msg) => {
    if (msg?.type === 'tick') {
      const token = msg.instrument_token;
      const prev = ltpMap.get(token);
      // Market close / empty depth: keep last known bid/ask so the app does not look empty.
      const nextBid = Number(msg.bid);
      const nextAsk = Number(msg.ask);
      const bid = Number.isFinite(nextBid) && nextBid > 0 ? nextBid : (prev?.bid ?? null);
      const ask = Number.isFinite(nextAsk) && nextAsk > 0 ? nextAsk : (prev?.ask ?? null);
      const data = {
        instrument_token: token,
        last_price: msg.last_price,
        last_trade_time: msg.last_trade_time,
        ohlc: msg.ohlc,
        change: msg.change,
        bid,
        ask,
        bid_qty: Number.isFinite(nextBid) && nextBid > 0 ? (msg.bid_qty ?? null) : (prev?.bid_qty ?? null),
        ask_qty: Number.isFinite(nextAsk) && nextAsk > 0 ? (msg.ask_qty ?? null) : (prev?.ask_qty ?? null),
      };
      ltpMap.set(token, data);
      sampleSparklinePoint(token, msg.last_price);
      if (msg.ohlc && (msg.ohlc.close != null || msg.ohlc.open != null)) {
        scheduleOhlcPersist(token, msg.ohlc, msg.last_price, msg.change);
      }
      if (io) {
        emitLtpTick({
          instrument_token: token,
          ltp: msg.last_price,
          bid: data.bid,
          ask: data.ask,
          bid_qty: data.bid_qty,
          ask_qty: data.ask_qty,
          change: msg.change,
          ohlc: msg.ohlc,
          ...data,
        });
        processTickForCharts({ instrument_token: token, last_price: msg.last_price, last_trade_time: msg.last_trade_time });
      }
      notifyPriceUpdate(token);
    } else if (msg?.type === 'connected') {
      isRunning = true;
      lastError = null;
      if (Array.isArray(msg.tokens)) {
        const allowed = new Set(msg.tokens.map((t) => Number(t)));
        for (const key of ltpMap.keys()) {
          if (!allowed.has(key)) ltpMap.delete(key);
        }
      }
      console.log('[tickEngine] Worker connected, subscribed to', msg.tokenCount, 'tokens',
        msg.tickThrottleMs != null ? `(tick coalesce ${msg.tickThrottleMs}ms)` : '');
    } else if (msg?.type === 'error') {
      lastError = msg.message;
      pushServiceLog('kite', 'error', msg.message);
      console.error('[tickEngine] Worker error:', lastError);
    } else if (msg?.type === 'disconnect') {
      console.log('[tickEngine] Worker disconnect:', msg.message);
    } else if (msg?.type === 'stopped') {
      lastError = msg.message;
      isRunning = false;
      workerProcess = null;
      console.log('[tickEngine] Worker stopped:', msg.message);
    }
  });

  workerProcess.on('exit', (code, signal) => {
    workerProcess = null;
    isRunning = false;
    if (code !== 0 && code !== null) {
      lastError = lastError || `Worker exited with code ${code}`;
      console.log('[tickEngine] Worker exited:', code, signal);
    }
  });

  workerProcess.on('error', (err) => {
    lastError = err?.message || 'Worker process error';
    isRunning = false;
    console.error('[tickEngine] Worker error:', lastError);
  });

  return { ok: true, message: 'Tick service starting (runs in separate process — wait for Kite connection)' };
}

/** Switch Kite tick mode for specific tokens (full | quote | ltp) */
export function setTokenMode(mode, tokens) {
  if (!workerProcess || !Array.isArray(tokens) || tokens.length === 0) return;
  workerProcess.send?.({ type: 'set_mode', mode, tokens: tokens.map(Number) });
}

export async function stopTickService() {
  if (!workerProcess) {
    isRunning = false;
    return { ok: true, message: 'Tick service was not running' };
  }
  try {
    const proc = workerProcess;
    workerProcess = null;
    isRunning = false;
    io = null;
    proc.send?.({ type: 'shutdown' });
    await stopWorkerProcess(proc);
    killStaleChildWorkers(WORKER_SCRIPT);
    console.log('[tickEngine] Tick service stopped');
    return { ok: true, message: 'Tick service stopped' };
  } catch (err) {
    lastError = err?.message || 'Failed to stop';
    return { ok: false, error: lastError };
  }
}

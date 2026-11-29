/**
 * Crypto Tick Engine — Binance WebSocket in separate process.
 */
import { fork } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { executablePrice } from './lib/quote.js';
import { marketPriceWithSpread, parseSpreadDeviation } from './lib/spreadQuote.js';
import { emitCryptoLtpTick } from './ltpSubscriptionEngine.js';
import { notifyPriceUpdate } from './lib/priceUpdateBus.js';
import { touchSessionOhlc } from './lib/sessionOhlc.js';
import { pushServiceLog } from './lib/serviceLogBuffer.js';
import { drainWorkerStreams } from './lib/drainWorkerStreams.js';
import { killStaleChildWorkers, prepareWorkerRestart } from './lib/workerLifecycle.js';

const WORKER_SCRIPT = 'binanceTickEngineWorker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let workerProcess = null;
let io = null;
let isRunning = false;
let lastError = null;

/** Map<symbol e.g. BTCUSDT, quote> */
const cryptoLtpMap = new Map();

function getCryptoEntry(symbol) {
  const sym = String(symbol || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return cryptoLtpMap.get(sym) ?? null;
}

export function cryptoToken(symbol) {
  const sym = String(symbol || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return sym ? `crypto:${sym}` : '';
}

export function parseCryptoToken(token) {
  const s = String(token || '');
  if (!s.startsWith('crypto:')) return null;
  return s.slice(7).toUpperCase();
}

export function isCryptoToken(token) {
  return String(token || '').startsWith('crypto:');
}

export function getCryptoLtp(symbol) {
  return getCryptoEntry(symbol)?.last_price ?? null;
}

export function getCryptoBid(symbol) {
  return getCryptoEntry(symbol)?.bid ?? null;
}

export function getCryptoAsk(symbol) {
  return getCryptoEntry(symbol)?.ask ?? null;
}

export function getCryptoExecutablePrice(symbol, side) {
  return executablePrice(getCryptoEntry(symbol), side);
}

/** Buy at ask / sell at bid using LTP ± admin spread (not Binance book). */
export function getCryptoSpreadPrice(symbol, spreadDeviation, side) {
  const ltp = getCryptoLtp(symbol);
  return marketPriceWithSpread(ltp, parseSpreadDeviation(spreadDeviation), side);
}

export function getCryptoMarkPrice(symbol, positionSide = 'BUY', spreadDeviation = 0) {
  const posSide = String(positionSide || 'BUY').toUpperCase();
  const execSide = posSide === 'SELL' ? 'BUY' : 'SELL';
  return getCryptoSpreadPrice(symbol, spreadDeviation, execSide);
}

export function getAllCryptoLtp() {
  const out = {};
  for (const [sym, data] of cryptoLtpMap) {
    out[`crypto:${sym}`] = {
      ltp: data.last_price,
      bid: data.bid ?? null,
      ask: data.ask ?? null,
      change: data.change ?? null,
      ohlc: data.ohlc ?? null,
    };
  }
  return out;
}

export function isCryptoTickServiceRunning() {
  return isRunning;
}

export function getCryptoLastError() {
  return lastError;
}

export async function startCryptoTickService(socketIo) {
  if (isRunning && workerProcess) {
    return { ok: true, message: 'Crypto tick service already running' };
  }

  await prepareWorkerRestart(WORKER_SCRIPT, workerProcess);
  workerProcess = null;

  io = socketIo;
  lastError = null;

  const workerPath = path.join(__dirname, WORKER_SCRIPT);
  workerProcess = fork(workerPath, [], {
    stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
    cwd: path.resolve(__dirname, '../..'),
    env: { ...process.env },
  });
  drainWorkerStreams(workerProcess);

  workerProcess.on('message', (msg) => {
    if (msg?.type === 'tick') {
      const sym = String(msg.symbol || '').toUpperCase();
      const data = {
        symbol: sym,
        instrument_token: msg.instrument_token || cryptoToken(sym),
        last_price: msg.last_price,
        bid: msg.bid ?? null,
        ask: msg.ask ?? null,
        bid_qty: msg.bid_qty ?? null,
        ask_qty: msg.ask_qty ?? null,
        change: msg.change ?? null,
        change_pct: msg.change_pct ?? null,
        ohlc: msg.ohlc ?? null,
      };
      cryptoLtpMap.set(sym, data);
      emitCryptoLtpTick({
        instrument_token: data.instrument_token,
        symbol: sym,
        ltp: msg.last_price,
        bid: data.bid,
        ask: data.ask,
        bid_qty: data.bid_qty,
        ask_qty: data.ask_qty,
        change: data.change,
        change_pct: data.change_pct,
        ohlc: data.ohlc,
      });
      // Persist 24h baseline so /api/user/ohlc can hydrate after refresh
      if (data.ohlc?.close != null) {
        touchSessionOhlc(data.instrument_token, msg.last_price, {
          open: data.ohlc.open,
          high: data.ohlc.high,
          low: data.ohlc.low,
          close: data.ohlc.close,
          source: 'binance',
        }).catch(() => {});
      }
      notifyPriceUpdate(data.instrument_token || `crypto:${sym}`);
    } else if (msg?.type === 'connected') {
      isRunning = true;
      console.log('[cryptoTickEngine] Connected,', msg.count, 'symbol(s), stream:', msg.stream || 'miniTicker',
        msg.tickThrottleMs != null && msg.tickThrottleMs > 0 ? `(coalesce ${msg.tickThrottleMs}ms)` : '');
    } else if (msg?.type === 'error') {
      lastError = msg.message;
      pushServiceLog('crypto', 'error', msg.message);
      console.error('[cryptoTickEngine]', msg.message);
    }
  });

  workerProcess.on('exit', (code) => {
    isRunning = false;
    workerProcess = null;
    if (code !== 0 && code !== null) {
      lastError = lastError || `Crypto worker exited with code ${code}`;
    }
  });

  isRunning = true;
  return { ok: true, message: 'Crypto tick service started' };
}

export async function stopCryptoTickService() {
  await prepareWorkerRestart(WORKER_SCRIPT, workerProcess);
  workerProcess = null;
  isRunning = false;
  return { ok: true };
}

export async function restartCryptoTickService(socketIo) {
  await stopCryptoTickService();
  return startCryptoTickService(socketIo || io);
}

/**
 * London Strategic Edge Tick Engine — 2 feeds × 16 symbols (IP hard limit; 32 instruments max).
 */
import { fork } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { emitInternationalLtpTick } from './ltpSubscriptionEngine.js';
import { touchSessionOhlc } from './lib/sessionOhlc.js';
import { notifyPriceUpdate } from './lib/priceUpdateBus.js';
import { pushServiceLog } from './lib/serviceLogBuffer.js';
import { drainWorkerStreams } from './lib/drainWorkerStreams.js';
import { prepareWorkerRestart } from './lib/workerLifecycle.js';

const WORKER_SCRIPT = 'lseTickEngineWorker.js';
import {
  loadInternationalLtpCache,
  queueInternationalLtpSave,
  flushInternationalLtpCache,
} from './lib/internationalLtpCache.js';
import { bootstrapMissingInternationalLtp } from './lib/lseVaultQuotes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let workerProcess = null;
let isRunning = false;
let lastError = null;
let symbolErrors = {};
let wsSymbolCount = 0;
let subscribedSymbolCount = 0;
let instrumentCount = 0;
let wsSymbols = [];
let feedStats = [];
let lastSubscriptionWarnKey = '';

const ltpMap = new Map();
let cacheHydrated = false;

const MARKET_PREFIX = {
  forex: 'forex',
  comex: 'comex',
  indices: 'indices',
  stocks: 'stocks',
};

function normalizeTokenKey(market, symbol) {
  const m = MARKET_PREFIX[market] || 'forex';
  const sym = String(symbol || '').trim().replace(/\//g, '').toUpperCase();
  return sym ? `${m}:${sym}`.toLowerCase() : '';
}

export function parseInternationalToken(token) {
  const s = String(token || '');
  const m = s.match(/^(forex|comex|indices|stocks):([A-Z0-9]+)$/i);
  if (!m) return null;
  return { market: m[1].toLowerCase(), symbol: m[2] };
}

export function isInternationalToken(token) {
  return /^(forex|comex|indices|stocks):/i.test(String(token || ''));
}

export function getInternationalLtp(token) {
  return ltpMap.get(String(token || ''))?.last_price ?? null;
}

export function getInternationalBid(token) {
  return ltpMap.get(String(token || ''))?.bid ?? null;
}

export function getInternationalAsk(token) {
  return ltpMap.get(String(token || ''))?.ask ?? null;
}

export function getAllInternationalLtp() {
  const out = {};
  for (const [token, data] of ltpMap) {
    out[token] = {
      ltp: data.last_price,
      bid: data.bid ?? null,
      ask: data.ask ?? null,
      change: data.change ?? null,
      ohlc: data.ohlc ?? null,
    };
  }
  return out;
}

/** Restore last-known quotes from DB, then fill gaps from LSE vault when markets are closed. */
export async function preloadInternationalLtpCache() {
  if (cacheHydrated) return { count: ltpMap.size, bootstrapped: 0 };
  const rows = await loadInternationalLtpCache();
  for (const row of rows) {
    ltpMap.set(row.instrument_token, {
      instrument_token: row.instrument_token,
      market: row.market,
      symbol: row.symbol,
      last_price: row.last_price,
      bid: row.bid,
      ask: row.ask,
      cached: true,
    });
  }
  cacheHydrated = true;
  if (rows.length) {
    pushServiceLog('lse', 'info', `Restored ${rows.length} cached international price(s)`);
  }

  runVaultBootstrapInBackground();

  return { count: ltpMap.size, bootstrapped: 0 };
}

function applyBootstrapEntries(entries) {
  if (!entries?.length) return 0;
  for (const entry of entries) {
    ltpMap.set(entry.instrument_token, entry);
    queueInternationalLtpSave(entry);
  }
  flushInternationalLtpCache().catch(() => {});
  return entries.length;
}

function runVaultBootstrapInBackground() {
  bootstrapMissingInternationalLtp((token) => ltpMap.has(token))
    .then(({ entries }) => applyBootstrapEntries(entries))
    .catch(() => {});
}

export function isLseTickServiceRunning() {
  return isRunning;
}

export function getLseLastError() {
  return lastError;
}

export function getLseStreamStats() {
  return {
    instrumentCount,
    subscribedSymbolCount,
    wsSymbolCount,
    wsSymbols: [...wsSymbols],
    feedStats: [...feedStats],
    ltpCount: ltpMap.size,
    symbolErrors: { ...symbolErrors },
  };
}

export async function startLseTickService(socketIo) {
  await preloadInternationalLtpCache();

  if (isRunning && workerProcess) {
    return { ok: true, message: 'LSE tick service already running' };
  }

  // Give LSE time to free the previous 1–2 IP slots before we reconnect.
  await prepareWorkerRestart(WORKER_SCRIPT, workerProcess, { settleMs: 8000 });
  workerProcess = null;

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
      const token = msg.instrument_token || normalizeTokenKey(msg.market, msg.symbol);
      if (!token) return;
      const data = {
        instrument_token: token,
        market: msg.market,
        symbol: msg.symbol,
        last_price: msg.last_price,
        bid: msg.bid ?? null,
        ask: msg.ask ?? null,
        change: null,
        ohlc: null,
      };
      ltpMap.set(token, data);
      queueInternationalLtpSave(data);
      if (msg.symbol && !wsSymbols.includes(msg.symbol)) {
        wsSymbols = [...wsSymbols, msg.symbol];
        wsSymbolCount = wsSymbols.length;
      }
      emitInternationalLtpTick({
        instrument_token: token,
        market: data.market,
        symbol: data.symbol,
        ltp: msg.last_price,
        bid: data.bid,
        ask: data.ask,
      });
      // Session baseline → accurate day % for forex / comex / indices / US
      touchSessionOhlc(token, msg.last_price, { source: msg.market || 'lse' })
        .then((ohlc) => {
          if (!ohlc) return;
          const next = {
            ...data,
            change: ohlc.change,
            ohlc: {
              open: ohlc.open,
              high: ohlc.high,
              low: ohlc.low,
              close: ohlc.close,
            },
          };
          ltpMap.set(token, next);
          emitInternationalLtpTick({
            instrument_token: token,
            market: next.market,
            symbol: next.symbol,
            ltp: msg.last_price,
            bid: next.bid,
            ask: next.ask,
            change: next.change,
            ohlc: next.ohlc,
          });
        })
        .catch(() => {});
      notifyPriceUpdate(token);
    } else if (msg?.type === 'connected') {
      lastError = null;
      instrumentCount = msg.count ?? instrumentCount;
    } else if (msg?.type === 'startup') {
      instrumentCount = msg.instrumentCount ?? instrumentCount;
      pushServiceLog('lse', 'info', `Starting ${instrumentCount} instrument(s) across ${msg.feedCount ?? 0} feed(s)`);
    } else if (msg?.type === 'ws_status') {
      instrumentCount = msg.total ?? instrumentCount;
      subscribedSymbolCount = msg.wsActive ?? subscribedSymbolCount;
      wsSymbolCount = msg.wsActive ?? wsSymbolCount;
      wsSymbols = Array.isArray(msg.wsSymbols) ? [...msg.wsSymbols] : wsSymbols;
      feedStats = Array.isArray(msg.feeds) ? [...msg.feeds] : feedStats;
      if (msg.errors && typeof msg.errors === 'object') symbolErrors = { ...msg.errors };

      if (instrumentCount > 0 && subscribedSymbolCount === 0 && feedStats.every((f) => f.status === 'disconnected')) {
        const key = 'all-disconnected';
        if (lastSubscriptionWarnKey !== key) {
          lastSubscriptionWarnKey = key;
          pushServiceLog('lse', 'warn', 'All LSE feeds disconnected — check API keys and network');
        }
      } else if (subscribedSymbolCount >= instrumentCount && instrumentCount > 0) {
        lastSubscriptionWarnKey = '';
      }
    } else if (msg?.type === 'symbol_error') {
      if (msg.symbol) symbolErrors[msg.symbol] = msg.message || 'Unavailable';
      pushServiceLog('lse', 'warn', `${msg.symbol}: ${msg.message || 'Unavailable'}`);
    } else if (msg?.type === 'log') {
      pushServiceLog(msg.service || 'lse', msg.level || 'info', msg.message);
    } else if (msg?.type === 'error') {
      lastError = msg.message;
      pushServiceLog('lse', 'error', msg.message);
      console.error('[lseTickEngine]', msg.message);
    }
  });

  workerProcess.on('exit', (code) => {
    isRunning = false;
    workerProcess = null;
    if (code !== 0 && code !== null) {
      lastError = lastError || `LSE worker exited with code ${code}`;
      pushServiceLog('lse', 'error', lastError);
    }
  });

  isRunning = true;
  return { ok: true, message: 'LSE tick service started' };
}

export async function stopLseTickService() {
  await flushInternationalLtpCache().catch(() => {});
  await prepareWorkerRestart(WORKER_SCRIPT, workerProcess, { settleMs: 8000 });
  workerProcess = null;
  isRunning = false;
  symbolErrors = {};
  wsSymbolCount = 0;
  subscribedSymbolCount = 0;
  instrumentCount = 0;
  wsSymbols = [];
  feedStats = [];
  return { ok: true, message: 'LSE tick service stopped' };
}

export async function restartLseTickService(socketIo) {
  await stopLseTickService();
  return startLseTickService(socketIo);
}

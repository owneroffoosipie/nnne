/**
 * London Strategic Edge Tick Worker — 2 feeds max (IP hard limit), 16 symbols each.
 *
 * LSE hard limits:
 * - Max 1 WebSocket per API key
 * - Max 2 WebSockets per IP address
 * Stay connected; only reconnect after drops / limit cooldowns.
 */
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import WebSocket from 'ws';
import { query } from './db/index.js';
import { getLseSettings, MAX_LIVE_FEEDS } from './lib/lseSettings.js';
import { compactTicker, resolveWsSymbol } from './lib/lseSymbolMap.js';
import {
  LSE_INSTRUMENT_TABLES,
  LSE_MAX_TOTAL_INSTRUMENTS,
  LSE_SEGMENT_LIMITS,
} from './lib/lseInstrumentLimits.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const MAX_SYMBOLS_PER_FEED = 16;
/** Base reconnect delay after a normal drop. */
const RECONNECT_MS = 20000;
/** Cap for normal exponential backoff. */
const RECONNECT_MAX_MS = 300000;
/** After LSE connection-limit errors — wait for their side to release the slot. */
const LIMIT_COOLDOWN_MS = 120000;
const LIMIT_COOLDOWN_MAX_MS = 600000;
/** Wait after closing a socket before opening a new one (slot release). */
const CLOSE_GRACE_MS = 8000;
/** Stagger Feed A → Feed B so both don't race the IP limit. */
const FEED_STAGGER_MS = 4000;
const STATUS_THROTTLE_MS = 3000;
const SUBSCRIPTION_CHECK_MS = 45000;
const RELOAD_INTERVAL_MS = 120000;

/** TEMP: LSE data-ws.londonstrategicedge.com cert expired — skip TLS verify until they renew. */
const LSE_WS_TLS_OPTS = { rejectUnauthorized: false };

async function loadInstruments() {
  const settings = await getLseSettings();
  if (!settings.enabled || !settings.apiKeys.length) {
    return { instruments: [], apiKeys: [], wsUrl: '' };
  }

  const instruments = [];

  for (const { market, table } of LSE_INSTRUMENT_TABLES) {
    const cap = LSE_SEGMENT_LIMITS[market] ?? 0;
    if (cap <= 0) continue;
    const rows = await query(
      `SELECT symbol FROM ${table} WHERE is_active = 1 ORDER BY sort_order ASC, id ASC LIMIT ?`,
      [cap]
    ).catch(() => []);
    for (const r of rows || []) {
      const sym = String(r.symbol || '').trim();
      if (sym) instruments.push({ market, symbol: sym });
    }
  }

  return {
    instruments: instruments.slice(0, LSE_MAX_TOTAL_INSTRUMENTS),
    // Hard IP limit: never open more than 2 live sockets from this host.
    apiKeys: settings.apiKeys.slice(0, MAX_LIVE_FEEDS),
    wsUrl: settings.wsUrl,
  };
}

function tokenFor(market, symbol) {
  const sym = String(symbol || '').trim().replace(/\//g, '').toUpperCase();
  const m = market || 'forex';
  return sym ? `${m}:${sym}`.toLowerCase() : '';
}

function emitTick(inst, price, bid, ask) {
  process.send?.({
    type: 'tick',
    market: inst.market,
    symbol: inst.symbol,
    instrument_token: tokenFor(inst.market, inst.symbol),
    last_price: price,
    bid: bid ?? null,
    ask: ask ?? null,
    source: 'lse-ws',
  });
}

function isConnectionLimitError(text) {
  const t = String(text || '').toLowerCase();
  return (
    t.includes('concurrent websocket')
    || t.includes('already open elsewhere')
    || t.includes('already holds')
    || t.includes('max 2')
    || t.includes('max 1')
  );
}

let allInstruments = [];
const wsToInst = new Map();
const activeSymbols = new Set();
const symbolErrors = new Map();
let feedSockets = [];
let activeConfig = null;
let reloadTimer = null;
let statusNotifyTimer = null;
let statusDirty = false;
let connectAllGeneration = 0;

function sendWsStatusNow() {
  const feeds = feedSockets.map((f, i) => ({
    feed: String.fromCharCode(65 + i),
    status: f?.status || 'disconnected',
    symbols: f?.symbols?.length || 0,
    active: f?.activeSymbols?.size || 0,
  }));
  process.send?.({
    type: 'ws_status',
    total: allInstruments.length,
    wsActive: activeSymbols.size,
    wsSymbols: [...activeSymbols],
    feeds,
    errors: Object.fromEntries(symbolErrors),
  });
}

function scheduleWsStatusNotify() {
  statusDirty = true;
  if (statusNotifyTimer) return;
  statusNotifyTimer = setTimeout(() => {
    statusNotifyTimer = null;
    if (!statusDirty) return;
    statusDirty = false;
    sendWsStatusNow();
  }, STATUS_THROTTLE_MS);
}

function distributeInstruments(instruments, apiKeys) {
  const buckets = apiKeys.map(() => []);
  instruments.forEach((inst, idx) => {
    buckets[idx % apiKeys.length].push(inst);
  });
  return buckets.map((list) => list.slice(0, MAX_SYMBOLS_PER_FEED));
}

function reportSymbolError(inst, message) {
  const sym = String(inst?.symbol || '').trim();
  if (!sym) return;
  if (symbolErrors.get(sym) === message) return;
  symbolErrors.set(sym, message);
  process.send?.({ type: 'symbol_error', symbol: sym, message });
  process.send?.({ type: 'log', level: 'warn', service: 'lse', message: `${sym}: ${message}` });
}

function mapCatalogSymbols(catalog, feedInstruments, feedIndex) {
  const wsToUser = {};
  const userToWs = {};

  for (const inst of feedInstruments) {
    const userTicker = compactTicker(inst.symbol);
    const wsSym = resolveWsSymbol(userTicker, catalog);
    if (!wsSym) {
      reportSymbolError(inst, 'Could not map symbol to LSE catalog');
      continue;
    }
    wsToUser[wsSym] = inst;
    userToWs[userTicker] = wsSym;
    inst.wsSymbol = wsSym;
    inst.feedIndex = feedIndex;
    wsToInst.set(wsSym, inst);
  }

  feedSockets[feedIndex].userToWs = userToWs;
  feedSockets[feedIndex].wsToUser = wsToUser;
}

function terminateFeedSocket(ws) {
  if (!ws) return;
  try { ws.removeAllListeners(); } catch {}
  try {
    if (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN) {
      ws.terminate();
      return;
    }
  } catch {}
  try { ws.close(); } catch {}
}

function clearFeedTimers(state) {
  if (!state) return;
  if (state.checkTimer) {
    clearTimeout(state.checkTimer);
    state.checkTimer = null;
  }
  if (state.reconnectTimer) {
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = null;
  }
  if (state.connectDelayTimer) {
    clearTimeout(state.connectDelayTimer);
    state.connectDelayTimer = null;
  }
}

function closeFeed(feedIndex, { intentional = true } = {}) {
  const state = feedSockets[feedIndex];
  if (!state) return;

  state.generation = (state.generation || 0) + 1;
  clearFeedTimers(state);

  if (intentional) state.intentionalClose = true;
  terminateFeedSocket(state.ws);
  state.ws = null;
  if (state.status !== 'inactive') state.status = 'disconnected';

  // Drop local active symbols for this feed so status is accurate while offline.
  for (const sym of state.activeSymbols || []) {
    activeSymbols.delete(sym);
  }
  state.activeSymbols = new Set();
}

function scheduleSubscriptionCheck(feedIndex) {
  const state = feedSockets[feedIndex];
  if (!state || state.checkTimer) return;
  state.checkTimer = setTimeout(() => checkPendingSubscriptions(feedIndex), SUBSCRIPTION_CHECK_MS);
}

function checkPendingSubscriptions(feedIndex) {
  const state = feedSockets[feedIndex];
  if (!state) return;
  state.checkTimer = null;
  const feedLabel = String.fromCharCode(65 + feedIndex);

  // Never kill a live socket over slow confirms — LSE slots are scarce.
  for (const inst of state.feedInstruments || []) {
    if (!inst?.wsSymbol) continue;
    if (state.activeSymbols.has(inst.symbol)) continue;
    reportSymbolError(inst, 'No subscribe confirmation from LSE feed yet');
  }

  const pending = (state.feedInstruments || []).filter(
    (inst) => inst?.wsSymbol && !state.activeSymbols.has(inst.symbol)
  ).length;
  if (pending > 0 && state.status === 'connected') {
    process.send?.({
      type: 'log',
      level: 'warn',
      service: 'lse',
      message: `Feed ${feedLabel}: ${pending} symbol(s) still pending after ${SUBSCRIPTION_CHECK_MS / 1000}s — keeping connection open`,
    });
  }
  scheduleWsStatusNotify();
}

function ensureFeedState(feedIndex, apiKey, feedInstruments, wsUrl, preserved = {}) {
  const prev = feedSockets[feedIndex];
  const state = {
    generation: (prev?.generation || 0) + 1,
    status: 'connecting',
    symbols: feedInstruments,
    activeSymbols: new Set(),
    apiKey,
    feedInstruments,
    wsUrl,
    reconnectAttempts: preserved.reconnectAttempts ?? prev?.reconnectAttempts ?? 0,
    limitHits: preserved.limitHits ?? prev?.limitHits ?? 0,
    authFailed: false,
    intentionalClose: false,
    reconnectTimer: null,
    checkTimer: null,
    connectDelayTimer: null,
    ws: null,
  };
  // Cancel any timers still hanging on previous object.
  clearFeedTimers(prev);
  feedSockets[feedIndex] = state;
  return state;
}

function openFeedSocket(feedIndex) {
  const state = feedSockets[feedIndex];
  if (!state || !activeConfig) return;
  if (!state.feedInstruments?.length) {
    state.status = 'inactive';
    scheduleWsStatusNotify();
    return;
  }

  const feedLabel = String.fromCharCode(65 + feedIndex);
  const { apiKey, feedInstruments, wsUrl, generation } = state;

  let ws;
  try {
    ws = new WebSocket(wsUrl, LSE_WS_TLS_OPTS);
    state.ws = ws;
    state.status = 'connecting';
    scheduleWsStatusNotify();
  } catch (err) {
    process.send?.({ type: 'error', message: `Feed ${feedLabel}: ${err.message}` });
    state.status = 'disconnected';
    scheduleReconnect(feedIndex);
    return;
  }

  const isCurrentSocket = () => {
    const current = feedSockets[feedIndex];
    return current === state && current?.ws === ws && current?.generation === generation;
  };

  ws.on('message', (raw) => {
    if (!isCurrentSocket()) return;

    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'welcome' || msg.event === 'welcome') {
      state.status = 'authenticating';
      ws.send(JSON.stringify({ action: 'auth', api_key: apiKey }));
      scheduleWsStatusNotify();
      return;
    }

    if (msg.type === 'authenticated' || msg.event === 'authenticated') {
      state.status = 'subscribing';
      state.reconnectAttempts = 0;
      state.limitHits = 0;
      const catalog = msg.symbols || [];
      mapCatalogSymbols(catalog, feedInstruments, feedIndex);

      const subscriptionList = feedInstruments
        .map((inst) => inst.wsSymbol)
        .filter((sym) => typeof sym === 'string' && sym.trim());
      for (const sym of subscriptionList) {
        ws.send(JSON.stringify({ action: 'subscribe', symbol: sym }));
      }
      process.send?.({
        type: 'log',
        level: 'info',
        service: 'lse',
        message: `Feed ${feedLabel}: authenticated — subscribed ${subscriptionList.length} symbol(s)`,
      });
      scheduleSubscriptionCheck(feedIndex);
      scheduleWsStatusNotify();
      return;
    }

    if (msg.type === 'subscribed' || msg.event === 'subscribed') {
      const rawSym = String(msg.symbol || '').trim();
      const inst = wsToInst.get(rawSym) || wsToInst.get(rawSym.toUpperCase());
      if (inst) {
        activeSymbols.add(inst.symbol);
        state.activeSymbols.add(inst.symbol);
        symbolErrors.delete(inst.symbol);
      }
      state.status = 'connected';
      scheduleWsStatusNotify();
      return;
    }

    if (msg.type === 'tick' || msg.event === 'price' || msg.type === 'price') {
      handleTick(msg);
      return;
    }

    if (msg.type === 'error' || msg.event === 'error') {
      const errText = msg.message || msg.code || 'error';
      process.send?.({ type: 'error', message: `Feed ${feedLabel}: ${errText}` });
      process.send?.({ type: 'log', level: 'error', service: 'lse', message: `Feed ${feedLabel}: ${errText}` });
      if (msg.symbol) {
        const inst = wsToInst.get(msg.symbol) || wsToInst.get(String(msg.symbol).toUpperCase());
        if (inst) reportSymbolError(inst, errText);
      }
      if (msg.code === 'INVALID_KEY' || msg.code === 'MISSING_KEY') {
        state.authFailed = true;
        state.status = 'disconnected';
        state.intentionalClose = true;
        terminateFeedSocket(ws);
        return;
      }
      if (isConnectionLimitError(errText)) {
        handleLimitBlock(feedIndex, errText);
      }
    }
  });

  ws.on('close', () => {
    if (!isCurrentSocket()) return;
    state.ws = null;
    if (state.status !== 'limit_wait') state.status = 'disconnected';
    scheduleWsStatusNotify();
    if (state.intentionalClose) {
      state.intentionalClose = false;
      return;
    }
    if (!state.authFailed) scheduleReconnect(feedIndex);
  });

  ws.on('error', (err) => {
    if (!isCurrentSocket()) return;
    const text = err?.message || 'WebSocket error';
    process.send?.({ type: 'error', message: `Feed ${feedLabel}: ${text}` });
    process.send?.({ type: 'log', level: 'error', service: 'lse', message: `Feed ${feedLabel}: ${text}` });
    if (isConnectionLimitError(text)) {
      handleLimitBlock(feedIndex, text);
      return;
    }
    // Let the close handler schedule reconnect — just drop the socket.
    state.intentionalClose = false;
    terminateFeedSocket(ws);
  });
}

function handleLimitBlock(feedIndex, errText) {
  const state = feedSockets[feedIndex];
  if (!state) return;
  const feedLabel = String.fromCharCode(65 + feedIndex);

  state.limitHits = (state.limitHits || 0) + 1;
  state.status = 'limit_wait';
  state.intentionalClose = true;
  terminateFeedSocket(state.ws);
  state.ws = null;

  const delay = Math.min(
    LIMIT_COOLDOWN_MS * Math.max(1, state.limitHits),
    LIMIT_COOLDOWN_MAX_MS
  );
  process.send?.({
    type: 'log',
    level: 'warn',
    service: 'lse',
    message: `Feed ${feedLabel}: LSE hard limit — waiting ${Math.round(delay / 1000)}s before retry (${errText})`,
  });
  scheduleReconnect(feedIndex, { delayMs: delay, reason: 'limit' });
  scheduleWsStatusNotify();
}

function handleTick(msg) {
  const rawSym = msg.symbol;
  const inst = wsToInst.get(rawSym);
  if (!inst) return;

  const price = msg.price != null ? Number(msg.price) : null;
  const bid = msg.bid != null ? Number(msg.bid) : null;
  const ask = msg.ask != null ? Number(msg.ask) : null;
  const mid = price ?? (
    Number.isFinite(bid) && Number.isFinite(ask) ? (bid + ask) / 2 : (bid ?? ask)
  );
  if (!Number.isFinite(mid)) return;

  activeSymbols.add(inst.symbol);
  symbolErrors.delete(inst.symbol);
  const feed = feedSockets[inst.feedIndex];
  if (feed) feed.activeSymbols.add(inst.symbol);
  emitTick(inst, mid, bid, ask);
}

function scheduleReconnect(feedIndex, { delayMs = null, reason = 'drop' } = {}) {
  const state = feedSockets[feedIndex];
  if (!state || !activeConfig || state.reconnectTimer || state.authFailed) return;

  const attempts = state.reconnectAttempts || 0;
  const delay = delayMs != null
    ? delayMs
    : Math.min(RECONNECT_MS * 2 ** attempts, RECONNECT_MAX_MS);
  state.reconnectAttempts = attempts + 1;

  const feedLabel = String.fromCharCode(65 + feedIndex);
  process.send?.({
    type: 'log',
    level: 'info',
    service: 'lse',
    message: `Feed ${feedLabel}: reconnect in ${Math.round(delay / 1000)}s (${reason}, attempt ${state.reconnectAttempts})`,
  });

  state.reconnectTimer = setTimeout(() => {
    state.reconnectTimer = null;
    if (!activeConfig?.apiKeys?.[feedIndex] || state.authFailed) return;
    connectFeed(feedIndex, state.apiKey, state.feedInstruments, state.wsUrl, {
      reconnectAttempts: state.reconnectAttempts,
      limitHits: state.limitHits,
      graceMs: CLOSE_GRACE_MS,
    });
  }, delay);
}

/**
 * Connect (or reconnect) a single feed. Preserves backoff counters across retries.
 * Optional graceMs waits after closing any prior socket so LSE can free the slot.
 */
function connectFeed(feedIndex, apiKey, feedInstruments, wsUrl, opts = {}) {
  const {
    reconnectAttempts = 0,
    limitHits = 0,
    graceMs = 0,
    staggerMs = 0,
  } = opts;

  const prev = feedSockets[feedIndex];
  if (prev?.ws) {
    closeFeed(feedIndex, { intentional: true });
  }

  const state = ensureFeedState(feedIndex, apiKey, feedInstruments, wsUrl, {
    reconnectAttempts,
    limitHits,
  });

  if (!feedInstruments.length) {
    state.status = 'inactive';
    scheduleWsStatusNotify();
    return;
  }

  const delay = Math.max(graceMs || 0, staggerMs || 0);
  if (delay > 0) {
    state.status = 'waiting';
    scheduleWsStatusNotify();
    state.connectDelayTimer = setTimeout(() => {
      state.connectDelayTimer = null;
      if (feedSockets[feedIndex] !== state) return;
      openFeedSocket(feedIndex);
    }, delay);
    return;
  }

  openFeedSocket(feedIndex);
}

async function connectAll(config) {
  const generation = ++connectAllGeneration;
  const { instruments, apiKeys, wsUrl } = config;
  allInstruments = instruments;
  wsToInst.clear();
  activeSymbols.clear();
  symbolErrors.clear();
  activeConfig = config;

  for (let i = 0; i < feedSockets.length; i += 1) {
    closeFeed(i, { intentional: true });
  }
  feedSockets = [];

  if (!instruments.length || !apiKeys.length) {
    scheduleWsStatusNotify();
    process.send?.({
      type: 'log',
      level: 'info',
      service: 'lse',
      message: 'LSE feed idle — disabled, missing API keys, or no instruments',
    });
    return;
  }

  const liveKeys = apiKeys.slice(0, MAX_LIVE_FEEDS);
  process.send?.({
    type: 'startup',
    instrumentCount: instruments.length,
    feedCount: liveKeys.length,
  });
  process.send?.({
    type: 'log',
    level: 'info',
    service: 'lse',
    message: `Connecting ${liveKeys.length} feed(s) (hard cap ${MAX_LIVE_FEEDS}) for ${instruments.length} instrument(s)`,
  });

  // Let any prior sockets release on LSE before we take the 2 slots again.
  await waitMs(CLOSE_GRACE_MS);
  if (generation !== connectAllGeneration) return;

  const buckets = distributeInstruments(instruments, liveKeys);
  liveKeys.forEach((key, i) => {
    connectFeed(i, key, buckets[i], wsUrl, {
      staggerMs: i * FEED_STAGGER_MS,
      graceMs: 0,
    });
  });

  process.send?.({ type: 'connected', count: instruments.length });
  scheduleWsStatusNotify();
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function configFingerprint(config) {
  return JSON.stringify({
    wsUrl: config?.wsUrl || '',
    apiKeys: config?.apiKeys || [],
    instruments: (config?.instruments || []).map((i) => `${i.market}:${i.symbol}`),
  });
}

async function main() {
  try {
    const config = await loadInstruments();
    await connectAll(config);

    if (reloadTimer) clearInterval(reloadTimer);
    reloadTimer = setInterval(async () => {
      try {
        const next = await loadInstruments();
        if (configFingerprint(activeConfig) !== configFingerprint(next)) {
          process.send?.({
            type: 'log',
            level: 'info',
            service: 'lse',
            message: 'LSE config/instruments changed — reconnecting feeds',
          });
          await connectAll(next);
        }
      } catch (err) {
        process.send?.({ type: 'error', message: err?.message || 'LSE reload failed' });
      }
    }, RELOAD_INTERVAL_MS);
  } catch (err) {
    process.send?.({ type: 'error', message: err?.message || 'Worker failed' });
    process.exit(1);
  }
}

process.on('SIGTERM', () => {
  connectAllGeneration += 1;
  if (reloadTimer) clearInterval(reloadTimer);
  if (statusNotifyTimer) clearTimeout(statusNotifyTimer);
  for (let i = 0; i < feedSockets.length; i += 1) {
    closeFeed(i, { intentional: true });
  }
  process.exit(0);
});

main();

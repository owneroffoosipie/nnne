"use client";

import { useEffect, useCallback, useId, useSyncExternalStore } from "react";
import { getSocket } from "@/lib/socket";
import { safeJson } from "@/lib/safeJson";

/** subscriberId → Set<token string> */
const ltpSubscribers = new Map();
let syncTimer = null;
let connectHandler = null;

function normalizeTokenList(tokens) {
  if (!tokens) return [];
  const arr = Array.isArray(tokens) ? tokens : [tokens];
  const out = new Set();
  for (const raw of arr) {
    if (raw == null || raw === "") continue;
    const s = String(raw).trim();
    if (s) out.add(s);
  }
  return [...out];
}

function computeUnionTokens() {
  const union = new Set();
  for (const set of ltpSubscribers.values()) {
    for (const t of set) union.add(t);
  }
  return [...union];
}

function flushLtpSubscriptions() {
  const socket = getSocket();
  if (!socket?.connected) return;
  const all = computeUnionTokens();
  const numeric = [];
  const crypto = [];
  const international = [];
  for (const t of all) {
    const s = String(t);
    if (s.startsWith("crypto:")) crypto.push(s.slice(7));
    else if (/^(forex|comex|indices|stocks):/i.test(s)) international.push(s.toLowerCase());
    else {
      const n = Number(t);
      if (Number.isFinite(n) && n > 0) numeric.push(n);
    }
  }
  socket.emit("ltp_subscribe", {
    tokens: [
      ...numeric,
      ...crypto.map((sym) => `crypto:${sym}`),
      ...international,
    ],
  });
}

function scheduleLtpSync() {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    flushLtpSubscriptions();
  }, 80);
}

function ensureConnectResubscribe() {
  if (connectHandler) return;
  const all = computeUnionTokens();
  if (all.length === 0) return;
  const socket = getSocket();
  if (!socket) return;
  connectHandler = () => flushLtpSubscriptions();
  socket.on("connect", connectHandler);
}

function registerLtpTokens(subscriberId, tokens) {
  ltpSubscribers.set(subscriberId, new Set(normalizeTokenList(tokens)));
  ensureLtpEngine();
  ensureConnectResubscribe();
  scheduleLtpSync();
}

function unregisterLtpTokens(subscriberId) {
  ltpSubscribers.delete(subscriberId);
  scheduleLtpSync();
}

/** Subscribe to live ticks for the given instrument tokens (ref-counted across components). */
export function useLtpTokens(tokens) {
  const subscriberId = useId();
  const tokenKey = normalizeTokenList(tokens).sort().join("|");

  useEffect(() => {
    registerLtpTokens(subscriberId, tokenKey ? tokenKey.split("|") : []);
    return () => unregisterLtpTokens(subscriberId);
  }, [subscriberId, tokenKey]);
}

function ltpStorageKey(token) {
  if (token == null || token === "") return "";
  const raw = String(token).trim();
  if (!raw) return "";
  if (/^crypto:/i.test(raw)) {
    const sym = raw.slice(raw.indexOf(":") + 1).toUpperCase().replace(/[^A-Z0-9]/g, "");
    return sym ? `crypto:${sym}` : "";
  }
  return /^(forex|comex|indices|stocks):/i.test(raw) ? raw.toLowerCase() : raw;
}

function readQuoteField(v, field) {
  if (v == null) return null;
  if (typeof v === "object") return v?.[field] ?? null;
  return field === "ltp" ? v : null;
}

function readOhlcField(v) {
  if (v == null || typeof v !== "object") return null;
  const o = v.ohlc;
  if (!o || typeof o !== "object") return null;
  const open = o.open != null ? Number(o.open) : null;
  const high = o.high != null ? Number(o.high) : null;
  const low = o.low != null ? Number(o.low) : null;
  const close = o.close != null ? Number(o.close) : null;
  if (open == null && high == null && low == null && close == null) return null;
  return { open, high, low, close };
}

/** Keep last known positive price; empty market depth must not wipe display. */
function positivePrice(v) {
  const n = v != null ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

const LAST_QUOTES_KEY = "ltp_last_quotes_v1";
let lastQuotesPersistTimer = null;

function readPersistedQuotes() {
  if (typeof window === "undefined") return { ltp: {}, bid: {}, ask: {} };
  try {
    const raw = sessionStorage.getItem(LAST_QUOTES_KEY);
    if (!raw) return { ltp: {}, bid: {}, ask: {} };
    const parsed = JSON.parse(raw);
    const ltp = {};
    const bid = {};
    const ask = {};
    for (const [k, v] of Object.entries(parsed || {})) {
      const key = ltpStorageKey(k);
      if (!key || !v || typeof v !== "object") continue;
      const lp = positivePrice(v.ltp);
      const bp = positivePrice(v.bid);
      const ap = positivePrice(v.ask);
      if (lp != null) ltp[key] = lp;
      if (bp != null) bid[key] = bp;
      if (ap != null) ask[key] = ap;
    }
    return { ltp, bid, ask };
  } catch {
    return { ltp: {}, bid: {}, ask: {} };
  }
}

function schedulePersistQuotes(ltpMap, bidMap, askMap) {
  if (typeof window === "undefined") return;
  if (lastQuotesPersistTimer) clearTimeout(lastQuotesPersistTimer);
  lastQuotesPersistTimer = setTimeout(() => {
    lastQuotesPersistTimer = null;
    try {
      const out = {};
      const keys = new Set([
        ...Object.keys(ltpMap || {}),
        ...Object.keys(bidMap || {}),
        ...Object.keys(askMap || {}),
      ]);
      for (const key of keys) {
        const lp = positivePrice(ltpMap?.[key]);
        const bp = positivePrice(bidMap?.[key]);
        const ap = positivePrice(askMap?.[key]);
        if (lp == null && bp == null && ap == null) continue;
        out[key] = { ltp: lp, bid: bp, ask: ap };
      }
      sessionStorage.setItem(LAST_QUOTES_KEY, JSON.stringify(out));
    } catch {
      /* ignore quota / private mode */
    }
  }, 800);
}

function mergePositiveMap(prev, incoming) {
  const next = { ...prev };
  for (const [k, v] of Object.entries(incoming || {})) {
    const p = positivePrice(v);
    if (p != null) next[k] = p;
  }
  return next;
}

/** Buy at ask, sell at bid; fall back to last traded price. */
export function marketPriceFromMaps(ltpMap, bidMap, askMap, token, side) {
  if (token == null || token === "") return null;
  const key = String(token);
  const s = String(side || "").toUpperCase();
  if (s === "BUY") return askMap[key] ?? ltpMap[key] ?? null;
  if (s === "SELL") return bidMap[key] ?? ltpMap[key] ?? null;
  return ltpMap[key] ?? askMap[key] ?? bidMap[key] ?? null;
}

const FLASH_MS = 1800;

/** Shared quote store — one socket listener for the whole app. */
const ltpStore = {
  ltp: {},
  bid: {},
  ask: {},
  direction: {},
  change: {},
  changePct: {},
  ohlc: {},
  sparkline: {},
  connected: false,
  tickServiceRunning: null,
  lastError: null,
};

const SPARKLINE_SAMPLE_MS = 15_000;
const sparklineSampleAt = {};
const MAX_SPARK_POINTS = 78;

const ltpListeners = new Set();
const tokenListeners = new Map();
const tokenSnapshotCache = new Map();
const prevLtpByKey = {};
const directionTimeouts = {};
let ltpEngineStarted = false;
let ltpPollId = null;
let ltpNotifyScheduled = false;
let tokenNotifyScheduled = false;
let globalNotifyTimer = null;
let ltpStoreHydrated = false;
const pendingTokenKeys = new Set();
const GLOBAL_NOTIFY_MS = 350;

/**
 * useSyncExternalStore compares snapshots with Object.is.
 * Mutating `ltpStore` in place keeps the same reference, so React would skip
 * re-renders for useLtp() consumers (portfolio list / total PnL). Bump a
 * versioned wrapper on every notify so list UIs update with ticks.
 */
let ltpStoreEpoch = 0;
let ltpStoreSnapshot = Object.freeze({ epoch: 0, store: ltpStore });

const EMPTY_TOKEN_SNAPSHOT = Object.freeze({
  ltp: null,
  bid: null,
  ask: null,
  change: null,
  changePct: null,
  direction: null,
  ohlc: null,
  sparkline: null,
});

function appendSparklineSample(key, price, force = false) {
  if (!key || price == null) return;
  const p = Number(price);
  if (!Number.isFinite(p) || p <= 0) return;
  const now = Date.now();
  const prev = ltpStore.sparkline[key];
  const arr = Array.isArray(prev) ? [...prev] : [];
  if (!force && now - (sparklineSampleAt[key] || 0) < SPARKLINE_SAMPLE_MS) {
    if (arr.length) {
      arr[arr.length - 1] = p;
      ltpStore.sparkline = { ...ltpStore.sparkline, [key]: arr };
    }
    return;
  }
  sparklineSampleAt[key] = now;
  arr.push(p);
  if (arr.length > MAX_SPARK_POINTS) arr.splice(0, arr.length - MAX_SPARK_POINTS);
  ltpStore.sparkline = { ...ltpStore.sparkline, [key]: arr };
}

function subscribeLtpStore(listener) {
  ltpListeners.add(listener);
  ensureLtpEngine();
  return () => ltpListeners.delete(listener);
}

function getLtpStoreSnapshot() {
  return ltpStoreSnapshot;
}

function notifyLtpStore() {
  if (ltpNotifyScheduled) return;
  ltpNotifyScheduled = true;
  requestAnimationFrame(() => {
    ltpNotifyScheduled = false;
    ltpStoreEpoch += 1;
    ltpStoreSnapshot = Object.freeze({ epoch: ltpStoreEpoch, store: ltpStore });
    ltpListeners.forEach((listener) => listener());
    schedulePersistQuotes(ltpStore.ltp, ltpStore.bid, ltpStore.ask);
  });
}

function scheduleGlobalNotify() {
  if (globalNotifyTimer) return;
  globalNotifyTimer = setTimeout(() => {
    globalNotifyTimer = null;
    notifyLtpStore();
  }, GLOBAL_NOTIFY_MS);
}

function getTokenSnapshot(key) {
  if (!key) return EMPTY_TOKEN_SNAPSHOT;
  const ltp = ltpStore.ltp[key] ?? null;
  const bid = ltpStore.bid[key] ?? null;
  const ask = ltpStore.ask[key] ?? null;
  const change = ltpStore.change[key] ?? null;
  const changePct = ltpStore.changePct[key] ?? null;
  const direction = ltpStore.direction[key] ?? null;
  const ohlc = ltpStore.ohlc[key] ?? null;
  const sparkline = ltpStore.sparkline[key] ?? null;

  const cached = tokenSnapshotCache.get(key);
  if (
    cached &&
    cached.ltp === ltp &&
    cached.bid === bid &&
    cached.ask === ask &&
    cached.change === change &&
    cached.changePct === changePct &&
    cached.direction === direction &&
    cached.ohlc === ohlc &&
    cached.sparkline === sparkline
  ) {
    return cached;
  }

  const snap = { ltp, bid, ask, change, changePct, direction, ohlc, sparkline };
  tokenSnapshotCache.set(key, snap);
  return snap;
}

function subscribeToken(key, listener) {
  if (!key) return () => {};
  let set = tokenListeners.get(key);
  if (!set) {
    set = new Set();
    tokenListeners.set(key, set);
  }
  set.add(listener);
  ensureLtpEngine();
  return () => {
    set.delete(listener);
    if (set.size === 0) tokenListeners.delete(key);
  };
}

function scheduleTokenNotify(key) {
  if (!key) return;
  pendingTokenKeys.add(key);
  if (tokenNotifyScheduled) return;
  tokenNotifyScheduled = true;
  requestAnimationFrame(() => {
    tokenNotifyScheduled = false;
    const keys = [...pendingTokenKeys];
    pendingTokenKeys.clear();
    for (const k of keys) {
      tokenSnapshotCache.delete(k);
      tokenListeners.get(k)?.forEach((listener) => listener());
    }
  });
}

function invalidateAllTokenSnapshots() {
  tokenSnapshotCache.clear();
  for (const listeners of tokenListeners.values()) {
    listeners.forEach((listener) => listener());
  }
}

function fetchSharedLtp() {
  fetch("/api/ltp")
    .then((r) => safeJson(r, { ltp: {}, tickServiceRunning: null, lastError: null }))
    .then((d) => {
      const raw = d?.ltp || {};
      const normalizedLtp = {};
      const normalizedBid = {};
      const normalizedAsk = {};
      const normalizedOhlc = {};
      const normalizedSpark = {};
      const nextChange = { ...ltpStore.change };
      const nextChangePct = { ...ltpStore.changePct };
      for (const [k, v] of Object.entries(raw)) {
        const key = ltpStorageKey(k);
        const lp = positivePrice(readQuoteField(v, "ltp"));
        const bp = positivePrice(v?.bid);
        const ap = positivePrice(v?.ask);
        if (lp != null) normalizedLtp[key] = lp;
        if (bp != null) normalizedBid[key] = bp;
        if (ap != null) normalizedAsk[key] = ap;
        const o = readOhlcField(v);
        if (o) normalizedOhlc[key] = o;
        if (Array.isArray(v?.sparkline) && v.sparkline.length) {
          normalizedSpark[key] = v.sparkline.map(Number).filter((n) => Number.isFinite(n) && n > 0);
        }
        const prevClose = o?.close != null && Number(o.close) > 0 ? Number(o.close) : null;
        const rawCh = v?.change != null ? Number(v.change) : NaN;
        if (lp != null && prevClose != null) {
          const dayChg = Number.isFinite(rawCh) ? rawCh : lp - prevClose;
          nextChange[key] = dayChg;
          nextChangePct[key] = (dayChg / prevClose) * 100;
        } else if (Number.isFinite(rawCh) && lp != null) {
          nextChange[key] = rawCh;
          const inferredPrev = lp - rawCh;
          if (inferredPrev > 0) nextChangePct[key] = (rawCh / inferredPrev) * 100;
        }
      }
      ltpStore.ltp = mergePositiveMap(ltpStore.ltp, normalizedLtp);
      ltpStore.bid = mergePositiveMap(ltpStore.bid, normalizedBid);
      ltpStore.ask = mergePositiveMap(ltpStore.ask, normalizedAsk);
      ltpStore.change = nextChange;
      ltpStore.changePct = nextChangePct;
      if (Object.keys(normalizedOhlc).length) {
        ltpStore.ohlc = { ...ltpStore.ohlc, ...normalizedOhlc };
      }
      if (Object.keys(normalizedSpark).length) {
        ltpStore.sparkline = { ...ltpStore.sparkline, ...normalizedSpark };
      }
      Object.assign(prevLtpByKey, normalizedLtp);
      ltpStore.tickServiceRunning = d?.tickServiceRunning ?? null;
      ltpStore.lastError = d?.lastError ?? null;
      invalidateAllTokenSnapshots();
      notifyLtpStore();
    })
    .catch(() => {});
}

function handleSharedTick(data) {
  if (data?.instrument_token == null) return;
  const rawKey = String(data.instrument_token);
  const key = ltpStorageKey(rawKey);
  const newVal = positivePrice(data.ltp ?? data.last_price);
  const newBid = positivePrice(data.bid);
  const newAsk = positivePrice(data.ask);
  if (newVal == null && newBid == null && newAsk == null) return;

  const prevVal = prevLtpByKey[key];
  let dir = null;
  const priceForDir = newVal ?? newAsk ?? newBid;
  if (prevVal != null && priceForDir != null && prevVal !== priceForDir) {
    dir = priceForDir > prevVal ? "up" : "down";
  }
  if (newVal != null) prevLtpByKey[key] = newVal;

  if (newVal != null) ltpStore.ltp = { ...ltpStore.ltp, [key]: newVal };
  if (newBid != null) ltpStore.bid = { ...ltpStore.bid, [key]: newBid };
  if (newAsk != null) ltpStore.ask = { ...ltpStore.ask, [key]: newAsk };

  const tickOhlc = readOhlcField(data);
  if (tickOhlc) ltpStore.ohlc = { ...ltpStore.ohlc, [key]: tickOhlc };
  if (newVal != null) appendSparklineSample(key, newVal);

  // Day move = LTP − previous close (Kite ohlc.close). Never use today's open.
  const prevClose =
    tickOhlc?.close != null && Number(tickOhlc.close) > 0
      ? Number(tickOhlc.close)
      : ltpStore.ohlc[key]?.close != null && Number(ltpStore.ohlc[key].close) > 0
        ? Number(ltpStore.ohlc[key].close)
        : null;
  const dayChangeRaw = data.change != null ? Number(data.change) : NaN;
  if (priceForDir != null && prevClose != null) {
    const dayChg = Number.isFinite(dayChangeRaw) ? dayChangeRaw : priceForDir - prevClose;
    ltpStore.change = { ...ltpStore.change, [key]: dayChg };
    ltpStore.changePct = {
      ...ltpStore.changePct,
      [key]: (dayChg / prevClose) * 100,
    };
  } else if (Number.isFinite(dayChangeRaw) && priceForDir != null) {
    const inferredPrev = priceForDir - dayChangeRaw;
    ltpStore.change = { ...ltpStore.change, [key]: dayChangeRaw };
    if (inferredPrev && inferredPrev !== 0) {
      ltpStore.changePct = {
        ...ltpStore.changePct,
        [key]: (dayChangeRaw / inferredPrev) * 100,
      };
    }
  }

  if (dir && priceForDir != null && prevVal != null) {
    ltpStore.direction = { ...ltpStore.direction, [key]: dir };
    if (directionTimeouts[key]) clearTimeout(directionTimeouts[key]);
    directionTimeouts[key] = setTimeout(() => {
      const next = { ...ltpStore.direction };
      delete next[key];
      ltpStore.direction = next;
      delete directionTimeouts[key];
      scheduleTokenNotify(key);
    }, FLASH_MS);
  }

  scheduleTokenNotify(key);
  scheduleGlobalNotify();
}

function hydrateLtpStoreFromSession() {
  if (typeof window === "undefined" || ltpStoreHydrated) return;
  ltpStoreHydrated = true;

  const cached = readPersistedQuotes();
  if (Object.keys(cached.ltp).length) {
    ltpStore.ltp = mergePositiveMap(cached.ltp, ltpStore.ltp);
    Object.assign(prevLtpByKey, cached.ltp);
  }
  if (Object.keys(cached.bid).length) {
    ltpStore.bid = mergePositiveMap(cached.bid, ltpStore.bid);
  }
  if (Object.keys(cached.ask).length) {
    ltpStore.ask = mergePositiveMap(cached.ask, ltpStore.ask);
  }
}

function ensureLtpEngine() {
  if (typeof window === "undefined" || ltpEngineStarted) return;
  hydrateLtpStoreFromSession();
  startLtpEngine();
}

function startLtpEngine() {
  if (typeof window === "undefined" || ltpEngineStarted) return;
  ltpEngineStarted = true;

  fetchSharedLtp();
  const socket = getSocket();
  if (!socket) return;

  const startPoll = () => {
    if (ltpPollId) return;
    ltpPollId = setInterval(fetchSharedLtp, 30000);
  };
  const stopPoll = () => {
    if (ltpPollId) {
      clearInterval(ltpPollId);
      ltpPollId = null;
    }
  };

  const onConnect = () => {
    ltpStore.connected = true;
    notifyLtpStore();
    stopPoll();
    fetchSharedLtp();
    flushLtpSubscriptions();
  };
  const onDisconnect = () => {
    ltpStore.connected = false;
    notifyLtpStore();
    startPoll();
  };

  ltpStore.connected = socket.connected;
  if (socket.connected) stopPoll();
  else startPoll();

  socket.on("connect", onConnect);
  socket.on("disconnect", onDisconnect);
  socket.on("tick", handleSharedTick);
}

/**
 * Merge stored daily OHLC (from /api/user/ohlc) into the shared store.
 * Live ticks overwrite when quote-mode OHLC arrives.
 */
export function hydrateOhlcMap(ohlcByToken) {
  if (!ohlcByToken || typeof ohlcByToken !== "object") return;
  const next = {};
  for (const [k, v] of Object.entries(ohlcByToken)) {
    const key = ltpStorageKey(k);
    if (!key || !v || typeof v !== "object") continue;
    const open = v.open != null ? Number(v.open) : null;
    const high = v.high != null ? Number(v.high) : null;
    const low = v.low != null ? Number(v.low) : null;
    const close = v.close != null ? Number(v.close) : null;
    if (open == null && high == null && low == null && close == null) continue;
    next[key] = { open, high, low, close };
    if (v.changePct != null && Number.isFinite(Number(v.changePct))) {
      ltpStore.changePct = { ...ltpStore.changePct, [key]: Number(v.changePct) };
    }
    if (v.changeAbs != null && Number.isFinite(Number(v.changeAbs))) {
      ltpStore.change = { ...ltpStore.change, [key]: Number(v.changeAbs) };
    }
  }
  if (!Object.keys(next).length) return;
  ltpStore.ohlc = { ...next, ...ltpStore.ohlc };
  for (const key of Object.keys(next)) scheduleTokenNotify(key);
  scheduleGlobalNotify();
}

export function hydrateSparklineMap(sparkByToken) {
  if (!sparkByToken || typeof sparkByToken !== "object") return;
  const next = { ...ltpStore.sparkline };
  let changed = false;
  for (const [k, v] of Object.entries(sparkByToken)) {
    const key = ltpStorageKey(k);
    if (!key || !Array.isArray(v) || !v.length) continue;
    const pts = v.map(Number).filter((n) => Number.isFinite(n) && n > 0);
    if (pts.length < 2) continue;
    // Keep denser / longer series; don't shrink a live series with a short fetch
    const existing = next[key];
    if (!existing || pts.length >= existing.length) {
      next[key] = pts;
      changed = true;
    }
  }
  if (!changed) return;
  ltpStore.sparkline = next;
  for (const key of Object.keys(next)) scheduleTokenNotify(key);
  scheduleGlobalNotify();
}

const ohlcDebounceMs = 450;
let ohlcDebounceTimer = null;
const ohlcPendingTokens = new Set();

function fetchJsonWithTimeout(url, { headers, ms = 12000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { headers, signal: ctrl.signal })
    .finally(() => clearTimeout(timer));
}

async function runFetchAndHydrateOhlc(list) {
  if (!list.length || typeof window === "undefined") return;
  const auth = localStorage.getItem("token");
  if (!auth) return;
  const qs = list.slice(0, 120).join(",");
  const kiteOnly = list.filter((t) => /^\d+$/.test(String(t))).slice(0, 12);
  const headers = { Authorization: `Bearer ${auth}` };
  await Promise.all([
    fetchJsonWithTimeout(`/api/user/ohlc?tokens=${encodeURIComponent(qs)}`, { headers })
      .then((r) => safeJson(r, { ohlc: {} }))
      .then((d) => {
        if (d?.ohlc) hydrateOhlcMap(d.ohlc);
      })
      .catch(() => {}),
    kiteOnly.length
      ? fetchJsonWithTimeout(
          `/api/user/sparkline?tokens=${encodeURIComponent(kiteOnly.join(","))}&fill=1`,
          { headers, ms: 9000 }
        )
          .then((r) => safeJson(r, { sparklines: {} }))
          .then((d) => {
            if (d?.sparklines) hydrateSparklineMap(d.sparklines);
          })
          .catch(() => {})
      : Promise.resolve(),
  ]);
}

/** Fetch + hydrate OHLC for Kite + crypto + international tokens (debounced). */
export function fetchAndHydrateOhlc(tokens) {
  const list = normalizeTokenList(tokens);
  if (!list.length || typeof window === "undefined") return Promise.resolve();
  for (const t of list) ohlcPendingTokens.add(t);
  if (ohlcDebounceTimer) clearTimeout(ohlcDebounceTimer);
  return new Promise((resolve) => {
    ohlcDebounceTimer = setTimeout(() => {
      ohlcDebounceTimer = null;
      const batch = [...ohlcPendingTokens];
      ohlcPendingTokens.clear();
      runFetchAndHydrateOhlc(batch).then(resolve).catch(() => resolve());
    }, ohlcDebounceMs);
  });
}

/** Start LTP fetch + socket as soon as any dashboard mounts (even before token list loads). */
export function useLtpBootstrap() {
  useEffect(() => {
    ensureLtpEngine();
  }, []);
}

if (typeof window !== "undefined") {
  hydrateLtpStoreFromSession();
}

export function useLtpToken(token) {
  const key = ltpStorageKey(token);
  return useSyncExternalStore(
    (listener) => subscribeToken(key, listener),
    () => getTokenSnapshot(key),
    () => EMPTY_TOKEN_SNAPSHOT
  );
}

export function useLtp() {
  const snap = useSyncExternalStore(subscribeLtpStore, getLtpStoreSnapshot, getLtpStoreSnapshot);
  const { ltp, bid, ask, direction, change, changePct, ohlc, connected, tickServiceRunning, lastError } = snap.store;

  const getLtp = useCallback(
    (token) => {
      const key = ltpStorageKey(token);
      if (!key) return null;
      return ltp[key] ?? null;
    },
    [ltp]
  );

  const getBid = useCallback(
    (token) => {
      const key = ltpStorageKey(token);
      if (!key) return null;
      return bid[key] ?? null;
    },
    [bid]
  );

  const getAsk = useCallback(
    (token) => {
      const key = ltpStorageKey(token);
      if (!key) return null;
      return ask[key] ?? null;
    },
    [ask]
  );

  const getMarketPrice = useCallback(
    (token, side) => marketPriceFromMaps(ltp, bid, ask, token, side),
    [ltp, bid, ask]
  );

  const getDirection = useCallback(
    (token) => {
      const key = ltpStorageKey(token);
      if (!key) return null;
      return direction[key] ?? null;
    },
    [direction]
  );

  const getChange = useCallback(
    (token) => {
      const key = ltpStorageKey(token);
      if (!key) return null;
      return change[key] ?? null;
    },
    [change]
  );

  const getChangePct = useCallback(
    (token) => {
      const key = ltpStorageKey(token);
      if (!key) return null;
      return changePct[key] ?? null;
    },
    [changePct]
  );

  const getOhlc = useCallback(
    (token) => {
      const key = ltpStorageKey(token);
      if (!key) return null;
      return ohlc[key] ?? null;
    },
    [ohlc]
  );

  return {
    ltp,
    bid,
    ask,
    ohlc,
    getLtp,
    getBid,
    getAsk,
    getMarketPrice,
    getDirection,
    getChange,
    getChangePct,
    getOhlc,
    connected,
    tickServiceRunning,
    lastError,
  };
}

/**
 * Chart candle aggregator — builds live OHLC bars from ticks, broadcasts via Socket.IO.
 * One pipeline per token+interval; shared across all chart viewers.
 */
import { getBarTimeSeconds, INTERVAL_MINUTES } from './lib/chartIntervals.js';

const GRACE_MS = 30_000;

/** token → viewer count (any interval) */
const tokenViewerCount = new Map();
/** token → Set<intervalKey> */
const tokenIntervals = new Map();
/** `${token}:${interval}` → forming bar */
const formingBars = new Map();
/** `${token}:${interval}` → viewer count */
const intervalViewerCount = new Map();

/** token → timeout id for LTP downgrade */
const ltpGraceTimers = new Map();

let io = null;
let setTokenModeFn = null;

export function initChartEngine(socketIo, setTokenMode) {
  io = socketIo;
  setTokenModeFn = setTokenMode;
}

function roomName(token, interval) {
  return `chart:${token}:${interval}`;
}

function barKey(token, interval) {
  return `${token}:${interval}`;
}

function requestFullMode(_token) {
  /* Charts and quotes use LTP mode only — no full-depth upgrade. */
}

function scheduleFullMode(token) {
  if (ltpGraceTimers.has(token)) clearTimeout(ltpGraceTimers.get(token));
  const timer = setTimeout(() => {
    ltpGraceTimers.delete(token);
    if ((tokenViewerCount.get(token) || 0) <= 0) {
      tokenIntervals.delete(token);
      for (const key of [...formingBars.keys()]) {
        if (key.startsWith(`${token}:`)) formingBars.delete(key);
      }
      for (const key of [...intervalViewerCount.keys()]) {
        if (key.startsWith(`${token}:`)) intervalViewerCount.delete(key);
      }
    }
  }, GRACE_MS);
  ltpGraceTimers.set(token, timer);
}

export function subscribeChart(socket, { token, interval }) {
  if (!io || !token || !interval) return { ok: false, error: 'Invalid subscription' };

  const t = Number(token);
  const room = roomName(t, interval);
  if (!socket.data.chartSubs) socket.data.chartSubs = [];
  const exists = socket.data.chartSubs.some((s) => s.token === t && s.interval === interval);

  if (!exists) {
    socket.join(room);
    socket.data.chartSubs.push({ token: t, interval });

    if (!tokenIntervals.has(t)) tokenIntervals.set(t, new Set());
    tokenIntervals.get(t).add(interval);

    const ik = barKey(t, interval);
    intervalViewerCount.set(ik, (intervalViewerCount.get(ik) || 0) + 1);

    const viewers = (tokenViewerCount.get(t) || 0) + 1;
    tokenViewerCount.set(t, viewers);
    if (viewers === 1) requestFullMode(t);
  } else {
    socket.join(room);
  }

  const forming = formingBars.get(barKey(t, interval));
  if (forming) {
    socket.emit('chart_bar', { token: t, interval, bar: forming, isForming: true });
  }

  return { ok: true };
}

export function unsubscribeChart(socket, { token, interval }) {
  const t = Number(token);
  const had = socket.data.chartSubs?.some((s) => s.token === t && s.interval === interval);
  if (!had) return;

  socket.leave(roomName(t, interval));
  socket.data.chartSubs = socket.data.chartSubs.filter(
    (s) => !(s.token === t && s.interval === interval)
  );

  const stillHasToken = socket.data.chartSubs.some((s) => s.token === t);
  if (!stillHasToken) {
    const remaining = (tokenViewerCount.get(t) || 0) - 1;
    if (remaining <= 0) {
      tokenViewerCount.delete(t);
      scheduleFullMode(t);
    } else {
      tokenViewerCount.set(t, remaining);
    }
  }

  const ik = barKey(t, interval);
  const ivRemaining = (intervalViewerCount.get(ik) || 1) - 1;
  if (ivRemaining <= 0) {
    intervalViewerCount.delete(ik);
    formingBars.delete(ik);
    const intervals = tokenIntervals.get(t);
    if (intervals) {
      intervals.delete(interval);
      if (intervals.size === 0) tokenIntervals.delete(t);
    }
  } else {
    intervalViewerCount.set(ik, ivRemaining);
  }
}

export function unsubscribeAllForSocket(socket) {
  const subs = socket.data.chartSubs || [];
  for (const { token, interval } of [...subs]) {
    unsubscribeChart(socket, { token, interval });
  }
  socket.data.chartSubs = [];
}

export function processTickForCharts(tick) {
  if (!io) return;
  const token = Number(tick.instrument_token);
  const price = Number(tick.last_price);
  if (!token || !price || isNaN(price)) return;

  const intervals = tokenIntervals.get(token);
  if (!intervals || intervals.size === 0) return;

  const tsMs = tick.last_trade_time
    ? new Date(tick.last_trade_time).getTime()
    : Date.now();

  for (const interval of intervals) {
    const bucketTime = getBarTimeSeconds(tsMs, interval);
    const key = barKey(token, interval);
    let bar = formingBars.get(key);

    if (!bar || bar.time !== bucketTime) {
      bar = {
        time: bucketTime,
        open: price,
        high: price,
        low: price,
        close: price,
      };
      formingBars.set(key, bar);
    } else {
      bar.high = Math.max(bar.high, price);
      bar.low = Math.min(bar.low, price);
      bar.close = price;
    }

    io.to(roomName(token, interval)).emit('chart_bar', {
      token,
      interval,
      bar: { ...bar },
      isForming: true,
    });
  }
}

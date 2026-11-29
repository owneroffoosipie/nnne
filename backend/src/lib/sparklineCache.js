/**
 * Intraday sparkline series (real closes) — live tick samples + optional 5m history fill.
 */
import { createKiteClient } from './kiteClient.js';
import { enqueueChartHistory } from './chartHistoryQueue.js';

const MAX_POINTS = 78; // ~market day at 5m, or dense live samples
const SAMPLE_MS = 20_000;
const HISTORY_TTL_MS = 5 * 60_000;

/** Skip Kite history fills briefly after auth/config failures (avoids hung requests). */
let kiteHistorySkipUntil = 0;
const KITE_HISTORY_SKIP_MS = 5 * 60_000;

/** token → { points: number[], lastSampleAt, historyAt } */
const seriesMap = new Map();

function todayIst() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function ensureEntry(token) {
  const key = String(token);
  let e = seriesMap.get(key);
  if (!e) {
    e = { points: [], lastSampleAt: 0, historyAt: 0, tradeDate: todayIst() };
    seriesMap.set(key, e);
  } else if (e.tradeDate !== todayIst()) {
    e.points = [];
    e.lastSampleAt = 0;
    e.historyAt = 0;
    e.tradeDate = todayIst();
  }
  return e;
}

/** Append live LTP (throttled). Returns true if series changed. */
export function sampleSparklinePoint(token, price) {
  const p = Number(price);
  if (!token || !Number.isFinite(p) || p <= 0) return false;
  const e = ensureEntry(token);
  const now = Date.now();
  if (now - e.lastSampleAt < SAMPLE_MS) {
    // Still update the last point so the tip tracks live price
    if (e.points.length) {
      e.points[e.points.length - 1] = p;
      return true;
    }
    return false;
  }
  e.lastSampleAt = now;
  e.points.push(p);
  if (e.points.length > MAX_POINTS) e.points.splice(0, e.points.length - MAX_POINTS);
  return true;
}

export function getSparklinePoints(token) {
  const e = seriesMap.get(String(token));
  return e?.points?.length ? [...e.points] : [];
}

export function getSparklinesForTokens(tokens = []) {
  const out = {};
  for (const t of tokens) {
    const pts = getSparklinePoints(t);
    if (pts.length) out[String(t)] = pts;
  }
  return out;
}

export function clearSparklineCache() {
  seriesMap.clear();
}

/**
 * Fill missing series from Kite 5-minute day candles (rate-limited / cached).
 */
export async function hydrateSparklinesFromHistory(tokens = [], { maxTokens = 12, maxWallMs = 6000 } = {}) {
  const cap = Math.max(1, Math.min(24, Math.floor(Number(maxTokens) || 12)));
  const wallMs = Math.max(1500, Math.min(15000, Math.floor(Number(maxWallMs) || 6000)));
  const deadline = Date.now() + wallMs;

  const need = [...new Set(tokens.map((t) => String(t).trim()).filter(Boolean))]
    .filter((t) => {
      const e = seriesMap.get(t);
      if (!e || e.points.length < 4) return true;
      return Date.now() - (e.historyAt || 0) > HISTORY_TTL_MS && e.points.length < 12;
    })
    .slice(0, cap);

  if (!need.length) return getSparklinesForTokens(tokens);
  if (Date.now() < kiteHistorySkipUntil) return getSparklinesForTokens(tokens);

  let kite;
  try {
    kite = await createKiteClient();
  } catch {
    kiteHistorySkipUntil = Date.now() + KITE_HISTORY_SKIP_MS;
    return getSparklinesForTokens(tokens);
  }

  const today = todayIst();
  const fromStr = `${today} 09:00:00`;
  const toStr = `${today} 23:59:59`;

  for (const token of need) {
    if (Date.now() >= deadline) break;
    try {
      const raw = await enqueueChartHistory(() =>
        kite.getHistoricalData(Number(token) || token, '5minute', fromStr, toStr)
      );
      const closes = (raw || [])
        .map((b) => Number(b?.close))
        .filter((n) => Number.isFinite(n) && n > 0);
      if (!closes.length) continue;
      const e = ensureEntry(token);
      // Prefer denser live tip: keep history body, append latest live if present
      const liveTip = e.points.length ? e.points[e.points.length - 1] : null;
      e.points = closes.slice(-MAX_POINTS);
      if (liveTip != null) {
        const last = e.points[e.points.length - 1];
        if (last == null || Math.abs(last - liveTip) > 1e-9) e.points.push(liveTip);
        if (e.points.length > MAX_POINTS) e.points.splice(0, e.points.length - MAX_POINTS);
      }
      e.historyAt = Date.now();
    } catch {
      /* skip token */
    }
  }

  return getSparklinesForTokens(tokens);
}

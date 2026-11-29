/**
 * Sync / persist daily OHLC (prev close + today's O/H/L) for Kite instruments.
 * Stored once per token/day; live LTP from websocket drives day change + sparkline.
 */
import { query } from '../db/index.js';
import { createKiteClient } from './kiteClient.js';
import { enqueueChartHistory } from './chartHistoryQueue.js';
/** Avoid circular import with tickEngine (which imports persistTickOhlc). */
async function loadLiveLtpMap() {
  const { getAllLtp } = await import('../tickEngine.js');
  return getAllLtp() || {};
}

function todayIst() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function num(v) {
  const n = v != null ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/**
 * @param {object[]} rows
 * @param {string} tradeDate
 * @param {{ merge?: boolean }} opts  merge=true keeps existing non-null cols (live ticks);
 *   merge=false overwrites so a fresh Sync cannot keep stale values.
 */
export async function upsertDailyOhlc(rows, tradeDate = todayIst(), opts = {}) {
  if (!rows?.length) return 0;
  const merge = opts.merge === true;
  let n = 0;
  for (const r of rows) {
    const token = String(r.instrument_token || r.instrumentToken || '').trim();
    if (!token) continue;
    const open = num(r.open ?? r.open_price);
    const high = num(r.high ?? r.high_price);
    const low = num(r.low ?? r.low_price);
    // Kite quote OHLC.close = previous trading day's close (baseline for day P&L)
    const close = num(r.close ?? r.close_price);
    const last = num(r.last_price ?? r.ltp ?? r.last);
    let changeAbs = num(r.change ?? r.change_abs);
    // Day move = today's LTP − yesterday's close (e.g. 25500 − 25000 = +500)
    if (changeAbs == null && last != null && close != null) {
      changeAbs = last - close;
    }
    let changePct = num(r.change_pct);
    if (changePct == null && last != null && close != null && close !== 0) {
      changePct = ((last - close) / close) * 100;
    }
    const updateSql = merge
      ? `open_price = COALESCE(VALUES(open_price), open_price),
         high_price = COALESCE(VALUES(high_price), high_price),
         low_price = COALESCE(VALUES(low_price), low_price),
         close_price = COALESCE(VALUES(close_price), close_price),
         last_price = COALESCE(VALUES(last_price), last_price),
         change_abs = COALESCE(VALUES(change_abs), change_abs),
         change_pct = COALESCE(VALUES(change_pct), change_pct),
         source = VALUES(source),
         synced_at = CURRENT_TIMESTAMP`
      : `open_price = VALUES(open_price),
         high_price = VALUES(high_price),
         low_price = VALUES(low_price),
         close_price = VALUES(close_price),
         last_price = VALUES(last_price),
         change_abs = VALUES(change_abs),
         change_pct = VALUES(change_pct),
         source = VALUES(source),
         synced_at = CURRENT_TIMESTAMP`;
    await query(
      `INSERT INTO instrument_daily_ohlc
         (instrument_token, trade_date, open_price, high_price, low_price, close_price,
          last_price, change_abs, change_pct, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE ${updateSql}`,
      [
        token,
        tradeDate,
        open,
        high,
        low,
        close,
        last,
        changeAbs,
        changePct != null ? Math.round(changePct * 1e6) / 1e6 : null,
        r.source || 'kite',
      ]
    );
    n += 1;
  }
  return n;
}

/** Drop older trade dates + wipe today's rows before a full Sync. */
export async function clearOhlcForFreshSync(tradeDate = todayIst()) {
  await query(`DELETE FROM instrument_daily_ohlc WHERE trade_date < ?`, [tradeDate]);
  await query(`DELETE FROM instrument_daily_ohlc WHERE trade_date = ?`, [tradeDate]);
}

/** Collect active Kite instrument tokens from stocks + index/option parents + strikes. */
export async function collectKiteTokens() {
  const tokens = new Set();
  const stockRows = await query(
    `SELECT instrument_token FROM instruments WHERE is_active = 1 AND instrument_token IS NOT NULL AND instrument_token <> ''`
  );
  for (const r of stockRows || []) tokens.add(String(r.instrument_token).trim());

  const optRows = await query(
    `SELECT instrument_token FROM option_instruments WHERE is_active = 1 AND instrument_token IS NOT NULL AND instrument_token <> ''`
  );
  for (const r of optRows || []) tokens.add(String(r.instrument_token).trim());

  const strikeRows = await query(
    `SELECT ce_token, pe_token FROM option_instrument_strikes
     WHERE (ce_token IS NOT NULL AND ce_token <> '') OR (pe_token IS NOT NULL AND pe_token <> '')`
  );
  for (const r of strikeRows || []) {
    if (r.ce_token) tokens.add(String(r.ce_token).trim());
    if (r.pe_token) tokens.add(String(r.pe_token).trim());
  }

  const futRows = await query(
    `SELECT e.future_token AS futureToken
     FROM option_instrument_expires e
     JOIN option_instruments o ON o.id = e.option_instrument_id
     WHERE o.is_active = 1
       AND e.future_token IS NOT NULL AND e.future_token <> ''`
  );
  for (const r of futRows || []) {
    if (r.futureToken) tokens.add(String(r.futureToken).trim());
  }

  return [...tokens].filter(Boolean);
}

function ohlcFromTickEntry(token, data) {
  const o = data?.ohlc;
  if (!o || typeof o !== "object") return null;
  return {
    instrument_token: String(token),
    open: o.open,
    high: o.high,
    low: o.low,
    close: o.close,
    last_price: data.last_price ?? data.ltp,
    change: data.change,
    source: 'tick',
  };
}

async function fetchDayOhlcFromHistory(kite, token) {
  const today = todayIst();
  // Pull last ~5 calendar days of day candles; last complete close = prev close.
  const from = new Date();
  from.setDate(from.getDate() - 7);
  const fromStr = from.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const toStr = today;
  const raw = await enqueueChartHistory(() =>
    kite.getHistoricalData(Number(token) || token, 'day', `${fromStr} 00:00:00`, `${toStr} 23:59:59`)
  );
  const bars = (raw || []).filter((b) => b && b.open != null);
  if (!bars.length) return null;
  const last = bars[bars.length - 1];
  const prev = bars.length > 1 ? bars[bars.length - 2] : null;
  const lastDate = String(last.date || last.time || '').slice(0, 10);
  const isToday = lastDate === today;
  const todayBar = isToday ? last : null;
  const prevClose = isToday ? (prev?.close ?? null) : (last?.close ?? null);
  return {
    instrument_token: String(token),
    open: todayBar?.open ?? null,
    high: todayBar?.high ?? null,
    low: todayBar?.low ?? null,
    close: prevClose,
    last_price: todayBar?.close ?? prevClose,
    source: 'historical',
  };
}

/**
 * Sync OHLC into DB.
 * 1) Snapshot from live tick cache (instant)
 * 2) Fill gaps via Kite day historical (rate-limited)
 */
export async function syncDailyOhlc({ includeHistorical = true, maxHistorical = 400 } = {}) {
  const tradeDate = todayIst();
  // Fresh sync: remove older dates + today's stale rows, then rewrite.
  await clearOhlcForFreshSync(tradeDate);
  try {
    const { clearSparklineCache } = await import('./sparklineCache.js');
    clearSparklineCache();
  } catch {
    /* optional */
  }

  const tokens = await collectKiteTokens();
  const live = await loadLiveLtpMap();
  const fromTicks = [];
  const missing = [];

  for (const token of tokens) {
    const data = live[token] || live[Number(token)] || live[String(token)];
    const row = ohlcFromTickEntry(token, data);
    // Need prev close (ohlc.close) for day change; open alone is not enough.
    if (row && row.close != null) fromTicks.push(row);
    else missing.push(token);
  }

  let savedTicks = await upsertDailyOhlc(fromTicks, tradeDate, { merge: false });
  let savedHist = 0;
  const errors = [];

  if (includeHistorical && missing.length) {
    let kite;
    try {
      kite = await createKiteClient();
    } catch (err) {
      return {
        ok: false,
        tradeDate,
        tokenCount: tokens.length,
        fromTicks: savedTicks,
        fromHistorical: 0,
        missing: missing.length,
        error: err.message || 'Kite credentials missing',
      };
    }
    const slice = missing.slice(0, maxHistorical);
    for (const token of slice) {
      try {
        const row = await fetchDayOhlcFromHistory(kite, token);
        if (row && row.close != null) {
          // Prefer live LTP for change when available
          const liveRow = live[token] || live[Number(token)] || live[String(token)];
          if (liveRow?.ltp != null || liveRow?.last_price != null) {
            row.last_price = liveRow.last_price ?? liveRow.ltp;
            row.change = row.last_price - row.close;
          }
          await upsertDailyOhlc([row], tradeDate, { merge: false });
          savedHist += 1;
        }
      } catch (err) {
        if (errors.length < 8) errors.push({ token, error: err.message || String(err) });
      }
    }
  }

  const countRows = await query(
    `SELECT COUNT(*) AS n FROM instrument_daily_ohlc WHERE trade_date = ?`,
    [tradeDate]
  );

  return {
    ok: true,
    tradeDate,
    tokenCount: tokens.length,
    fromTicks: savedTicks,
    fromHistorical: savedHist,
    missingAfterTicks: missing.length,
    storedToday: Number(countRows?.[0]?.n) || 0,
    errors,
  };
}

async function fillCryptoOhlcFromBinance(missingCryptoKeys, out) {
  if (!missingCryptoKeys.length) return;
  try {
    const baseRows = await query(
      "SELECT `value` FROM app_settings WHERE `key` = 'binance_rest_base_url' LIMIT 1"
    ).catch(() => []);
    const base = String(baseRows[0]?.value || 'https://api.binance.com').trim().replace(/\/$/, '') ||
      'https://api.binance.com';
    const symbols = missingCryptoKeys.map((k) => k.slice(7).toUpperCase()).filter(Boolean);
    if (!symbols.length) return;
    // Batch via exchange symbols query — Binance allows symbols= JSON array
    const url = `${base}/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(symbols))}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (!res?.ok) {
      // Fallback one-by-one for first few
      for (const sym of symbols.slice(0, 12)) {
        const r = await fetch(`${base}/api/v3/ticker/24hr?symbol=${encodeURIComponent(sym)}`, {
          signal: AbortSignal.timeout(5000),
        }).catch(() => null);
        if (!r?.ok) continue;
        const t = await r.json().catch(() => null);
        if (!t) continue;
        applyBinanceTicker(out, sym, t);
      }
      return;
    }
    const arr = await res.json().catch(() => []);
    for (const t of arr || []) {
      applyBinanceTicker(out, t.symbol, t);
    }
  } catch {
    /* ignore network */
  }
}

function applyBinanceTicker(out, symbol, t) {
  const sym = String(symbol || t?.symbol || '').toUpperCase();
  if (!sym) return;
  const last = num(t.lastPrice ?? t.c);
  const open = num(t.openPrice ?? t.o);
  const high = num(t.highPrice ?? t.h);
  const low = num(t.lowPrice ?? t.l);
  if (last == null || open == null) return;
  const changeAbs = last - open;
  const changePct = open !== 0 ? (changeAbs / open) * 100 : null;
  const key = `crypto:${sym}`;
  out[key] = {
    open,
    high,
    low,
    close: open, // 24h open as day-move baseline
    last,
    changeAbs,
    changePct,
    syncedAt: new Date().toISOString(),
  };
  // Persist for next hydrate
  upsertDailyOhlc(
    [
      {
        instrument_token: key,
        open,
        high,
        low,
        close: open,
        last_price: last,
        change: changeAbs,
        change_pct: changePct,
        source: 'binance',
      },
    ],
    todayIst(),
    { merge: false }
  ).catch(() => {});
}

export async function getOhlcForTokens(tokens = [], tradeDate = todayIst()) {
  const list = [...new Set((tokens || []).map((t) => String(t).trim()).filter(Boolean))];
  if (!list.length) return {};
  const placeholders = list.map(() => '?').join(',');
  const rows = await query(
    `SELECT instrument_token AS token, open_price AS open, high_price AS high,
            low_price AS low, close_price AS close, last_price AS last,
            change_abs AS changeAbs, change_pct AS changePct, synced_at AS syncedAt
     FROM instrument_daily_ohlc
     WHERE trade_date = ? AND instrument_token IN (${placeholders})`,
    [tradeDate, ...list]
  );
  const out = {};
  for (const r of rows || []) {
    out[String(r.token)] = {
      open: r.open != null ? Number(r.open) : null,
      high: r.high != null ? Number(r.high) : null,
      low: r.low != null ? Number(r.low) : null,
      close: r.close != null ? Number(r.close) : null,
      last: r.last != null ? Number(r.last) : null,
      changeAbs: r.changeAbs != null ? Number(r.changeAbs) : null,
      changePct: r.changePct != null ? Number(r.changePct) : null,
      syncedAt: r.syncedAt,
    };
  }

  const missingCrypto = list.filter((t) => t.startsWith('crypto:') && !out[t]);
  if (missingCrypto.length) {
    await fillCryptoOhlcFromBinance(missingCrypto, out);
  }

  await fillOhlcFromLiveTickCaches(list, out);
  return out;
}

/** Backfill day-change baselines from in-memory tick caches (Kite + LSE + crypto). */
async function fillOhlcFromLiveTickCaches(tokens, out) {
  let kiteLive = {};
  let intlLive = {};
  let cryptoLive = {};
  try {
    const { getAllLtp } = await import('../tickEngine.js');
    kiteLive = getAllLtp() || {};
  } catch {
    /* optional */
  }
  try {
    const { getAllInternationalLtp } = await import('../lseTickEngine.js');
    intlLive = getAllInternationalLtp() || {};
  } catch {
    /* optional */
  }
  try {
    const { getAllCryptoLtp } = await import('../cryptoTickEngine.js');
    cryptoLive = getAllCryptoLtp() || {};
  } catch {
    /* optional */
  }

  const applyQuote = (tokenKey, q) => {
    if (!tokenKey || out[tokenKey] || !q || typeof q !== 'object') return;
    const o = q.ohlc;
    const ltp = num(q.ltp ?? q.last_price);
    const close = o?.close != null ? num(o.close) : null;
    if (ltp == null) return;
    let changeAbs = num(q.change);
    let changePct = null;
    if (close != null) {
      if (changeAbs == null) changeAbs = ltp - close;
      if (close !== 0) changePct = (changeAbs / close) * 100;
    }
    out[tokenKey] = {
      open: o?.open != null ? num(o.open) : null,
      high: o?.high != null ? num(o.high) : null,
      low: o?.low != null ? num(o.low) : null,
      close,
      last: ltp,
      changeAbs,
      changePct,
      syncedAt: null,
      source: 'live',
    };
  };

  for (const raw of tokens) {
    const t = String(raw).trim();
    if (!t || out[t]) continue;
    if (/^(forex|comex|indices|stocks):/i.test(t)) {
      applyQuote(t.toLowerCase(), intlLive[t] || intlLive[t.toLowerCase()]);
      continue;
    }
    if (/^crypto:/i.test(t)) {
      const sym = t.slice(t.indexOf(':') + 1).toUpperCase();
      const key = `crypto:${sym}`;
      applyQuote(key, cryptoLive[key] || cryptoLive[sym] || cryptoLive[t]);
      continue;
    }
    applyQuote(t, kiteLive[t] || kiteLive[Number(t)] || kiteLive[String(t)]);
  }
}

/** Persist OHLC from a live tick (best-effort, non-blocking caller). */
export async function persistTickOhlc(token, ohlc, lastPrice, change) {
  if (!token || !ohlc) return;
  try {
    const close = num(ohlc.close);
    const last = num(lastPrice);
    let changeAbs = num(change);
    if (changeAbs == null && last != null && close != null) changeAbs = last - close;
    await upsertDailyOhlc(
      [
        {
          instrument_token: String(token),
          open: ohlc.open,
          high: ohlc.high,
          low: ohlc.low,
          close: ohlc.close,
          last_price: lastPrice,
          change: changeAbs,
          source: 'tick',
        },
      ],
      todayIst(),
      { merge: true }
    );
  } catch {
    /* ignore */
  }
}

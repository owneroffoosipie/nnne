import { query } from '../db/index.js';
import { getLseSettings } from './lseSettings.js';
import { compactTicker, resolveWsSymbol } from './lseSymbolMap.js';
import { pushServiceLog } from './serviceLogBuffer.js';

const VAULT_BASE = 'https://api.londonstrategicedge.com/vault/candles';
const BOOTSTRAP_CONCURRENCY = 1;
const VAULT_REQUEST_GAP_MS = 450;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function dateOnly(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

function tokenFor(market, symbol) {
  const sym = String(symbol || '').trim().replace(/\//g, '').toUpperCase();
  const m = market || 'forex';
  return sym ? `${m}:${sym}`.toLowerCase() : '';
}

async function loadActiveInstruments() {
  const instruments = [];
  const tables = [
    { market: 'forex', table: 'forex_instruments' },
    { market: 'comex', table: 'comex_instruments' },
    { market: 'indices', table: 'indices_instruments' },
    { market: 'stocks', table: 'us_stocks_instruments' },
  ];
  for (const { market, table } of tables) {
    const rows = await query(
      `SELECT symbol FROM ${table} WHERE is_active = 1 ORDER BY sort_order ASC`
    ).catch(() => []);
    for (const r of rows || []) {
      const sym = String(r.symbol || '').trim();
      if (sym) instruments.push({ market, symbol: sym });
    }
  }
  return instruments;
}

async function fetchLastClose(apiKey, wsSymbol) {
  const start = dateOnly(new Date(Date.now() - 5 * 86400000));
  const end = dateOnly(new Date());
  const params = new URLSearchParams({
    symbol: wsSymbol,
    timeframe: '1h',
    start,
    end,
    order: 'desc',
    limit: '1',
  });

  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) await sleep(2000 * attempt);
    const res = await fetch(`${VAULT_BASE}?${params}`, {
      headers: { 'X-API-Key': apiKey },
      signal: AbortSignal.timeout(20000),
    });
    if (res.status === 429) continue;
    if (!res.ok) return null;
    const rows = await res.json().catch(() => null);
    const row = Array.isArray(rows) ? rows[0] : null;
    const close = row?.close != null ? Number(row.close) : null;
    return Number.isFinite(close) && close > 0 ? close : null;
  }
  return null;
}

/**
 * Fill missing international LTP from LSE vault (last hourly close).
 * Used when live ticks are unavailable (weekends / after restart).
 */
export async function bootstrapMissingInternationalLtp(hasPriceFn) {
  const settings = await getLseSettings();
  if (!settings.enabled || !settings.apiKeys.length) return { filled: 0, entries: [] };

  const instruments = await loadActiveInstruments();
  const missing = instruments.filter((inst) => {
    const token = tokenFor(inst.market, inst.symbol);
    return token && !hasPriceFn(token);
  });
  if (!missing.length) return { filled: 0, entries: [] };

  pushServiceLog(
    'lse',
    'info',
    `Bootstrapping ${missing.length} international price(s) from LSE vault (markets closed / no cache)`
  );

  const apiKey = settings.apiKeys[0];
  const entries = [];
  let idx = 0;

  async function worker() {
    while (idx < missing.length) {
      const i = idx++;
      const inst = missing[i];
      const userTicker = compactTicker(inst.symbol);
      const wsSymbol = resolveWsSymbol(userTicker, []);
      if (!wsSymbol) continue;

      const close = await fetchLastClose(apiKey, wsSymbol).catch(() => null);
      await sleep(VAULT_REQUEST_GAP_MS);
      if (!close) continue;

      entries.push({
        instrument_token: tokenFor(inst.market, inst.symbol),
        market: inst.market,
        symbol: inst.symbol,
        last_price: close,
        bid: null,
        ask: null,
        vault: true,
      });
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(BOOTSTRAP_CONCURRENCY, missing.length) }, () => worker())
  );

  if (entries.length > 0) {
    pushServiceLog('lse', 'info', `Loaded ${entries.length} international price(s) from LSE vault`);
  }
  return { filled: entries.length, entries };
}

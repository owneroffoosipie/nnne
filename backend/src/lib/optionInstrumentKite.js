/**
 * Shared Kite instruments CSV helpers for option/future expiry + strike token sync.
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { query } from '../db/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KITE_CACHE_DIR = path.resolve(__dirname, '../../../uploads/kite_cache');
const KITE_INSTRUMENTS_FILE = path.join(KITE_CACHE_DIR, 'instruments.csv');
fs.mkdirSync(KITE_CACHE_DIR, { recursive: true });

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export function getTradingsymbolPrefixes(kiteSearchName, fallbackName) {
  const raw = (kiteSearchName || fallbackName || '').trim().toUpperCase();
  if (!raw) return [];
  const normalized = raw.replace(/\s+/g, ' ');
  const map = {
    'NIFTY 50': ['NIFTY'],
    NIFTY: ['NIFTY'],
    'NIFTY BANK': ['BANKNIFTY'],
    'BANK NIFTY': ['BANKNIFTY'],
    BANKNIFTY: ['BANKNIFTY'],
    'FIN NIFTY': ['FINNIFTY'],
    FINNIFTY: ['FINNIFTY'],
    'MIDCP NIFTY': ['MIDCPNIFTY'],
    MIDCPNIFTY: ['MIDCPNIFTY'],
    SENSEX: ['SENSEX'],
    BANKEX: ['BANKEX'],
  };
  if (map[normalized]) return map[normalized];
  return [raw.replace(/\s/g, '')];
}

export function toDateOnly(v) {
  if (!v) return v;
  const d = v instanceof Date ? v : new Date(String(v).split('T')[0]);
  return isNaN(d.getTime())
    ? String(v).split('T')[0] || v
    : d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export function todayIstDateOnly() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export function parseNum(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = parseFloat(v);
  return isNaN(n) ? null : n;
}

export async function loadKiteCredentials() {
  const settingsRows = await query(
    `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN ('kite_api_key', 'kite_access_token')`
  );
  const settings = {};
  settingsRows.forEach(({ key, value }) => {
    settings[key] = value ?? '';
  });
  const apiKey = (settings.kite_api_key || '').trim();
  const accessToken = (settings.kite_access_token || '').trim();
  if (!apiKey || !accessToken) {
    throw Object.assign(
      new Error('Kite API credentials not configured. Add kite_api_key and kite_access_token in Settings.'),
      { status: 400 }
    );
  }
  return { apiKey, accessToken };
}

/**
 * @param {{ forceRefresh?: boolean }} [opts]
 */
export async function loadKiteInstrumentsCsv(opts = {}) {
  const forceRefresh = !!opts.forceRefresh;
  const { apiKey, accessToken } = await loadKiteCredentials();
  const now = Date.now();
  const stat = fs.existsSync(KITE_INSTRUMENTS_FILE) ? fs.statSync(KITE_INSTRUMENTS_FILE) : null;
  const useCache = !forceRefresh && stat && now - stat.mtimeMs < ONE_DAY_MS;
  if (useCache) {
    return { csvText: fs.readFileSync(KITE_INSTRUMENTS_FILE, 'utf8'), fromCache: true };
  }
  const resp = await fetch('https://api.kite.trade/instruments', {
    headers: {
      'X-Kite-Version': '3',
      Authorization: `token ${apiKey}:${accessToken}`,
    },
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw Object.assign(new Error(`Kite API error: ${resp.status} ${errText.slice(0, 200)}`), {
      status: resp.status,
    });
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  const isGzip = buf[0] === 0x1f && buf[1] === 0x8b;
  const csvText = isGzip ? zlib.gunzipSync(buf).toString('utf8') : buf.toString('utf8');
  fs.writeFileSync(KITE_INSTRUMENTS_FILE, csvText, 'utf8');
  return { csvText, fromCache: false };
}

export function parseKiteCsv(csvText) {
  const lines = csvText.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) throw Object.assign(new Error('Invalid instruments CSV'), { status: 500 });
  const header = lines[0].split(',');
  const idx = (name) => header.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
  const columns = {
    token: idx('instrument_token'),
    symbol: idx('tradingsymbol'),
    expiry: idx('expiry'),
    strike: idx('strike'),
    type: idx('instrument_type'),
    exchange: idx('exchange'),
  };
  if (columns.token < 0 || columns.symbol < 0 || columns.expiry < 0 || columns.strike < 0 || columns.type < 0) {
    throw Object.assign(new Error('Unexpected CSV columns'), { status: 500 });
  }
  return { lines, columns };
}

function matchesSymbolPrefix(sym, prefixes) {
  return prefixes.some((p) => {
    if (!sym.startsWith(p)) return false;
    const nextChar = sym.charAt(p.length);
    return nextChar >= '0' && nextChar <= '9';
  });
}

export function collectKiteOptionExpiryDates(inst, csvText) {
  const { lines, columns } = parseKiteCsv(csvText);
  const prefixes = getTradingsymbolPrefixes(inst.kite_search_name, inst.name);
  const dates = new Set();
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',');
    const type = (cols[columns.type] || '').trim();
    if (type !== 'CE' && type !== 'PE') continue;
    const sym = (cols[columns.symbol] || '').trim();
    const exchangeVal = columns.exchange >= 0 ? (cols[columns.exchange] || '').trim() : '';
    if (exchangeVal !== inst.exchange) continue;
    if (!matchesSymbolPrefix(sym, prefixes)) continue;
    const exp = (cols[columns.expiry] || '').trim().split('T')[0];
    if (exp) dates.add(exp);
  }
  return [...dates].sort();
}

export function collectKiteFutureExpiryDates(inst, csvText) {
  const { lines, columns } = parseKiteCsv(csvText);
  const prefixes = getTradingsymbolPrefixes(inst.kite_search_name, inst.name);
  const dates = new Set();
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',');
    const type = (cols[columns.type] || '').trim();
    if (type !== 'FUT') continue;
    const sym = (cols[columns.symbol] || '').trim();
    const exchangeVal = columns.exchange >= 0 ? (cols[columns.exchange] || '').trim() : '';
    if (inst.exchange && exchangeVal !== inst.exchange) {
      const isCommonMCX = prefixes.some((p) =>
        ['CRUDEOIL', 'CRUDEOILM', 'GOLD', 'GOLDM', 'SILVER', 'SILVERM', 'NATURALGAS', 'NATURALGASM'].includes(
          p.toUpperCase()
        )
      );
      if (!isCommonMCX || exchangeVal !== 'MCX') continue;
    }
    if (!matchesSymbolPrefix(sym, prefixes)) continue;
    const exp = (cols[columns.expiry] || '').trim().split('T')[0];
    if (exp) dates.add(exp);
  }
  return [...dates].sort();
}

export function findNextExpiryDate(inst, csvText, existingDates = [], { futuresOnly = false } = {}) {
  const existing = new Set(existingDates.map((d) => toDateOnly(d)));
  const today = todayIstDateOnly();
  const available = (futuresOnly ? collectKiteFutureExpiryDates(inst, csvText) : collectKiteOptionExpiryDates(inst, csvText)).filter(
    (d) => !existing.has(d) && d >= today
  );
  return available[0] || null;
}

export function generateStrikePrices(start, end, stepVal) {
  const strikes = [];
  for (let p = start; p <= end + stepVal * 1e-9; p += stepVal) {
    strikes.push(Math.round(p * 100) / 100);
  }
  return strikes;
}

/** Build N strikes centered on ATM (e.g. 20 → 10 down + 10 up, ATM near center). */
export function generateStrikesAroundAtm(atmPrice, stepVal, strikeCount) {
  const count = Math.max(1, Math.floor(Number(strikeCount) || 0));
  const step = Number(stepVal);
  const atm = Math.round(Number(atmPrice) / step) * step;
  const side = Math.floor(count / 2);
  const start = atm - side * step;
  return generateStrikePrices(start, start + (count - 1) * step, step);
}

export async function syncStrikeTokensForExpiry(inst, expireId, expiryDate, csvText) {
  const { lines, columns } = parseKiteCsv(csvText);
  const prefixes = getTradingsymbolPrefixes(inst.kite_search_name, inst.name);
  const byKey = {};
  let matchedFutureToken = null;
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',');
    const type = (cols[columns.type] || '').trim();
    if (inst.is_future) {
      if (type !== 'FUT') continue;
    } else if (type !== 'CE' && type !== 'PE') {
      continue;
    }
    const sym = (cols[columns.symbol] || '').trim();
    const exp = (cols[columns.expiry] || '').trim().split('T')[0];
    const exchangeVal = columns.exchange >= 0 ? (cols[columns.exchange] || '').trim() : '';
    if (exchangeVal !== inst.exchange) continue;
    if (!matchesSymbolPrefix(sym, prefixes)) continue;
    if (exp !== expiryDate) continue;

    if (type === 'FUT') {
      matchedFutureToken = (cols[columns.token] || '').trim();
    } else {
      const strike = parseNum(cols[columns.strike]);
      if (strike == null || strike <= 0) continue;
      const key = `${strike}`;
      if (!byKey[key]) byKey[key] = {};
      byKey[key][type] = (cols[columns.token] || '').trim();

      if (inst.is_mcx && !matchedFutureToken) {
        const matchedPrefix = prefixes.find((p) => {
          if (!sym.startsWith(p)) return false;
          const nextChar = sym.charAt(p.length);
          return nextChar >= '0' && nextChar <= '9';
        });
        if (matchedPrefix) {
          const remaining = sym.slice(matchedPrefix.length);
          const m = remaining.match(/^(\d{2}[A-Z]{3})/i);
          if (m) {
            const monthYear = m[1].toUpperCase();
            const expectedFutSymbol = `${matchedPrefix}${monthYear}FUT`;
            for (let j = 1; j < lines.length; j++) {
              const fCols = lines[j].split(',');
              const fSym = (fCols[columns.symbol] || '').trim();
              const fType = (fCols[columns.type] || '').trim();
              const fExch = columns.exchange >= 0 ? (fCols[columns.exchange] || '').trim() : '';
              if (fSym === expectedFutSymbol && fType === 'FUT' && fExch === 'MCX') {
                matchedFutureToken = (fCols[columns.token] || '').trim();
                break;
              }
            }
          }
        }
      }
    }
  }

  if (matchedFutureToken) {
    await query('UPDATE option_instrument_expires SET future_token = ? WHERE id = ?', [
      matchedFutureToken,
      expireId,
    ]);
  }

  const strikes = await query(
    'SELECT id, strike_price AS strikePrice FROM option_instrument_strikes WHERE option_instrument_expire_id = ? ORDER BY strike_price ASC',
    [expireId]
  );

  let updated = 0;
  for (const s of strikes) {
    const sp = String(parseNum(s.strikePrice) ?? s.strikePrice);
    const row = byKey[sp];
    if (!row) continue;
    const ceTok = row.CE || null;
    const peTok = row.PE || null;
    if (ceTok || peTok) {
      const updates = [];
      const params = [];
      if (ceTok) {
        updates.push('ce_token = ?');
        params.push(ceTok);
      }
      if (peTok) {
        updates.push('pe_token = ?');
        params.push(peTok);
      }
      if (updates.length) {
        params.push(s.id);
        await query(`UPDATE option_instrument_strikes SET ${updates.join(', ')} WHERE id = ?`, params);
        updated++;
      }
    }
  }

  const rows = await query(
    'SELECT id, option_instrument_expire_id AS expireId, strike_price AS strikePrice, ce_token AS ceToken, pe_token AS peToken FROM option_instrument_strikes WHERE option_instrument_expire_id = ? ORDER BY strike_price ASC',
    [expireId]
  );
  return { strikes: rows, updated, matchedFutureToken };
}

/** Sync future_token for each expiry of a future instrument. */
export async function syncFutureTokensForInstrument(inst, expires, csvText) {
  const { lines, columns } = parseKiteCsv(csvText);
  const prefixes = getTradingsymbolPrefixes(inst.kite_search_name, inst.name);
  let matchedCount = 0;

  for (const expRow of expires) {
    const expiryDateStr = toDateOnly(expRow.expiryDate);
    let matchedFutureToken = null;
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',');
      const type = (cols[columns.type] || '').trim();
      if (type !== 'FUT') continue;
      const sym = (cols[columns.symbol] || '').trim();
      const exp = (cols[columns.expiry] || '').trim().split('T')[0];
      const exchangeVal = columns.exchange >= 0 ? (cols[columns.exchange] || '').trim() : '';
      if (inst.exchange && exchangeVal !== inst.exchange) {
        const isCommonMCX = prefixes.some((p) =>
          ['CRUDEOIL', 'CRUDEOILM', 'GOLD', 'GOLDM', 'SILVER', 'SILVERM', 'NATURALGAS', 'NATURALGASM'].includes(
            p.toUpperCase()
          )
        );
        if (!isCommonMCX || exchangeVal !== 'MCX') continue;
      }
      if (!matchesSymbolPrefix(sym, prefixes)) continue;
      if (exp !== expiryDateStr) continue;
      matchedFutureToken = (cols[columns.token] || '').trim();
      break;
    }
    if (matchedFutureToken) {
      await query('UPDATE option_instrument_expires SET future_token = ? WHERE id = ?', [
        matchedFutureToken,
        expRow.id,
      ]);
      matchedCount++;
    }
  }
  return { matchedCount };
}

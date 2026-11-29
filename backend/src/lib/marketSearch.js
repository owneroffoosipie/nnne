import { query } from '../db/index.js';
import { toLtpToken } from './internationalSymbol.js';
import {
  loadOptionInstrumentMetaMap,
  isItemVisibleToUser,
} from './instrumentAccess.js';

const INTL_SEARCH = [
  { table: 'forex_instruments', market: 'forex', instrumentType: 'forex', segment: 'FOREX' },
  { table: 'comex_instruments', market: 'comex', instrumentType: 'comex', segment: 'COMEX' },
  { table: 'indices_instruments', market: 'indices', instrumentType: 'indices', segment: 'INDICES' },
  { table: 'us_stocks_instruments', market: 'stocks', instrumentType: 'us_stocks', segment: 'US' },
];

const INSTRUMENT_ALIASES = {
  nifty: 'nifty',
  nifty50: 'nifty',
  nf: 'nifty',
  sensex: 'sensex',
  sx: 'sensex',
  se: 'sensex',
  banknifty: 'banknifty',
  bn: 'banknifty',
  finnifty: 'finnifty',
  fn: 'finnifty',
  midcpnifty: 'midcp',
  midcp: 'midcp',
  bankex: 'bankex',
};

function normalizeInstrumentHint(raw) {
  const h = (raw || '').trim().toLowerCase().replace(/\s+/g, '');
  if (!h) return null;
  return INSTRUMENT_ALIASES[h] || h;
}

function rowMatchesInstrumentHint(hintKey, name, kiteSearchName) {
  if (!hintKey) return true;
  const n = (name || '').toLowerCase();
  const k = (kiteSearchName || '').toLowerCase();
  const blob = `${n} ${k}`;
  switch (hintKey) {
    case 'nifty':
      return blob.includes('nifty') && !blob.includes('bank') && !blob.includes('fin') && !blob.includes('midcp');
    case 'banknifty':
      return blob.includes('bank') && blob.includes('nifty');
    case 'finnifty':
      return blob.includes('fin') && blob.includes('nifty');
    case 'midcp':
      return blob.includes('midcp');
    case 'sensex':
      return blob.includes('sensex');
    case 'bankex':
      return blob.includes('bankex');
    default:
      return n.includes(hintKey) || k.includes(hintKey);
  }
}

export function parseMarketSearchQuery(queryText) {
  const q = (queryText || '').trim();
  if (!q) {
    return { strike: null, type: null, instrument: null, nameTokens: [], raw: '' };
  }
  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  let strike = null;
  let type = null;
  let instrument = null;
  const nameTokens = [];
  for (const t of tokens) {
    if (t === 'ce' || t === 'pe') {
      type = t.toUpperCase();
      continue;
    }
    const alias = INSTRUMENT_ALIASES[t.replace(/\s+/g, '')];
    if (alias) {
      instrument = alias;
      continue;
    }
    const num = parseFloat(t.replace(/,/g, ''));
    if (!isNaN(num) && num > 0) {
      strike = Math.round(num);
      continue;
    }
    nameTokens.push(t);
  }
  return { strike, type, instrument, nameTokens, raw: q };
}

function matchesText(blob, nameTokens, fullQ, instrumentToken) {
  const b = (blob || '').toLowerCase();
  const fq = (fullQ || '').toLowerCase();
  if (fq.length >= 2 && b.includes(fq)) return true;
  const tokenStr = String(instrumentToken || '').trim();
  if (tokenStr && fq.length >= 2 && tokenStr.includes(fq.replace(/\s/g, ''))) return true;
  if (nameTokens.length === 0) return false;
  return nameTokens.every((t) => b.includes(t));
}

function toDateOnly(v) {
  if (!v) return v;
  const d = v instanceof Date ? v : new Date(String(v).split('T')[0]);
  return isNaN(d.getTime())
    ? String(v).split('T')[0] || v
    : d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function formatExpiryLabel(dateStr) {
  const exp = toDateOnly(dateStr);
  const d = exp ? new Date(exp) : null;
  const month = d && !isNaN(d.getTime()) ? d.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase() : '';
  const day = d && !isNaN(d.getTime()) ? d.getDate() : '';
  return month && day ? `${day} ${month}` : '';
}

async function finalizeSearchResults(results, max, userId) {
  const sorted = (results || []).slice(0, max).sort((a, b) =>
    (a.displayName || '').localeCompare(b.displayName || '', undefined, { sensitivity: 'base' })
  );

  const uid = Number(userId);
  if (!uid) return sorted;

  const { loadUserAccessContext, toBrokerMarketAccessPayload } = await import('./distributorMarketAccess.js');
  const ctx = await loadUserAccessContext(uid);
  if (!ctx?.user) return [];
  const user = {
    ...ctx.user,
    brokerMarketAccess: toBrokerMarketAccessPayload(ctx.distributorAccess),
  };
  const blockedMap = ctx.blockedMap;

  const oiIds = sorted
    .map((item) => Number(item.optionInstrumentId))
    .filter((id) => id > 0);
  const oiMetaById = await loadOptionInstrumentMetaMap(oiIds);

  return sorted.filter((item) => {
    const oiId = Number(item.optionInstrumentId) || null;
    const oiMeta = oiId ? oiMetaById[oiId] : null;
    return isItemVisibleToUser(item, user, blockedMap, oiMeta);
  });
}

/**
 * Unified instrument search for watchlist: stocks, indices, futures, options, MCX.
 */
export async function searchMarketInstruments(queryText, { limit = 100, userId = null } = {}) {
  const parsed = parseMarketSearchQuery(queryText);
  const { strike, type, instrument, nameTokens, raw } = parsed;
  if (!raw) return [];

  const results = [];
  const seen = new Set();
  const max = Math.min(Math.max(Number(limit) || 100, 1), 150);

  const add = (item) => {
    const key = `${item.instrumentToken}|${item.strikeId ?? ''}|${item.expiryId ?? ''}`;
    if (!item.instrumentToken || seen.has(key)) return;
    seen.add(key);
    results.push(item);
  };

  const hasNameSearch = nameTokens.length > 0 || (raw.length >= 2 && !strike);

  if (hasNameSearch) {
    const { getNfoIndexByTokenMap } = await import('./nfoIndexWatchlist.js');
    const nfoIndexTokens = await getNfoIndexByTokenMap();

    const stockRows = await query(
      `SELECT id, name, instrument_token AS instrumentToken, spread_deviation AS spreadDeviation
       FROM instruments
       WHERE is_active = 1
       ORDER BY name ASC`
    );
    for (const r of stockRows || []) {
      if (!matchesText(r.name, nameTokens, raw, r.instrumentToken)) continue;
      const tok = String(r.instrumentToken || '').trim();
      if (nfoIndexTokens.has(tok)) continue;
      add({
        displayName: r.name,
        instrumentToken: String(r.instrumentToken).trim(),
        instrumentType: 'stock',
        segment: 'NSE',
        instrumentId: r.id,
        optionInstrumentId: r.id,
        spreadDeviation: r.spreadDeviation ?? 0,
      });
      if (results.length >= max) return finalizeSearchResults(results, max, userId);
    }

    const optInstRows = await query(
      `SELECT id, name, kite_search_name AS kiteSearchName, instrument_token AS instrumentToken,
              is_mcx AS isMcx, is_future AS isFuture
       FROM option_instruments
       WHERE is_active = 1
       ORDER BY is_mcx ASC, name ASC`
    );

    const futureInstIds = [];
    for (const r of optInstRows || []) {
      const blob = `${r.name || ''} ${r.kiteSearchName || ''}`;
      if (!matchesText(blob, nameTokens, raw, r.instrumentToken)) continue;
      if (!rowMatchesInstrumentHint(instrument, r.name, r.kiteSearchName)) continue;

      if (r.isFuture) {
        futureInstIds.push(r.id);
        continue;
      }

      const token = r.instrumentToken ? String(r.instrumentToken).trim() : null;
      if (!token) continue;

      if (r.isMcx) {
        add({
          displayName: r.name,
          instrumentToken: token,
          instrumentType: 'mcx',
          segment: 'MCX',
          optionInstrumentId: r.id,
        });
      } else {
        add({
          displayName: r.name,
          instrumentToken: token,
          instrumentType: 'index',
          segment: 'INDEX',
          optionInstrumentId: r.id,
          optionType: 'IDX',
        });
      }
      if (results.length >= max) return finalizeSearchResults(results, max, userId);
    }

    if (futureInstIds.length > 0) {
      const placeholders = futureInstIds.map(() => '?').join(',');
      const expRows = await query(
        `SELECT oi.id AS optionInstrumentId, oi.name AS instrumentName,
                oie.id AS expiryId, oie.expiry_date AS expiryDate, oie.future_token AS futureToken
         FROM option_instruments oi
         JOIN option_instrument_expires oie ON oie.option_instrument_id = oi.id
         WHERE oi.id IN (${placeholders}) AND oie.future_token IS NOT NULL AND oie.future_token != ''
         ORDER BY oi.name ASC, oie.expiry_date ASC`,
        futureInstIds
      );
      for (const r of expRows || []) {
        const token = r.futureToken ? String(r.futureToken).trim() : null;
        if (!token) continue;
        const expStr = formatExpiryLabel(r.expiryDate);
        add({
          displayName: `${r.instrumentName} ${expStr}`.trim(),
          instrumentToken: token,
          instrumentType: 'future',
          segment: 'NFO',
          optionInstrumentId: r.optionInstrumentId,
          expiryId: r.expiryId,
          expiryDate: toDateOnly(r.expiryDate),
          optionType: 'FUT',
        });
        if (results.length >= max) return finalizeSearchResults(results, max, userId);
      }
    }

    const cryptoRows = await query(
      `SELECT id, name, symbol, tradingview_symbol AS tradingviewSymbol, spread_deviation AS spreadDeviation
       FROM crypto_instruments
       WHERE is_active = 1
       ORDER BY sort_order ASC, name ASC`
    );
    for (const r of cryptoRows || []) {
      const blob = `${r.name || ''} ${r.symbol || ''}`;
      if (!matchesText(blob, nameTokens, raw, `crypto:${r.symbol}`)) continue;
      add({
        displayName: r.name,
        instrumentToken: `crypto:${String(r.symbol).toLowerCase()}`,
        instrumentType: 'crypto',
        segment: 'CRYPTO',
        cryptoInstrumentId: r.id,
        instrumentId: r.id,
        optionInstrumentId: r.id,
        symbol: r.symbol,
        spreadDeviation: r.spreadDeviation ?? 0,
        tradingviewSymbol: r.tradingviewSymbol,
      });
      if (results.length >= max) return finalizeSearchResults(results, max, userId);
    }

    for (const cfg of INTL_SEARCH) {
      const intlRows = await query(
        `SELECT id, name, symbol, tradingview_symbol AS tradingviewSymbol, spread_deviation AS spreadDeviation
         FROM ${cfg.table}
         WHERE is_active = 1
         ORDER BY sort_order ASC, name ASC`
      );
      for (const r of intlRows || []) {
        const blob = `${r.name || ''} ${r.symbol || ''} ${r.tradingviewSymbol || ''}`;
        const token = toLtpToken(cfg.market, r.symbol);
        if (!token || !matchesText(blob, nameTokens, raw, token)) continue;
        add({
          displayName: r.name,
          instrumentToken: token,
          instrumentType: cfg.instrumentType,
          segment: cfg.segment,
          instrumentId: r.id,
          optionInstrumentId: r.id,
          symbol: r.symbol,
          spreadDeviation: r.spreadDeviation ?? 0,
          tradingviewSymbol: r.tradingviewSymbol,
        });
        if (results.length >= max) return finalizeSearchResults(results, max, userId);
      }
    }
  }

  if (strike != null && strike > 0) {
    const rows = await query(
      `SELECT oi.id AS optionInstrumentId, oi.name AS instrumentName, oi.kite_search_name AS kiteSearchName,
              oie.id AS expireId, oie.expiry_date AS expiryDate,
              ois.id AS strikeId, ois.strike_price AS strikePrice,
              ois.ce_token AS ceToken, ois.pe_token AS peToken
       FROM option_instruments oi
       JOIN option_instrument_expires oie ON oie.option_instrument_id = oi.id
       JOIN option_instrument_strikes ois ON ois.option_instrument_expire_id = oie.id
       WHERE oi.is_active = 1 AND oi.is_future = 0 AND ois.strike_price = ?
       ORDER BY oi.name ASC, oie.expiry_date ASC, ois.strike_price ASC`,
      [strike]
    );

    for (const r of rows || []) {
      if (!rowMatchesInstrumentHint(instrument, r.instrumentName, r.kiteSearchName)) continue;
      if (hasNameSearch && nameTokens.length > 0) {
        const blob = `${r.instrumentName || ''} ${r.kiteSearchName || ''}`;
        if (!matchesText(blob, nameTokens, raw, null)) continue;
      }

      const exp = toDateOnly(r.expiryDate);
      const expStr = formatExpiryLabel(exp);
      const sp = Number(r.strikePrice);

      if ((!type || type === 'CE') && r.ceToken) {
        add({
          displayName: `${r.instrumentName} ${expStr} ${sp.toLocaleString('en-IN')} CE`.trim(),
          instrumentToken: String(r.ceToken).trim(),
          instrumentType: 'option',
          segment: 'NFO',
          strikePrice: sp,
          optionType: 'CE',
          strikeId: r.strikeId,
          optionInstrumentId: r.optionInstrumentId,
          expiryDate: exp,
        });
      }
      if ((!type || type === 'PE') && r.peToken) {
        add({
          displayName: `${r.instrumentName} ${expStr} ${sp.toLocaleString('en-IN')} PE`.trim(),
          instrumentToken: String(r.peToken).trim(),
          instrumentType: 'option',
          segment: 'NFO',
          strikePrice: sp,
          optionType: 'PE',
          strikeId: r.strikeId,
          optionInstrumentId: r.optionInstrumentId,
          expiryDate: exp,
        });
      }
      if (results.length >= max) return finalizeSearchResults(results, max, userId);
    }
  }

  return finalizeSearchResults(results, max, userId);
}

import { query } from '../db/index.js';

let tokenCache = { map: null, at: 0 };
const CACHE_MS = 60_000;

/** Active NFO index rows (Nifty, Bank Nifty, …) keyed by spot instrument_token. */
export async function getNfoIndexByTokenMap() {
  const now = Date.now();
  if (tokenCache.map && now - tokenCache.at < CACHE_MS) return tokenCache.map;
  const rows = await query(
    `SELECT id, name, instrument_token AS instrumentToken, spread_deviation AS spreadDeviation,
            future_lot_size AS futureLotSize, option_lot_size AS optionLotSize
     FROM option_instruments
     WHERE is_active = 1 AND is_mcx = 0 AND is_future = 0
       AND instrument_token IS NOT NULL AND instrument_token != '' AND instrument_token != '0'`
  );
  const map = new Map();
  for (const r of rows || []) {
    const tok = String(r.instrumentToken || '').trim();
    if (tok) map.set(tok, r);
  }
  tokenCache = { map, at: now };
  return map;
}

export function invalidateNfoIndexWatchlistCache() {
  tokenCache.at = 0;
}

function isStrikeWatchlistRow(row) {
  if (row?.strikeId != null) return true;
  const opt = String(row?.optionType || '').toUpperCase();
  return opt === 'CE' || opt === 'PE';
}

/** If watchlist row token matches NFO index spot, normalize to index + IDX. */
export async function normalizeNfoIndexWatchlistRow(row, indexMap = null) {
  if (!row || isStrikeWatchlistRow(row)) return row;

  const map = indexMap || await getNfoIndexByTokenMap();
  const tok = String(row.instrumentToken || '').trim();
  const idx = map.get(tok);
  if (!idx) return row;

  const opt = String(row.optionType || '').toUpperCase();
  const resolvedType = opt === 'FUT' ? 'FUT' : 'IDX';

  return {
    ...row,
    instrumentType: 'index',
    optionInstrumentId: idx.id,
    optionType: resolvedType,
    spreadDeviation: row.spreadDeviation ?? idx.spreadDeviation ?? 0,
    lotSize: idx.optionLotSize ?? idx.futureLotSize ?? row.lotSize,
    instrumentId: idx.id,
  };
}

/** Coerce POST /watchlist body when token is an NFO index spot. */
export async function coerceWatchlistAddPayload(body) {
  const payload = { ...(body || {}) };
  if (payload.strikeId != null) return payload;

  const opt = String(payload.optionType || '').toUpperCase();
  if (opt === 'CE' || opt === 'PE') return payload;

  const map = await getNfoIndexByTokenMap();
  const tok = String(payload.instrumentToken || '').trim();
  const idx = map.get(tok);
  if (!idx) return payload;

  return {
    ...payload,
    instrumentType: 'index',
    optionInstrumentId: idx.id,
    optionType: opt === 'FUT' ? 'FUT' : 'IDX',
  };
}

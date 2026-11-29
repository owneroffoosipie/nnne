/**
 * Nightly instrument maintain: cleanup expired expiries, keep max_expiries,
 * rebuild ATM-centered strikes, refresh futures tokens.
 */
import { query } from '../db/index.js';
import { closePositionsForStrikes } from './closePositionsForStrikes.js';
import { getLtp } from '../tickEngine.js';
import { getOhlcForTokens } from './ohlcSync.js';
import {
  isCarryForwardDue,
  getIstNowParts,
  parseCheckTime,
} from './carryForward.js';
import {
  loadKiteInstrumentsCsv,
  toDateOnly,
  todayIstDateOnly,
  parseNum,
  findNextExpiryDate,
  generateStrikesAroundAtm,
  syncStrikeTokensForExpiry,
  syncFutureTokensForInstrument,
} from './optionInstrumentKite.js';

const SETTINGS_KEYS = ['instrument_maintain_check_time', 'instrument_maintain_last_run_date'];
let settingsCache = { at: 0, checkTime: '23:50', lastRunDate: '' };
const CACHE_MS = 5000;

export async function getInstrumentMaintainSettings() {
  const now = Date.now();
  if (now - settingsCache.at < CACHE_MS) return settingsCache;
  const rows = await query(
    `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN (${SETTINGS_KEYS.map(() => '?').join(',')})`,
    SETTINGS_KEYS
  );
  const map = {};
  for (const k of SETTINGS_KEYS) map[k] = '';
  (rows || []).forEach(({ key, value }) => {
    map[key] = value ?? '';
  });
  settingsCache = {
    at: now,
    checkTime: map.instrument_maintain_check_time || '23:50',
    lastRunDate: map.instrument_maintain_last_run_date || '',
  };
  return settingsCache;
}

export function invalidateInstrumentMaintainSettingsCache() {
  settingsCache.at = 0;
}

export async function setInstrumentMaintainLastRunDate(dateStr) {
  await query(
    'INSERT INTO app_settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
    ['instrument_maintain_last_run_date', dateStr]
  );
  invalidateInstrumentMaintainSettingsCache();
}

export function isInstrumentMaintainDue(checkTime, lastRunDate = '') {
  return isCarryForwardDue(checkTime || '23:50', lastRunDate);
}

async function deleteExpiryRow(instrumentId, expireId, futureToken, reason = 'Expiry cleaned by nightly maintain') {
  const strikeRows = await query(
    'SELECT id FROM option_instrument_strikes WHERE option_instrument_expire_id = ?',
    [expireId]
  );
  const strikeIds = (strikeRows || []).map((r) => r.id);
  const cleanup = await closePositionsForStrikes(strikeIds, { reason });

  if (futureToken) {
    const openFuturePositions = await query(
      `SELECT id, user_id AS userId, display_name AS displayName, lots, side
       FROM option_positions
       WHERE option_instrument_id = ? AND instrument_token = ? AND status = 'open'`,
      [instrumentId, futureToken]
    );
    if (openFuturePositions.length > 0) {
      await query(
        `UPDATE option_positions
         SET lots = 0, status = 'closed', updated_at = CURRENT_TIMESTAMP
         WHERE option_instrument_id = ? AND instrument_token = ? AND status = 'open'`,
        [instrumentId, futureToken]
      );
      for (const pos of openFuturePositions) {
        const lots = Number(pos.lots) || 0;
        const desc = `Expiry cleaned. ${pos.displayName} — ${lots} lot(s) ${pos.side} marked closed (contract expired).`;
        await query(
          `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
           VALUES (?, 'option_close', ?, ?, 0, 'option_position', ?)`,
          [pos.userId, 'Position closed (expiry cleaned)', desc, pos.id]
        );
      }
      cleanup.closedPositions = (cleanup.closedPositions || 0) + openFuturePositions.length;
    }
  }

  await query('DELETE FROM option_instrument_strikes WHERE option_instrument_expire_id = ?', [expireId]);
  await query('DELETE FROM option_instrument_expires WHERE id = ? AND option_instrument_id = ?', [
    expireId,
    instrumentId,
  ]);
  return cleanup;
}

async function resolveAtmPrice(inst) {
  const step = parseNum(inst.strikeStep) || parseNum(inst.step_range) || null;

  // 1) Live tick LTP (index token)
  if (inst.instrument_token) {
    const live = getLtp(inst.instrument_token);
    if (live != null && Number(live) > 0) return Number(live);
  }

  // 2) Daily OHLC last/close for index token (table may be missing on older DBs)
  if (inst.instrument_token) {
    try {
      const ohlc = await getOhlcForTokens([String(inst.instrument_token)]);
      const row = ohlc[String(inst.instrument_token)];
      const px = row?.last ?? row?.close;
      if (px != null && Number(px) > 0) return Number(px);
    } catch {
      /* ignore */
    }
  }

  // 3) MCX / options: nearest remaining future token LTP / OHLC
  const futRows = await query(
    `SELECT future_token AS futureToken FROM option_instrument_expires
     WHERE option_instrument_id = ? AND future_token IS NOT NULL AND future_token != ''
     ORDER BY expiry_date ASC LIMIT 3`,
    [inst.id]
  );
  for (const fr of futRows || []) {
    const tok = fr.futureToken;
    const live = getLtp(tok);
    if (live != null && Number(live) > 0) return Number(live);
  }
  if (futRows?.length) {
    try {
      const tokens = futRows.map((r) => String(r.futureToken));
      const ohlc = await getOhlcForTokens(tokens);
      for (const t of tokens) {
        const row = ohlc[t];
        const px = row?.last ?? row?.close;
        if (px != null && Number(px) > 0) return Number(px);
      }
    } catch {
      /* ignore */
    }
  }

  // 4) Median of existing strikes on nearest expiry
  const [nearest] = await query(
    `SELECT id FROM option_instrument_expires
     WHERE option_instrument_id = ? AND expiry_date >= ?
     ORDER BY expiry_date ASC LIMIT 1`,
    [inst.id, todayIstDateOnly()]
  );
  if (nearest) {
    const strikes = await query(
      'SELECT strike_price AS strikePrice FROM option_instrument_strikes WHERE option_instrument_expire_id = ? ORDER BY strike_price ASC',
      [nearest.id]
    );
    if (strikes?.length) {
      const mid = strikes[Math.floor(strikes.length / 2)];
      const sp = parseNum(mid.strikePrice);
      if (sp != null && sp > 0) return sp;
    }
  }

  // Fallback: if we have step, use a placeholder so we don't invent wrong ATM
  if (step) return null;
  return null;
}

async function ensureStrikesForExpiry(inst, expireId, expiryDate, csvText, atmPrice) {
  const strikeCount = Math.floor(Number(inst.strikeCount) || 0);
  if (strikeCount <= 0) {
    // Still refresh tokens on existing strikes
    return syncStrikeTokensForExpiry(inst, expireId, expiryDate, csvText);
  }
  const step = parseNum(inst.strikeStep) || parseNum(inst.step_range);
  if (!step || step <= 0) {
    return { strikes: [], updated: 0, matchedFutureToken: null, skipped: 'no_strike_step' };
  }
  if (atmPrice == null || !(atmPrice > 0)) {
    return { strikes: [], updated: 0, matchedFutureToken: null, skipped: 'no_atm' };
  }

  const desired = generateStrikesAroundAtm(atmPrice, step, strikeCount);
  const desiredSet = new Set(desired.map((s) => String(s)));

  const existing = await query(
    'SELECT id, strike_price AS strikePrice FROM option_instrument_strikes WHERE option_instrument_expire_id = ?',
    [expireId]
  );
  const existingByPrice = new Map();
  for (const s of existing || []) {
    existingByPrice.set(String(parseNum(s.strikePrice) ?? s.strikePrice), s);
  }

  // Remove strikes outside the ATM window (close positions first)
  const toRemove = [];
  for (const s of existing || []) {
    const key = String(parseNum(s.strikePrice) ?? s.strikePrice);
    if (!desiredSet.has(key)) toRemove.push(s.id);
  }
  if (toRemove.length) {
    await closePositionsForStrikes(toRemove, { reason: 'Strike trimmed by nightly maintain' });
    for (const id of toRemove) {
      await query('DELETE FROM option_instrument_strikes WHERE id = ?', [id]);
    }
  }

  let created = 0;
  for (const sp of desired) {
    if (existingByPrice.has(String(sp))) continue;
    try {
      await query(
        'INSERT INTO option_instrument_strikes (option_instrument_expire_id, strike_price) VALUES (?, ?)',
        [expireId, sp]
      );
      created++;
    } catch (e) {
      if (e.code !== 'ER_DUP_ENTRY') throw e;
    }
  }

  const syncResult = await syncStrikeTokensForExpiry(inst, expireId, expiryDate, csvText);
  return { ...syncResult, strikesCreated: created, strikesRemoved: toRemove.length };
}

async function maintainOneInstrument(inst, csvText) {
  const summary = {
    instrumentId: inst.id,
    name: inst.name,
    cleaned: 0,
    added: 0,
    futuresSynced: 0,
    strikesUpdated: 0,
    errors: [],
  };
  const today = todayIstDateOnly();
  let maxExpiries = Math.floor(Number(inst.maxExpiries) || 0);
  const strikeCount = Math.floor(Number(inst.strikeCount) || 0);
  let autoRenew = !!Number(inst.futuresAutoRenew);
  // Dedicated future instruments always roll at least one expiry when maintain runs
  if (inst.is_future) {
    if (maxExpiries <= 0) maxExpiries = 1;
    if (!autoRenew) autoRenew = true;
  }

  // 1) Cleanup expiries that expire today or earlier (nightly after market)
  const expired = await query(
    `SELECT id, expiry_date AS expiryDate, future_token AS futureToken
     FROM option_instrument_expires
     WHERE option_instrument_id = ? AND expiry_date <= ?`,
    [inst.id, today]
  );
  for (const exp of expired || []) {
    try {
      await deleteExpiryRow(inst.id, exp.id, exp.futureToken);
      summary.cleaned++;
    } catch (err) {
      summary.errors.push(`cleanup ${toDateOnly(exp.expiryDate)}: ${err.message}`);
    }
  }

  // Remaining expiries
  let remaining = await query(
    `SELECT id, expiry_date AS expiryDate, future_token AS futureToken
     FROM option_instrument_expires
     WHERE option_instrument_id = ?
     ORDER BY expiry_date ASC`,
    [inst.id]
  );

  // 2) Maintain expiry count
  if (maxExpiries > 0) {
    while (remaining.length < maxExpiries) {
      const existingDates = remaining.map((r) => toDateOnly(r.expiryDate));
      const next = findNextExpiryDate(inst, csvText, existingDates, { futuresOnly: !!inst.is_future });
      if (!next) break;
      try {
        await query('INSERT INTO option_instrument_expires (option_instrument_id, expiry_date) VALUES (?, ?)', [
          inst.id,
          next,
        ]);
        const [row] = await query(
          `SELECT id, expiry_date AS expiryDate, future_token AS futureToken
           FROM option_instrument_expires
           WHERE option_instrument_id = ? AND expiry_date = ?`,
          [inst.id, next]
        );
        if (row) {
          remaining.push(row);
          summary.added++;

          if (inst.is_future) {
            try {
              const { matchedCount } = await syncFutureTokensForInstrument(inst, [row], csvText);
              summary.futuresSynced += matchedCount;
            } catch (err) {
              summary.errors.push(`future token ${next}: ${err.message}`);
            }
          } else if (strikeCount > 0) {
            const atm = await resolveAtmPrice(inst);
            const strikeResult = await ensureStrikesForExpiry(inst, row.id, next, csvText, atm);
            summary.strikesUpdated += strikeResult.updated || 0;
            if (strikeResult.skipped) summary.errors.push(`strikes ${next}: ${strikeResult.skipped}`);
          }
        }
      } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') break;
        summary.errors.push(`add expiry ${next}: ${err.message}`);
        break;
      }
    }
  }

  // Refresh remaining list
  remaining = await query(
    `SELECT id, expiry_date AS expiryDate, future_token AS futureToken
     FROM option_instrument_expires
     WHERE option_instrument_id = ?
     ORDER BY expiry_date ASC`,
    [inst.id]
  );

  // 3) Refresh strikes on existing option expiries (ATM window)
  if (!inst.is_future && strikeCount > 0) {
    const atm = await resolveAtmPrice(inst);
    for (const exp of remaining) {
      try {
        const expiryDate = toDateOnly(exp.expiryDate);
        const strikeResult = await ensureStrikesForExpiry(inst, exp.id, expiryDate, csvText, atm);
        summary.strikesUpdated += strikeResult.updated || 0;
        if (strikeResult.skipped) summary.errors.push(`strikes ${expiryDate}: ${strikeResult.skipped}`);
      } catch (err) {
        summary.errors.push(`strikes ${toDateOnly(exp.expiryDate)}: ${err.message}`);
      }
    }
  } else if (!inst.is_future) {
    // Still sync tokens for existing strikes / MCX future_token
    for (const exp of remaining) {
      try {
        const syncResult = await syncStrikeTokensForExpiry(inst, exp.id, toDateOnly(exp.expiryDate), csvText);
        summary.strikesUpdated += syncResult.updated || 0;
        if (syncResult.matchedFutureToken) summary.futuresSynced++;
      } catch (err) {
        summary.errors.push(`sync ${toDateOnly(exp.expiryDate)}: ${err.message}`);
      }
    }
  }

  // 4) Futures token renew
  if (inst.is_future && (autoRenew || remaining.length > 0)) {
    try {
      const { matchedCount } = await syncFutureTokensForInstrument(inst, remaining, csvText);
      summary.futuresSynced += matchedCount;
    } catch (err) {
      summary.errors.push(`future tokens: ${err.message}`);
    }
  }

  return summary;
}

/**
 * Run maintain for all active instruments that have rules configured,
 * or all futures with futures_auto_renew / is_future.
 */
/**
 * Remove expiries with expiry_date <= today IST (options + futures tokens on those rows).
 * @param {{ instrumentId?: number|string }} [opts]
 */
export async function cleanupExpiredExpiries({ instrumentId = null } = {}) {
  const today = todayIstDateOnly();
  const params = [today];
  let sql = `SELECT e.id, e.option_instrument_id AS instrumentId, e.expiry_date AS expiryDate,
                    e.future_token AS futureToken, oi.name AS name
             FROM option_instrument_expires e
             JOIN option_instruments oi ON oi.id = e.option_instrument_id
             WHERE e.expiry_date <= ?`;
  if (instrumentId != null && instrumentId !== '') {
    sql += ' AND e.option_instrument_id = ?';
    params.push(instrumentId);
  }
  sql += ' ORDER BY e.expiry_date ASC, e.id ASC';

  const rows = await query(sql, params);
  const results = [];
  let cleaned = 0;
  let closedPositions = 0;
  const errors = [];

  for (const row of rows || []) {
    try {
      const cleanup = await deleteExpiryRow(
        row.instrumentId,
        row.id,
        row.futureToken,
        'Expired expiry removed by admin cleanup'
      );
      cleaned += 1;
      closedPositions += Number(cleanup?.closedPositions) || 0;
      results.push({
        instrumentId: row.instrumentId,
        name: row.name,
        expiryDate: toDateOnly(row.expiryDate),
        hadFutureToken: !!row.futureToken,
        closedPositions: Number(cleanup?.closedPositions) || 0,
      });
    } catch (err) {
      errors.push({
        instrumentId: row.instrumentId,
        expiryDate: toDateOnly(row.expiryDate),
        error: err.message || String(err),
      });
    }
  }

  return {
    date: today,
    found: (rows || []).length,
    cleaned,
    closedPositions,
    results,
    errors,
  };
}

export async function runInstrumentMaintainAll({ forceCsvRefresh = true } = {}) {
  const ist = getIstNowParts();
  const { csvText, fromCache } = await loadKiteInstrumentsCsv({ forceRefresh: forceCsvRefresh });

  const instruments = await query(
    `SELECT id, name, kite_search_name, is_mcx, exchange, is_future,
            instrument_token, step_range, strike_step AS strikeStep,
            max_expiries AS maxExpiries, strike_count AS strikeCount,
            futures_auto_renew AS futuresAutoRenew, is_active
     FROM option_instruments
     WHERE is_active = 1
       AND (
         is_future = 1
         OR (max_expiries IS NOT NULL AND max_expiries > 0)
         OR (strike_count IS NOT NULL AND strike_count > 0)
         OR futures_auto_renew = 1
       )
     ORDER BY is_mcx ASC, name ASC`
  );

  const results = [];
  for (const inst of instruments || []) {
    try {
      results.push(await maintainOneInstrument(inst, csvText));
    } catch (err) {
      results.push({
        instrumentId: inst.id,
        name: inst.name,
        cleaned: 0,
        added: 0,
        futuresSynced: 0,
        strikesUpdated: 0,
        errors: [err.message || String(err)],
      });
    }
  }

  return {
    date: ist.date,
    fromCache,
    instrumentCount: (instruments || []).length,
    results,
    checkTime: (await getInstrumentMaintainSettings()).checkTime,
  };
}

export { getIstNowParts, parseCheckTime };

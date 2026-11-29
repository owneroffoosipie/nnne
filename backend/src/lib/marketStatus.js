/**
 * Per-market session status (IST).
 * - Outside hours / holiday / halt → block open and close
 * - After new-trade cutoff until session end → close allowed, open/add blocked
 * - Crypto is 24/7 (halt only)
 */
import { query } from '../db/index.js';

function getISTTime(now = new Date()) {
  const str = now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false, hour: '2-digit', minute: '2-digit' });
  const [h, m] = str.split(':').map(Number);
  return { minutesSinceMidnight: h * 60 + m, hour: h, minute: m };
}

function getISTDate(now = new Date()) {
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function getISTDayOfWeek(now = new Date()) {
  const dateStr = getISTDate(now);
  const d = new Date(`${dateStr}T12:00:00+05:30`);
  return d.getUTCDay();
}

function parseTime(str) {
  if (!str && str !== 0) return null;
  const raw = String(str).trim();
  if (!raw) return null;
  const [h, m] = raw.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function formatMinutes(mins) {
  if (mins == null || !Number.isFinite(mins)) return null;
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Inclusive session window; supports overnight (start > end). */
export function isInSessionWindow(nowMins, startMins, endMins) {
  if (startMins == null || endMins == null) return false;
  if (startMins === endMins) return true; // treat as 24h window
  if (startMins < endMins) return nowMins >= startMins && nowMins <= endMins;
  return nowMins >= startMins || nowMins <= endMins;
}

/**
 * Close-only zone: from cutoff through session end (inclusive), along the session.
 * Empty/missing cutoff → no close-only zone (open until end).
 */
export function isInCloseOnlyZone(nowMins, startMins, endMins, cutoffMins) {
  if (cutoffMins == null || startMins == null || endMins == null) return false;
  if (cutoffMins === endMins) return false;
  if (!isInSessionWindow(nowMins, startMins, endMins)) return false;
  if (!isInSessionWindow(cutoffMins, startMins, endMins) && cutoffMins !== startMins) {
    // Invalid cutoff outside session — ignore
    return false;
  }
  // From cutoff → end along the clock within the session
  if (startMins < endMins) {
    if (cutoffMins < startMins || cutoffMins > endMins) return false;
    return nowMins >= cutoffMins && nowMins <= endMins;
  }
  // Overnight session
  if (cutoffMins <= endMins) {
    return nowMins >= cutoffMins && nowMins <= endMins;
  }
  // Cutoff after start (before midnight)
  return nowMins >= cutoffMins || nowMins <= endMins;
}

let settingsCache = { at: 0, map: null };
const SETTINGS_TTL_MS = 10_000;

let marketStatusCache = { at: 0, value: null };
const MARKET_STATUS_TTL_MS = 10_000;

const optionMcxCache = new Map();
const OPTION_MCX_TTL_MS = 60_000;

async function loadSettingsMap() {
  const nowMs = Date.now();
  if (settingsCache.map && nowMs - settingsCache.at < SETTINGS_TTL_MS) {
    return settingsCache.map;
  }
  const rows = await query('SELECT `key`, `value` FROM app_settings');
  const map = {};
  rows.forEach(({ key, value }) => { map[key] = value ?? ''; });
  settingsCache = { at: nowMs, map };
  return map;
}

function flagOn(map, key) {
  return String(map[key] ?? '0') === '1';
}

function holidayActive(map, flagKey, dateKey, istDate) {
  return flagOn(map, flagKey) && String(map[dateKey] || '') === istDate;
}

function deny(message, reason, extra = {}) {
  return {
    allowed: false,
    canOpen: false,
    canClose: false,
    open: false,
    message,
    reason,
    ...extra,
  };
}

function allow(opts) {
  const canOpen = !!opts.canOpen;
  const canClose = !!opts.canClose;
  return {
    allowed: canOpen, // backward compat for buy/open callers
    canOpen,
    canClose,
    open: canOpen || canClose,
    message: opts.message || (canOpen ? 'Market open' : 'New trades closed — exits only'),
    reason: opts.reason || null,
    session: opts.session ?? null,
    window: opts.window,
    cutoff: opts.cutoff,
    batch: opts.batch,
    customHours: opts.customHours,
  };
}

/**
 * Core access check for a market segment.
 * @param {'equity'|'mcx'|'forex'|'comex'|'indices'|'us_stocks'|'crypto'} market
 * @param {'open'|'close'} action
 * @param {{ useCustomHours?: boolean, marketStart?: string, marketEnd?: string, newTradeCutoff?: string|null }|null} instrumentHoursOverride
 */
export async function checkMarketAccess(market, action = 'open', instrumentHoursOverride = null) {
  const m = String(market || 'equity').toLowerCase();
  const act = action === 'close' ? 'close' : 'open';
  const map = await loadSettingsMap();
  const now = new Date();
  const istDate = getISTDate(now);
  const istDay = getISTDayOfWeek(now);
  const { minutesSinceMidnight } = getISTTime(now);
  const istTime = getISTTime(now);
  const weekend = istDay === 0 || istDay === 6;

  // ── Crypto: 24/7 except halt ─────────────────────────────
  if (m === 'crypto') {
    if (flagOn(map, 'crypto_trading_halted') || !flagOn(map, 'binance_enabled')) {
      const msg = flagOn(map, 'crypto_trading_halted')
        ? 'Crypto trading is halted by admin.'
        : 'Crypto market is disabled.';
      return deny(msg, flagOn(map, 'crypto_trading_halted') ? 'halted' : 'disabled', { istTime, istDate, session: 'crypto' });
    }
    return allow({
      canOpen: true,
      canClose: true,
      message: 'Crypto market open (24/7).',
      session: 'crypto',
      istTime,
      istDate,
    });
  }

  // ── Equity (NSE/BSE Batch 1) ──────────────────────────────
  if (m === 'equity') {
    if (flagOn(map, 'equity_trading_halted')) {
      return deny('Indian equity trading is halted by admin.', 'halted', { istTime, istDate });
    }
    if (
      holidayActive(map, 'today_holiday', 'today_holiday_date', istDate)
      || holidayActive(map, 'equity_today_holiday', 'equity_today_holiday_date', istDate)
    ) {
      return deny('Indian equity market is closed: holiday.', 'today_holiday', { istTime, istDate });
    }
    if (flagOn(map, 'weekend_holiday') && weekend) {
      return deny('Indian equity market is closed: weekend holiday.', 'weekend_holiday', { istTime, istDate });
    }
    const start = parseTime(map.market_start_1) ?? parseTime('09:30');
    const end = parseTime(map.market_end_1) ?? parseTime('15:30');
    const cutoff = parseTime(map.market_new_trade_cutoff_1);
    if (!isInSessionWindow(minutesSinceMidnight, start, end)) {
      return deny('Market is closed: Outside equity trading hours.', 'outside_hours', {
        istTime,
        istDate,
        window: { start: formatMinutes(start), end: formatMinutes(end) },
      });
    }
    const closeOnly = isInCloseOnlyZone(minutesSinceMidnight, start, end, cutoff);
    if (act === 'open' && closeOnly) {
      return {
        ...allow({
          canOpen: false,
          canClose: true,
          message: `New trades stopped after ${formatMinutes(cutoff)}. You can still close positions until ${formatMinutes(end)}.`,
          reason: 'new_trade_cutoff',
          session: 'equity',
          window: { start: formatMinutes(start), end: formatMinutes(end) },
          cutoff: formatMinutes(cutoff),
          batch: 1,
        }),
        istTime,
        istDate,
        allowed: false,
      };
    }
    return {
      ...allow({
        canOpen: true,
        canClose: true,
        message: 'Market open — Equity/Options session (Batch 1).',
        session: 'equity',
        window: { start: formatMinutes(start), end: formatMinutes(end) },
        cutoff: formatMinutes(cutoff),
        batch: 1,
      }),
      istTime,
      istDate,
    };
  }

  // ── MCX (Batch 1 and/or Batch 2) ─────────────────────────
  if (m === 'mcx') {
    if (flagOn(map, 'mcx_trading_halted')) {
      return deny('MCX trading is halted by admin.', 'halted', { istTime, istDate });
    }
    if (
      holidayActive(map, 'today_holiday', 'today_holiday_date', istDate)
      || holidayActive(map, 'mcx_today_holiday', 'mcx_today_holiday_date', istDate)
    ) {
      return deny('MCX market is closed: holiday.', 'today_holiday', { istTime, istDate });
    }
    if (flagOn(map, 'weekend_holiday') && weekend) {
      return deny('MCX market is closed: weekend holiday.', 'weekend_holiday', { istTime, istDate });
    }

    const start1 = parseTime(map.market_start_1) ?? parseTime('09:30');
    const end1 = parseTime(map.market_end_1) ?? parseTime('15:30');
    const start2 = parseTime(map.market_start_2) ?? parseTime('17:00');
    const end2 = parseTime(map.market_end_2) ?? parseTime('23:30');
    const cutoff2 = parseTime(map.market_new_trade_cutoff_2);

    const in1 = isInSessionWindow(minutesSinceMidnight, start1, end1);
    const in2 = isInSessionWindow(minutesSinceMidnight, start2, end2);

    if (!in1 && !in2) {
      return deny('Market is closed: Outside MCX trading hours.', 'outside_hours', {
        istTime,
        istDate,
        windows: [
          { start: formatMinutes(start1), end: formatMinutes(end1) },
          { start: formatMinutes(start2), end: formatMinutes(end2) },
        ],
      });
    }

    const batch = in1 ? 1 : 2;
    const start = in1 ? start1 : start2;
    const end = in1 ? end1 : end2;
    // Batch 1 cutoff is equity/NFO only. MCX day session trades until market_end_1.
    const cutoff = in1 ? null : cutoff2;
    const closeOnly = isInCloseOnlyZone(minutesSinceMidnight, start, end, cutoff);

    if (act === 'open' && closeOnly) {
      return {
        ...allow({
          canOpen: false,
          canClose: true,
          message: `New MCX trades stopped after ${formatMinutes(cutoff)}. You can still close until ${formatMinutes(end)}.`,
          reason: 'new_trade_cutoff',
          session: 'mcx',
          window: { start: formatMinutes(start), end: formatMinutes(end) },
          cutoff: formatMinutes(cutoff),
          batch,
        }),
        istTime,
        istDate,
        allowed: false,
      };
    }
    return {
      ...allow({
        canOpen: true,
        canClose: true,
        message: in1
          ? 'Market open — MCX during equity session (Batch 1).'
          : 'Market open — MCX evening session (Batch 2).',
        session: 'mcx',
        window: { start: formatMinutes(start), end: formatMinutes(end) },
        cutoff: formatMinutes(cutoff),
        batch,
      }),
      istTime,
      istDate,
    };
  }

  // ── Timed international markets ──────────────────────────
  const intl = {
    forex: {
      label: 'Forex',
      enabledKey: 'forex_enabled',
      haltKey: 'forex_trading_halted',
      holidayKey: 'forex_today_holiday',
      holidayDateKey: 'forex_today_holiday_date',
      weekendKey: 'forex_weekend_holiday',
      startKey: 'forex_market_start',
      endKey: 'forex_market_end',
      cutoffKey: 'forex_new_trade_cutoff',
      defaultStart: '05:30',
      defaultEnd: '02:30',
    },
    comex: {
      label: 'COMEX',
      enabledKey: 'comex_enabled',
      haltKey: 'comex_trading_halted',
      holidayKey: 'comex_today_holiday',
      holidayDateKey: 'comex_today_holiday_date',
      weekendKey: null,
      startKey: 'comex_market_start',
      endKey: 'comex_market_end',
      cutoffKey: 'comex_new_trade_cutoff',
      defaultStart: '19:00',
      defaultEnd: '02:30',
    },
    indices: {
      label: 'Indices',
      enabledKey: 'indices_enabled',
      haltKey: 'indices_trading_halted',
      holidayKey: 'indices_today_holiday',
      holidayDateKey: 'indices_today_holiday_date',
      weekendKey: null,
      startKey: 'indices_market_start',
      endKey: 'indices_market_end',
      cutoffKey: 'indices_new_trade_cutoff',
      defaultStart: '19:00',
      defaultEnd: '01:30',
    },
    us_stocks: {
      label: 'US Stocks',
      enabledKey: 'us_stocks_enabled',
      haltKey: 'us_stocks_trading_halted',
      holidayKey: 'us_stocks_today_holiday',
      holidayDateKey: 'us_stocks_today_holiday_date',
      weekendKey: 'us_stocks_weekend_holiday',
      startKey: 'us_stocks_market_start',
      endKey: 'us_stocks_market_end',
      cutoffKey: 'us_stocks_new_trade_cutoff',
      defaultStart: '19:00',
      defaultEnd: '01:30',
    },
  }[m];

  if (!intl) {
    return deny('Unknown market segment.', 'unknown', { istTime, istDate });
  }

  if (flagOn(map, intl.haltKey)) {
    return deny(`${intl.label} trading is halted by admin.`, 'halted', { istTime, istDate, session: m });
  }
  if (!flagOn(map, intl.enabledKey)) {
    return deny(`${intl.label} market is disabled.`, 'disabled', { istTime, istDate, session: m });
  }
  if (holidayActive(map, intl.holidayKey, intl.holidayDateKey, istDate)) {
    return deny(`${intl.label} market is closed: holiday.`, 'today_holiday', { istTime, istDate, session: m });
  }
  if (intl.weekendKey && flagOn(map, intl.weekendKey) && weekend) {
    return deny(`${intl.label} market is closed: weekend holiday.`, 'weekend_holiday', { istTime, istDate, session: m });
  }

  const useCustomHours = !!(instrumentHoursOverride?.useCustomHours
    && instrumentHoursOverride.marketStart
    && instrumentHoursOverride.marketEnd);
  const start = useCustomHours
    ? parseTime(instrumentHoursOverride.marketStart)
    : (parseTime(map[intl.startKey]) ?? parseTime(intl.defaultStart));
  const end = useCustomHours
    ? parseTime(instrumentHoursOverride.marketEnd)
    : (parseTime(map[intl.endKey]) ?? parseTime(intl.defaultEnd));
  const cutoff = useCustomHours && instrumentHoursOverride.newTradeCutoff
    ? parseTime(instrumentHoursOverride.newTradeCutoff)
    : parseTime(map[intl.cutoffKey]);

  if (!isInSessionWindow(minutesSinceMidnight, start, end)) {
    return deny(`${intl.label} market is closed: Outside trading hours.`, 'outside_hours', {
      istTime,
      istDate,
      session: m,
      window: { start: formatMinutes(start), end: formatMinutes(end) },
      customHours: useCustomHours || undefined,
    });
  }

  const closeOnly = isInCloseOnlyZone(minutesSinceMidnight, start, end, cutoff);
  if (act === 'open' && closeOnly) {
    return {
      ...allow({
        canOpen: false,
        canClose: true,
        message: `New ${intl.label} trades stopped after ${formatMinutes(cutoff)}. You can still close until ${formatMinutes(end)}.`,
        reason: 'new_trade_cutoff',
        session: m,
        window: { start: formatMinutes(start), end: formatMinutes(end) },
        cutoff: formatMinutes(cutoff),
      }),
      istTime,
      istDate,
      allowed: false,
    };
  }

  return {
    ...allow({
      canOpen: true,
      canClose: true,
      message: useCustomHours
        ? `${intl.label} market open (instrument hours).`
        : `${intl.label} market open.`,
      session: m,
      window: { start: formatMinutes(start), end: formatMinutes(end) },
      cutoff: formatMinutes(cutoff),
      customHours: useCustomHours || undefined,
    }),
    istTime,
    istDate,
  };
}

/**
 * Legacy admin summary (Indian batch view) + per-market snapshot.
 */
export async function getMarketStatus() {
  const nowMs = Date.now();
  if (marketStatusCache.value && nowMs - marketStatusCache.at < MARKET_STATUS_TTL_MS) {
    return marketStatusCache.value;
  }

  const equity = await checkMarketAccess('equity', 'open');
  const mcx = await checkMarketAccess('mcx', 'open');
  const open = !!(equity.open || mcx.open);
  const session = equity.open ? 'equity' : (mcx.open ? 'mcx' : null);

  let message = 'Market is closed: Outside trading hours.';
  let reason = 'outside_hours';
  if (equity.canOpen) {
    message = equity.message;
    reason = null;
  } else if (mcx.canOpen) {
    message = mcx.message;
    reason = null;
  } else if (equity.canClose || mcx.canClose) {
    message = equity.canClose ? equity.message : mcx.message;
    reason = 'new_trade_cutoff';
  } else if (equity.reason === 'today_holiday' || mcx.reason === 'today_holiday') {
    message = 'Market is closed: Today is marked as holiday.';
    reason = 'today_holiday';
  } else if (equity.reason === 'weekend_holiday' || mcx.reason === 'weekend_holiday') {
    message = 'Market is closed: Weekend holiday.';
    reason = 'weekend_holiday';
  } else if (equity.reason === 'halted' || mcx.reason === 'halted') {
    message = equity.reason === 'halted' ? equity.message : mcx.message;
    reason = 'halted';
  }

  const result = {
    open,
    canOpen: !!(equity.canOpen || mcx.canOpen),
    canClose: !!(equity.canClose || mcx.canClose),
    session,
    message,
    reason: reason || undefined,
    batch: equity.batch || mcx.batch || null,
    istTime: equity.istTime || getISTTime(),
    istDate: equity.istDate || getISTDate(),
    markets: {
      equity,
      mcx,
      forex: await checkMarketAccess('forex', 'open'),
      comex: await checkMarketAccess('comex', 'open'),
      indices: await checkMarketAccess('indices', 'open'),
      us_stocks: await checkMarketAccess('us_stocks', 'open'),
      crypto: await checkMarketAccess('crypto', 'open'),
    },
  };

  marketStatusCache = { at: nowMs, value: result };
  return result;
}

export function invalidateMarketStatusCache() {
  marketStatusCache = { at: 0, value: null };
  settingsCache = { at: 0, map: null };
}

/**
 * @param {'equity'|'mcx'} segment
 * @param {'open'|'close'} action
 */
export async function isMarketOpenForSegment(segment, action = 'open') {
  const result = await checkMarketAccess(segment === 'mcx' ? 'mcx' : 'equity', action);
  return {
    allowed: action === 'close' ? result.canClose : result.canOpen,
    canOpen: result.canOpen,
    canClose: result.canClose,
    open: result.open,
    message: result.message,
    reason: result.reason,
    session: result.session ?? null,
  };
}

export async function isMarketOpenForEquity(action = 'open') {
  const result = await isMarketOpenForSegment('equity', action);
  return { allowed: result.allowed, message: result.message, canOpen: result.canOpen, canClose: result.canClose, reason: result.reason };
}

export async function isMarketOpenForMcx(action = 'open') {
  const result = await isMarketOpenForSegment('mcx', action);
  return { allowed: result.allowed, message: result.message, canOpen: result.canOpen, canClose: result.canClose, reason: result.reason };
}

export async function isMarketOpenForOptionInstrument(optionInstrumentId, action = 'open') {
  const id = Number(optionInstrumentId);
  if (!Number.isFinite(id) || id <= 0) {
    return { allowed: false, message: 'Invalid option instrument' };
  }

  const now = Date.now();
  let isMcx;
  const cached = optionMcxCache.get(id);
  if (cached && now - cached.at < OPTION_MCX_TTL_MS) {
    isMcx = cached.isMcx;
  } else {
    const rows = await query('SELECT is_mcx FROM option_instruments WHERE id = ?', [id]);
    if (!rows?.length) {
      return { allowed: false, message: 'Invalid option instrument' };
    }
    isMcx = !!(rows[0].is_mcx);
    optionMcxCache.set(id, { isMcx, at: now });
  }

  return isMarketOpenForSegment(isMcx ? 'mcx' : 'equity', action);
}

/** Map route/market names to checkMarketAccess segment keys. */
export function normalizeMarketKey(market) {
  const m = String(market || '').toLowerCase();
  // marketGtt "stocks" = Indian NSE (instruments table), not US stocks.
  if (m === 'stocks') return 'equity';
  if (m === 'us-stocks' || m === 'us_stock') return 'us_stocks';
  if (m === 'crypto') return 'crypto';
  if (m === 'forex' || m === 'comex' || m === 'indices' || m === 'us_stocks') return m;
  if (m === 'equity' || m === 'mcx') return m;
  return m;
}

/**
 * Sell may close a long and/or open a short.
 * During new-trade cutoff, only pure closes (sellQty <= longQty) are allowed.
 */
export async function assertSellAllowedDuringSession(market, { longQty = 0, sellQty = 0 } = {}) {
  const open = await checkMarketAccess(market, 'open');
  if (open.canOpen) return { ok: true, ...open };
  const close = await checkMarketAccess(market, 'close');
  if (!close.canClose) {
    return { ok: false, message: close.message || 'Market is closed.', ...close };
  }
  const long = Math.max(0, Number(longQty) || 0);
  const sell = Math.max(0, Number(sellQty) || 0);
  if (sell > long) {
    return {
      ok: false,
      message: open.message || 'New trades stopped — you can only close or reduce existing positions.',
      ...open,
    };
  }
  return { ok: true, ...close };
}

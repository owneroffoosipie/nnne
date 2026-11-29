/**
 * Resolves valid Kite historical from/to for charts (IST).
 * Handles pre-market, weekends, DB holidays, and after-hours — always from <= to.
 */
import { query } from '../db/index.js';
import { formatKiteDateTime } from './chartIntervals.js';
import { isInSessionWindow } from './marketStatus.js';

function getISTDate(now = new Date()) {
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function getISTDayOfWeek(dateStr) {
  const d = new Date(`${dateStr}T12:00:00+05:30`);
  return d.getUTCDay();
}

function getISTMinutes(now = new Date()) {
  const str = now.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
  const [h, m] = str.split(':').map(Number);
  return h * 60 + m;
}

function parseTime(str) {
  if (!str) return 0;
  const [h, m] = String(str).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function toDateStr(val) {
  if (!val) return null;
  if (val instanceof Date) {
    return val.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  }
  return String(val).slice(0, 10);
}

function istDateTime(dateStr, timeStr) {
  const [h, m] = String(timeStr || '00:00').split(':');
  return new Date(`${dateStr}T${String(h).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}:00+05:30`);
}

function formatSessionLabel(dateStr) {
  const d = new Date(`${dateStr}T12:00:00+05:30`);
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  });
}

async function loadMarketContext() {
  const rows = await query('SELECT `key`, `value` FROM app_settings');
  const settings = {
    market_start_1: '09:30',
    market_end_1: '15:30',
    market_start_2: '17:00',
    market_end_2: '23:30',
    weekend_holiday: '1',
    today_holiday: '0',
    today_holiday_date: null,
  };
  rows.forEach(({ key, value }) => { settings[key] = value ?? ''; });

  let holidayDates = new Set();
  let holidayNames = new Map();
  try {
    const holidays = await query('SELECT holiday_date, name FROM market_holidays');
    for (const row of holidays) {
      const ds = toDateStr(row.holiday_date);
      if (ds) {
        holidayDates.add(ds);
        holidayNames.set(ds, row.name);
      }
    }
  } catch (err) {
    if (err?.code !== 'ER_NO_SUCH_TABLE') throw err;
  }

  return { settings, holidayDates, holidayNames };
}

export function isTradingDay(dateStr, { settings, holidayDates }) {
  const day = getISTDayOfWeek(dateStr);
  if (settings.weekend_holiday === '1' && (day === 0 || day === 6)) return false;
  if (holidayDates.has(dateStr)) return false;
  if (settings.today_holiday === '1' && settings.today_holiday_date === dateStr) return false;
  return true;
}

export function findPreviousTradingDay(fromDateStr, ctx, maxDays = 21) {
  let d = new Date(`${fromDateStr}T12:00:00+05:30`);
  for (let i = 0; i < maxDays; i++) {
    d.setDate(d.getDate() - 1);
    const ds = getISTDate(d);
    if (isTradingDay(ds, ctx)) return ds;
  }
  return fromDateStr;
}

function sessionBounds(dateStr, session) {
  return {
    from: istDateTime(dateStr, session.start),
    to: istDateTime(dateStr, session.end),
  };
}

/** MCX has two daily sessions (Batch 1 = equity hours, Batch 2 = evening). */
function resolveMcxSession(settings, minutes, opts = {}) {
  const start1 = settings.market_start_1 || '09:30';
  const end1 = settings.market_end_1 || '15:30';
  const start2 = settings.market_start_2 || '17:00';
  const end2 = settings.market_end_2 || '23:30';
  const start1Min = parseTime(start1);
  const end1Min = parseTime(end1);
  const start2Min = parseTime(start2);
  const end2Min = parseTime(end2);

  if (opts.mcxBatch === 1) {
    return { start: start1, end: end1, batch: 1, key: 'mcx' };
  }
  if (opts.mcxBatch === 2) {
    return { start: start2, end: end2, batch: 2, key: 'mcx' };
  }

  const in1 = isInSessionWindow(minutes, start1Min, end1Min);
  const in2 = isInSessionWindow(minutes, start2Min, end2Min);

  if (in1) return { start: start1, end: end1, batch: 1, key: 'mcx' };
  if (in2) return { start: start2, end: end2, batch: 2, key: 'mcx' };

  // Gap between day and evening sessions — show the day session that just closed.
  if (minutes > end1Min && minutes < start2Min) {
    return { start: start1, end: end1, batch: 1, key: 'mcx' };
  }
  // After evening close — last completed session was Batch 2.
  if (minutes > end2Min) {
    return { start: start2, end: end2, batch: 2, key: 'mcx' };
  }
  // Before day open — previous context is Batch 2 from prior calendar day.
  if (minutes < start1Min) {
    return { start: start2, end: end2, batch: 2, key: 'mcx' };
  }

  return { start: start1, end: end1, batch: 1, key: 'mcx' };
}

/**
 * @param {Date} [now]
 * @param {{ isMcx?: boolean, sessionDate?: string, mcxBatch?: number }} [opts] — force a specific session date / MCX batch
 */
export async function resolveChartWindow(now = new Date(), opts = {}) {
  const ctx = await loadMarketContext();
  const { settings, holidayDates, holidayNames } = ctx;

  const minutes = getISTMinutes(now);
  const session = opts.isMcx
    ? resolveMcxSession(settings, minutes, { mcxBatch: opts.mcxBatch })
    : { start: settings.market_start_1, end: settings.market_end_1, batch: 1, key: 'equity' };

  const istDate = opts.sessionDate || getISTDate(now);
  const startMin = parseTime(session.start);
  const endMin = parseTime(session.end);

  const build = (sessionDate, from, to, isLiveAllowed, reason, sessionLabel) => {
    // Equity sessions are same-calendar-day. If end <= start (e.g. admin set
    // market_end_1 to "03:30" instead of "15:30"), charts collapse to 1 candle.
    if (from.getTime() >= to.getTime()) {
      const fallbackEnd = opts.isMcx ? '23:30' : '15:30';
      console.warn(
        `[resolveChartWindow] Invalid session window ${formatKiteDateTime(from)} → ${formatKiteDateTime(to)}; ` +
          `using end ${fallbackEnd}. Check market_start/end settings.`
      );
      to = istDateTime(sessionDate, fallbackEnd);
      if (from.getTime() >= to.getTime()) {
        to = new Date(from.getTime() + 60 * 60 * 1000);
      }
    }
    return {
      sessionDate,
      from,
      to,
      fromStr: formatKiteDateTime(from),
      toStr: formatKiteDateTime(to),
      isLiveAllowed,
      reason,
      sessionLabel,
      holidayName: holidayNames.get(sessionDate) || null,
      mcxBatch: opts.isMcx ? session.batch : null,
      sessionStart: session.start,
      sessionEnd: session.end,
    };
  };

  if (opts.sessionDate) {
    const b = sessionBounds(istDate, session);
    return build(
      istDate,
      b.from,
      b.to,
      false,
      'fallback',
      `Session · ${formatSessionLabel(istDate)}`
    );
  }

  if (isTradingDay(istDate, ctx)) {
    const b = sessionBounds(istDate, session);

    if (minutes < startMin) {
      const last = findPreviousTradingDay(istDate, ctx);
      const lb = sessionBounds(last, session);
      return build(
        last,
        lb.from,
        lb.to,
        false,
        'pre_market',
        `Last session · ${formatSessionLabel(last)}`
      );
    }

    if (minutes >= startMin && minutes <= endMin) {
      return build(
        istDate,
        b.from,
        now,
        true,
        'open',
        'Today · live'
      );
    }

    return build(
      istDate,
      b.from,
      b.to,
      false,
      'after_close',
      `Today · closed (${formatSessionLabel(istDate)})`
    );
  }

  const last = findPreviousTradingDay(istDate, ctx);
  const lb = sessionBounds(last, session);
  const holidayName = holidayNames.get(istDate);
  const label = holidayName
    ? `Holiday (${holidayName}) · ${formatSessionLabel(last)}`
    : `Last session · ${formatSessionLabel(last)}`;

  return build(last, lb.from, lb.to, false, 'non_trading_day', label);
}

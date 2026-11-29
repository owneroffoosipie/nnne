/**
 * User realized P&L report from closed trades (IST date ranges).
 */
import { fetchAdminTradeHistory } from './tradeHistory.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function todayIst() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function isValidIsoDate(s) {
  return ISO_DATE.test(String(s || '').trim());
}

function addIstDays(isoDate, deltaDays) {
  const d = new Date(`${isoDate}T12:00:00+05:30`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function startOfWeekIst(isoDate) {
  const d = new Date(`${isoDate}T12:00:00+05:30`);
  const day = d.getUTCDay();
  const back = day === 0 ? 6 : day - 1;
  return addIstDays(isoDate, -back);
}

function startOfMonthIst(isoDate) {
  const [y, m] = String(isoDate).split('-');
  return `${y}-${m}-01`;
}

export function resolvePnlReportRange(period, customFrom, customTo) {
  const p = String(period || 'day').toLowerCase();
  const today = todayIst();

  if (p === 'custom') {
    const from = isValidIsoDate(customFrom) ? String(customFrom).trim() : null;
    const to = isValidIsoDate(customTo) ? String(customTo).trim() : null;
    if (!from || !to) {
      const err = new Error('Custom range requires from and to (YYYY-MM-DD).');
      err.status = 400;
      throw err;
    }
    if (from > to) {
      const err = new Error('From date must be on or before to date.');
      err.status = 400;
      throw err;
    }
    return { period: 'custom', dateFrom: from, dateTo: to };
  }

  if (p === 'week') {
    return { period: 'week', dateFrom: startOfWeekIst(today), dateTo: today };
  }

  if (p === 'month') {
    return { period: 'month', dateFrom: startOfMonthIst(today), dateTo: today };
  }

  return { period: 'day', dateFrom: today, dateTo: today };
}

function tradeIstDay(trade) {
  const raw = trade.exitTime || trade.logTime;
  if (!raw) return 'unknown';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

function slimTrade(t) {
  const pnl = t.pnl != null && Number.isFinite(Number(t.pnl)) ? Number(t.pnl) : null;
  return {
    id: t.id,
    instrumentName: t.instrumentName || '—',
    segment: t.segment || 'option',
    side: t.side || 'BUY',
    quantity: t.quantity ?? null,
    entryPrice: t.entryPrice ?? null,
    exitPrice: t.exitPrice ?? null,
    pnl,
    exitTime: t.exitTime || t.logTime,
    closeReasonLabel: t.closeReasonLabel || null,
  };
}

export async function buildUserPnlReport(queryFn, userId, { period = 'day', from = null, to = null } = {}) {
  const range = resolvePnlReportRange(period, from, to);
  const allTrades = [];
  let page = 1;
  let totalPages = 1;

  do {
    const result = await fetchAdminTradeHistory(queryFn, {
      userId,
      status: 'closed',
      dateFrom: range.dateFrom,
      dateTo: range.dateTo,
      page,
      limit: 100,
    });
    allTrades.push(...(result.trades || []));
    totalPages = result.pagination?.totalPages || 1;
    page += 1;
  } while (page <= totalPages && page <= 50);

  let totalPnl = 0;
  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  const byDayMap = new Map();

  for (const t of allTrades) {
    const pnl = t.pnl != null && Number.isFinite(Number(t.pnl)) ? Number(t.pnl) : 0;
    totalPnl += pnl;
    if (pnl > 0) wins += 1;
    else if (pnl < 0) losses += 1;
    else breakeven += 1;

    const day = tradeIstDay(t);
    if (day === 'unknown') continue;
    const bucket = byDayMap.get(day) || { date: day, pnl: 0, trades: 0, wins: 0, losses: 0 };
    bucket.pnl += pnl;
    bucket.trades += 1;
    if (pnl > 0) bucket.wins += 1;
    else if (pnl < 0) bucket.losses += 1;
    byDayMap.set(day, bucket);
  }

  const byDay = [...byDayMap.values()]
    .map((b) => ({
      ...b,
      pnl: round2(b.pnl),
    }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  const tradeCount = allTrades.length;
  const winRate = tradeCount > 0 ? round2((wins / tradeCount) * 100) : 0;

  return {
    period: range.period,
    dateFrom: range.dateFrom,
    dateTo: range.dateTo,
    timezone: 'Asia/Kolkata',
    totalPnl: round2(totalPnl),
    tradeCount,
    wins,
    losses,
    breakeven,
    winRate,
    byDay,
    trades: allTrades.map(slimTrade),
  };
}
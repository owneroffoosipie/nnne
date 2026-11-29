import { Router } from 'express';
import { createKiteClient } from '../lib/kiteClient.js';
import {
  kiteCandleToBar,
  KITE_INTERVAL_MAP,
  parseInterval,
} from '../lib/chartIntervals.js';
import {
  resolveChartWindow,
  findPreviousTradingDay,
} from '../lib/resolveChartWindow.js';
import { enqueueChartHistory } from '../lib/chartHistoryQueue.js';
import { chartDaysForInterval } from '../lib/chartConfig.js';
import { query } from '../db/index.js';
import { isPremiumRequired, getUserSubscription } from '../lib/subscription.js';
import { scheduleUserIpTrack } from '../lib/userIp.js';
import { verifyAuthToken } from '../lib/authSessions.js';

const router = Router();

function requireAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No token provided' });
  verifyAuthToken(token)
    .then((payload) => {
      req.userId = payload.userId;
      req.impersonation = !!payload.impersonation;
      scheduleUserIpTrack(req);
      next();
    })
    .catch((err) => {
      if (err?.code === 'ACCOUNT_BLOCKED') {
        return res.status(403).json({
          error: err.message || 'Your account has been blocked. Please contact support.',
          code: 'ACCOUNT_BLOCKED',
        });
      }
      if (err?.code === 'SESSION_REVOKED') {
        return res.status(401).json({
          error: 'Logged out because this account signed in on another device',
          code: 'SESSION_REVOKED',
        });
      }
      return res.status(401).json({ error: 'Invalid or expired token' });
    });
}

async function requirePaperPremium(req, res, next) {
  try {
    if (!(await isPremiumRequired(req.userId))) return next();
    const subscription = await getUserSubscription(req.userId);
    return res.status(403).json({
      error: 'Premium subscription required to view charts in paper mode',
      code: 'PREMIUM_REQUIRED',
      subscription,
    });
  } catch (err) {
    console.error('[chart/requirePaperPremium]', err);
    return res.status(500).json({ error: 'Subscription check failed' });
  }
}

async function loadHolidayContext() {
  const rows = await query('SELECT `key`, `value` FROM app_settings');
  const settings = {
    weekend_holiday: '1',
    today_holiday: '0',
    today_holiday_date: null,
  };
  rows.forEach(({ key, value }) => { settings[key] = value ?? ''; });

  const holidayDates = new Set();
  try {
    const holidays = await query('SELECT holiday_date FROM market_holidays');
    for (const row of holidays) {
      const ds = row.holiday_date instanceof Date
        ? row.holiday_date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
        : String(row.holiday_date).slice(0, 10);
      if (ds) holidayDates.add(ds);
    }
  } catch (err) {
    if (err?.code !== 'ER_NO_SUCH_TABLE') throw err;
  }
  return { settings, holidayDates };
}

function chartSessionMeta(window) {
  return {
    mcxBatch: window.mcxBatch ?? null,
    sessionStart: window.sessionStart ?? null,
    sessionEnd: window.sessionEnd ?? null,
  };
}

async function fetchHistoricalBars(kite, instrumentToken, kiteInterval, fromStr, toStr) {
  return enqueueChartHistory(
    async () => {
      const raw = await kite.getHistoricalData(instrumentToken, kiteInterval, fromStr, toStr);
      return (raw || []).map(kiteCandleToBar).filter((b) => b.open != null && !isNaN(b.open));
    },
    { priority: "high" }
  );
}

const BARS_PER_TRADING_DAY = { 1: 375, 5: 75, 15: 25, 60: 7, D: 1 };

function estimateBarCount(intervalKey, dayCount) {
  const perDay = BARS_PER_TRADING_DAY[intervalKey] ?? 25;
  return perDay * Math.max(1, dayCount);
}

function mergeBars(a, b) {
  const map = new Map();
  for (const bar of [...a, ...b]) {
    if (bar?.time != null) map.set(bar.time, bar);
  }
  return [...map.values()].sort((x, y) => x.time - y.time);
}

function formatSessionDateLabel(dateStr) {
  const d = new Date(`${dateStr}T12:00:00+05:30`);
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  });
}

async function fetchBulkBarsForWindow(
  kite,
  instrumentToken,
  kiteInterval,
  intervalKey,
  latestWindow,
  maxDays,
  windowOpts,
  ctx,
) {
  const mcxBatchResolved = latestWindow.mcxBatch ?? windowOpts.mcxBatch;
  let oldestDate = latestWindow.sessionDate;
  for (let i = 1; i < maxDays; i += 1) {
    oldestDate = findPreviousTradingDay(oldestDate, ctx);
  }
  const fromWin = await resolveChartWindow(new Date(), {
    ...windowOpts,
    sessionDate: oldestDate,
    mcxBatch: mcxBatchResolved,
  });

  const estBars = estimateBarCount(intervalKey, maxDays);

  if (estBars > 1900 && maxDays > 1) {
    const firstHalf = Math.ceil(maxDays / 2);
    let recentAnchor = latestWindow.sessionDate;
    for (let i = 1; i < firstHalf; i += 1) {
      recentAnchor = findPreviousTradingDay(recentAnchor, ctx);
    }
    let olderAnchor = recentAnchor;
    for (let i = 0; i < maxDays - firstHalf; i += 1) {
      olderAnchor = findPreviousTradingDay(olderAnchor, ctx);
    }
    const recentWin = await resolveChartWindow(new Date(), {
      ...windowOpts,
      sessionDate: recentAnchor,
      mcxBatch: mcxBatchResolved,
    });
    const olderWin = await resolveChartWindow(new Date(), {
      ...windowOpts,
      sessionDate: olderAnchor,
      mcxBatch: mcxBatchResolved,
    });
    const dayBeforeRecent = findPreviousTradingDay(recentAnchor, ctx);
    const bridgeWin = await resolveChartWindow(new Date(), {
      ...windowOpts,
      sessionDate: dayBeforeRecent,
      mcxBatch: mcxBatchResolved,
    });
    const older = await fetchHistoricalBars(
      kite,
      instrumentToken,
      kiteInterval,
      olderWin.fromStr,
      bridgeWin.toStr,
    );
    const recent = await fetchHistoricalBars(
      kite,
      instrumentToken,
      kiteInterval,
      recentWin.fromStr,
      latestWindow.toStr,
    );
    return { bars: mergeBars(older, recent), oldestDate, fromWin };
  }

  const bars = await fetchHistoricalBars(
    kite,
    instrumentToken,
    kiteInterval,
    fromWin.fromStr,
    latestWindow.toStr,
  );
  return { bars, oldestDate, fromWin };
}

/**
 * GET /api/chart/history/bulk?token=&interval=15&mcx=
 * One (or two) Kite historical calls for the full configured day range — avoids N round-trips from the browser.
 */
router.get('/history/bulk', requireAuth, requirePaperPremium, async (req, res) => {
  try {
    const instrumentToken = String(req.query.token || '').trim();
    const intervalKey = parseInterval(req.query.interval || '15');
    const maxDays = chartDaysForInterval(intervalKey);
    const isMcx = req.query.mcx === '1' || req.query.mcx === 'true';
    const mcxBatchRaw = Number(req.query.mcxBatch);
    const mcxBatch = mcxBatchRaw === 1 || mcxBatchRaw === 2 ? mcxBatchRaw : undefined;
    if (!instrumentToken) return res.status(400).json({ error: 'token is required' });
    if (!intervalKey) return res.status(400).json({ error: 'Invalid interval' });

    const kiteInterval = KITE_INTERVAL_MAP[intervalKey];
    let kite;
    try {
      kite = await createKiteClient();
    } catch (e) {
      const msg = String(e?.message || '');
      const friendly =
        msg.includes('credentials') || msg.includes('Access Token')
          ? 'Kite access token missing or expired. Update it in Admin → Settings → Kite API.'
          : msg || 'Kite is not available';
      return res.status(503).json({ error: friendly, code: 'KITE_UNAVAILABLE' });
    }
    const ctx = await loadHolidayContext();
    const windowOpts = { isMcx, mcxBatch };

    let latestWindow = await resolveChartWindow(new Date(), windowOpts);
    let { bars, oldestDate, fromWin } = await fetchBulkBarsForWindow(
      kite,
      instrumentToken,
      kiteInterval,
      intervalKey,
      latestWindow,
      maxDays,
      windowOpts,
      ctx,
    );

    if (bars.length === 0) {
      let walkDate = latestWindow.sessionDate;
      for (let i = 0; i < maxDays + 2 && bars.length === 0; i += 1) {
        const prev = findPreviousTradingDay(walkDate, ctx);
        if (!prev || prev === walkDate) break;
        walkDate = prev;
        latestWindow = await resolveChartWindow(new Date(), {
          ...windowOpts,
          sessionDate: walkDate,
          mcxBatch: latestWindow.mcxBatch ?? mcxBatch,
        });
        latestWindow.isLiveAllowed = false;
        latestWindow.reason = 'fallback_empty';
        ({ bars, oldestDate, fromWin } = await fetchBulkBarsForWindow(
          kite,
          instrumentToken,
          kiteInterval,
          intervalKey,
          latestWindow,
          maxDays,
          windowOpts,
          ctx,
        ));
      }
    }

    let sessionLabel = latestWindow.sessionLabel;
    if (bars.length > 0 && oldestDate !== latestWindow.sessionDate) {
      sessionLabel = `${formatSessionDateLabel(oldestDate)} – ${formatSessionDateLabel(latestWindow.sessionDate)} · ${maxDays} trading days`;
    }

    if (bars.length === 0) {
      return res.json({
        token: instrumentToken,
        interval: intervalKey,
        bars: [],
        sessionDate: latestWindow.sessionDate,
        maxDays,
        sessionLabel,
        isLiveAllowed: false,
        bulk: true,
        daysLoaded: 0,
        message: 'No chart data available for this instrument.',
        ...chartSessionMeta(latestWindow),
      });
    }

    res.json({
      token: instrumentToken,
      interval: intervalKey,
      bars,
      sessionDate: latestWindow.sessionDate,
      maxDays,
      sessionLabel,
      isLiveAllowed: latestWindow.isLiveAllowed,
      bulk: true,
      daysLoaded: maxDays,
      from: fromWin.fromStr,
      to: latestWindow.toStr,
      ...chartSessionMeta(latestWindow),
    });
  } catch (err) {
    console.error('[chart/history/bulk]', err);
    const msg = err?.message || 'Failed to fetch chart history';
    if (/from date cannot be after to date/i.test(msg)) {
      return res.status(400).json({ error: 'Invalid chart time range. Please try again.' });
    }
    if (/too many requests|rate limit|429/i.test(msg)) {
      return res.status(429).json({ error: 'Chart data busy — please wait a moment and retry.' });
    }
    res.status(500).json({ error: msg });
  }
});

/**
 * GET /api/chart/history?token=&interval=15&sessionDate=YYYY-MM-DD
 * Primary load: latest active session. Pass sessionDate for prior sessions (client merges up to maxDays).
 */
router.get('/history', requireAuth, requirePaperPremium, async (req, res) => {
  try {
    const instrumentToken = String(req.query.token || '').trim();
    const intervalKey = parseInterval(req.query.interval || '15');
    const maxDays = chartDaysForInterval(intervalKey);
    const isMcx = req.query.mcx === '1' || req.query.mcx === 'true';
    const requestedSession = String(req.query.sessionDate || '').trim();
    const mcxBatchRaw = Number(req.query.mcxBatch);
    const mcxBatch = mcxBatchRaw === 1 || mcxBatchRaw === 2 ? mcxBatchRaw : undefined;
    if (!instrumentToken) return res.status(400).json({ error: 'token is required' });
    if (!intervalKey) return res.status(400).json({ error: 'Invalid interval' });
    if (requestedSession && !/^\d{4}-\d{2}-\d{2}$/.test(requestedSession)) {
      return res.status(400).json({ error: 'Invalid sessionDate' });
    }

    const kiteInterval = KITE_INTERVAL_MAP[intervalKey];
    let kite;
    try {
      kite = await createKiteClient();
    } catch (e) {
      const msg = String(e?.message || '');
      const friendly =
        msg.includes('credentials') || msg.includes('Access Token')
          ? 'Kite access token missing or expired. Update it in Admin → Settings → Kite API.'
          : msg || 'Kite is not available';
      return res.status(503).json({ error: friendly, code: 'KITE_UNAVAILABLE' });
    }
    const ctx = await loadHolidayContext();

    const windowOpts = { isMcx, mcxBatch };

    let window = requestedSession
      ? await resolveChartWindow(new Date(), { ...windowOpts, sessionDate: requestedSession })
      : await resolveChartWindow(new Date(), windowOpts);

    let bars = await fetchHistoricalBars(
      kite,
      instrumentToken,
      kiteInterval,
      window.fromStr,
      window.toStr
    );

    // When market is closed / no candles yet today, walk back to the last session that has data.
    if (!requestedSession && bars.length === 0) {
      let walkDate = window.sessionDate;
      for (let i = 0; i < maxDays + 2 && bars.length === 0; i += 1) {
        const prev = findPreviousTradingDay(walkDate, ctx);
        if (!prev || prev === walkDate) break;
        walkDate = prev;
        window = await resolveChartWindow(new Date(), {
          ...windowOpts,
          sessionDate: walkDate,
          mcxBatch: window.mcxBatch ?? mcxBatch,
        });
        bars = await fetchHistoricalBars(
          kite,
          instrumentToken,
          kiteInterval,
          window.fromStr,
          window.toStr
        );
        window.isLiveAllowed = false;
        window.reason = 'fallback_empty';
      }
    }

    const previousSessionDate = findPreviousTradingDay(window.sessionDate, ctx);
    const canLoadPrevious = previousSessionDate !== window.sessionDate;

    if (bars.length === 0) {
      return res.json({
        token: instrumentToken,
        interval: intervalKey,
        bars: [],
        sessionDate: window.sessionDate,
        previousSessionDate: canLoadPrevious ? previousSessionDate : null,
        canLoadPrevious,
        maxDays,
        sessionLabel: window.sessionLabel,
        isLiveAllowed: false,
        reason: window.reason,
        from: window.fromStr,
        to: window.toStr,
        queueSize: 0,
        message: 'No chart data available for this instrument.',
        ...chartSessionMeta(window),
      });
    }

    res.json({
      token: instrumentToken,
      interval: intervalKey,
      bars,
      sessionDate: window.sessionDate,
      previousSessionDate: canLoadPrevious ? previousSessionDate : null,
      canLoadPrevious,
      maxDays,
      sessionLabel: requestedSession
        ? `Session · ${window.sessionDate}`
        : window.sessionLabel,
      isLiveAllowed: requestedSession ? false : window.isLiveAllowed,
      reason: window.reason,
      from: window.fromStr,
      to: window.toStr,
      queueSize: 0,
      ...chartSessionMeta(window),
    });
  } catch (err) {
    console.error('[chart/history]', err);
    const msg = err?.message || 'Failed to fetch chart history';
    if (/from date cannot be after to date/i.test(msg)) {
      return res.status(400).json({ error: 'Invalid chart time range. Please try again.' });
    }
    if (/too many requests|rate limit|429/i.test(msg)) {
      return res.status(429).json({ error: 'Chart data busy — please wait a moment and retry.' });
    }
    res.status(500).json({ error: msg });
  }
});

export default router;

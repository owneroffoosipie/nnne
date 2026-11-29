/**
 * Instrument Maintain Monitor
 * Runs once per IST day at admin-configured time (default 23:50), then stays silent.
 * Cleans expired expiries, maintains max_expiries, rebuilds ATM strikes, refreshes futures tokens.
 */
import {
  getInstrumentMaintainSettings,
  getIstNowParts,
  isInstrumentMaintainDue,
  setInstrumentMaintainLastRunDate,
  runInstrumentMaintainAll,
} from './lib/optionInstrumentMaintain.js';
import { pushServiceLog } from './lib/serviceLogBuffer.js';

let intervalId = null;
let isRunning = false;
let lastError = null;
let lastRunSummary = null;
let lastSkipReason = null;
let processing = false;

export function getInstrumentMaintainMonitorSkipReason() {
  return lastSkipReason;
}

export function isInstrumentMaintainMonitorRunning() {
  return isRunning;
}

export function getInstrumentMaintainMonitorLastError() {
  return lastError;
}

export function getInstrumentMaintainMonitorLastRun() {
  return lastRunSummary;
}

async function tick({ force = false, manual = false } = {}) {
  if (processing) {
    lastSkipReason = 'already_running';
    return { ok: false, skipReason: lastSkipReason };
  }

  const cfg = await getInstrumentMaintainSettings();
  const ist = getIstNowParts();

  if (!force) {
    if (cfg.lastRunDate && cfg.lastRunDate === ist.date) {
      lastSkipReason = `already_ran_${ist.date} (next run after tomorrow ${cfg.checkTime} IST)`;
      return { ok: false, skipReason: lastSkipReason };
    }
    if (!isInstrumentMaintainDue(cfg.checkTime, cfg.lastRunDate)) {
      lastSkipReason = `waiting_until_${cfg.checkTime}_IST (now ${String(ist.hour).padStart(2, '0')}:${String(ist.minute).padStart(2, '0')})`;
      return { ok: false, skipReason: lastSkipReason };
    }
  }

  processing = true;
  lastSkipReason = null;
  lastError = null;
  const runLabel = manual ? 'Manual instrument maintain' : 'Scheduled instrument maintain';
  console.log(
    `[instrumentMaintain] ${runLabel} for ${ist.date} at schedule ${cfg.checkTime} IST ` +
      `(now ${String(ist.hour).padStart(2, '0')}:${String(ist.minute).padStart(2, '0')})`
  );
  pushServiceLog('instrument-maintain', 'info', `${runLabel} started`, { date: ist.date });

  try {
    const report = await runInstrumentMaintainAll({ forceCsvRefresh: true });
    await setInstrumentMaintainLastRunDate(ist.date);

    const cleaned = report.results.reduce((n, r) => n + (r.cleaned || 0), 0);
    const added = report.results.reduce((n, r) => n + (r.added || 0), 0);
    const futuresSynced = report.results.reduce((n, r) => n + (r.futuresSynced || 0), 0);
    const strikesUpdated = report.results.reduce((n, r) => n + (r.strikesUpdated || 0), 0);
    const errCount = report.results.reduce((n, r) => n + (r.errors?.length || 0), 0);

    lastRunSummary = {
      date: report.date,
      instrumentCount: report.instrumentCount,
      cleaned,
      added,
      futuresSynced,
      strikesUpdated,
      errorCount: errCount,
      results: report.results,
      fromCache: report.fromCache,
      at: new Date().toISOString(),
    };

    const summaryMsg =
      `${report.instrumentCount} instrument(s): cleaned ${cleaned}, added ${added}, ` +
      `futures synced ${futuresSynced}, strikes updated ${strikesUpdated}` +
      (errCount ? `, ${errCount} warning(s)` : '');
    console.log(`[instrumentMaintain] Done for ${ist.date}: ${summaryMsg}`);
    pushServiceLog('instrument-maintain', errCount ? 'warn' : 'info', `Completed — ${summaryMsg}`, lastRunSummary);

    return { ok: true, lastRun: lastRunSummary, skipReason: null };
  } catch (err) {
    lastError = err?.message || String(err);
    console.error('[instrumentMaintain] Run failed:', lastError);
    pushServiceLog('instrument-maintain', 'error', lastError);
    return { ok: false, skipReason: 'error', error: lastError };
  } finally {
    processing = false;
  }
}

export async function startInstrumentMaintainMonitorService() {
  if (isRunning) {
    return { ok: true, message: 'Instrument maintain monitor already running' };
  }
  isRunning = true;
  lastError = null;
  intervalId = setInterval(() => {
    tick().catch((err) => {
      console.error('[instrumentMaintain] Tick error:', err.message);
      lastError = err.message;
    });
  }, 15000);
  tick().catch((err) => {
    console.error('[instrumentMaintain] Initial tick error:', err.message);
  });
  console.log('[instrumentMaintain] Started (polls every 15s; runs once per IST day at schedule, then silent)');
  return { ok: true, message: 'Instrument maintain monitor started.' };
}

export async function stopInstrumentMaintainMonitorService() {
  if (!isRunning && !intervalId) {
    return { ok: true, message: 'Instrument maintain monitor was not running' };
  }
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  isRunning = false;
  console.log('[instrumentMaintain] Stopped');
  return { ok: true, message: 'Instrument maintain monitor stopped.' };
}

export async function runInstrumentMaintainCheckNow({ force = true } = {}) {
  const result = await tick({ force, manual: true });
  if (!result?.ok) {
    return {
      ok: false,
      skipReason: result?.skipReason || lastSkipReason,
      error: result?.error || lastError,
      message:
        result?.skipReason === 'already_running'
          ? 'Instrument maintain is already in progress'
          : result?.error || result?.skipReason || 'Instrument maintain did not run',
    };
  }
  return { ok: true, lastRun: lastRunSummary, skipReason: null };
}

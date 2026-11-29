/**
 * Daily Kite access-token auto-renew for unattended VPS.
 * Runs inside the backend process (PM2/systemd) — no separate cron needed.
 * Default schedule 06:05 IST (after 6:00 AM token expiry). Retries with backoff on failure.
 */
import {
  getKiteAutoLoginSettings,
  getKiteAutoLoginPublicStatus,
  renewKiteAccessToken,
} from './lib/kiteAutoLogin.js';
import { isCarryForwardDue, getIstNowParts } from './lib/carryForward.js';
import { query } from './db/index.js';
import { pushServiceLog } from './lib/serviceLogBuffer.js';
import * as tickEngine from './tickEngine.js';

/** Fallback if settings missing — admin can override via kite_auto_renew_* keys. */
const DEFAULT_RETRY_MINUTES = 5;
const DEFAULT_MAX_ATTEMPTS = 6;

let intervalId = null;
let isRunning = false;
let lastError = null;
let lastRunSummary = null;
let lastSkipReason = null;
let processing = false;
let ioRef = null;
let lastAttemptAt = 0;
let failCountToday = 0;
let failCountDate = '';
/** Attempts today including the first scheduled try (success resets). */
let attemptCountToday = 0;
let attemptCountDate = '';

export function setKiteRenewalIo(io) {
  ioRef = io;
}

export function isKiteTokenRenewalRunning() {
  return isRunning;
}

export function getKiteTokenRenewalLastError() {
  return lastError;
}

export function getKiteTokenRenewalLastRun() {
  return lastRunSummary;
}

export function getKiteTokenRenewalSkipReason() {
  return lastSkipReason;
}

async function setLastRunDate(dateStr) {
  await query(
    'INSERT INTO app_settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
    ['kite_auto_renew_last_run_date', dateStr]
  );
}

async function restartTicks() {
  const io = ioRef;
  if (!io) return;
  if (tickEngine.isTickServiceRunning()) {
    await tickEngine.stopTickService();
  }
  await tickEngine.startTickService(io);
}

function ensureAttemptDay(istDate) {
  if (attemptCountDate !== istDate) {
    attemptCountDate = istDate;
    attemptCountToday = 0;
    failCountDate = istDate;
    failCountToday = 0;
  }
}

function noteAttempt(istDate) {
  ensureAttemptDay(istDate);
  attemptCountToday += 1;
  lastAttemptAt = Date.now();
}

function noteFailure(istDate) {
  ensureAttemptDay(istDate);
  failCountToday += 1;
  lastAttemptAt = Date.now();
}

function noteSuccess(istDate) {
  ensureAttemptDay(istDate);
  failCountToday = 0;
  lastAttemptAt = Date.now();
}

/**
 * After schedule time: first run immediately; on failure retry every retryMinutes
 * up to maxAttempts total tries for the day.
 */
function shouldAttemptScheduled(cfg, ist) {
  if (!cfg.enabled) return { ok: false, reason: 'auto_renew_disabled' };
  if (!(cfg.userId && cfg.password && cfg.totpSecret)) {
    return { ok: false, reason: 'credentials_missing' };
  }
  if (cfg.lastRunDate && cfg.lastRunDate === ist.date) {
    return { ok: false, reason: `already_ran_${ist.date}` };
  }
  if (!isCarryForwardDue(cfg.checkTime || '06:05', cfg.lastRunDate)) {
    return {
      ok: false,
      reason: `waiting_until_${cfg.checkTime}_IST (now ${String(ist.hour).padStart(2, '0')}:${String(ist.minute).padStart(2, '0')})`,
    };
  }

  ensureAttemptDay(ist.date);
  const maxAttempts = cfg.maxAttempts || DEFAULT_MAX_ATTEMPTS;
  const retryMinutes = cfg.retryMinutes || DEFAULT_RETRY_MINUTES;
  const retryMs = retryMinutes * 60 * 1000;

  if (attemptCountToday >= maxAttempts) {
    return { ok: false, reason: `max_attempts_reached_${maxAttempts}` };
  }
  if (attemptCountToday > 0) {
    const elapsed = Date.now() - lastAttemptAt;
    if (elapsed < retryMs) {
      const waitSec = Math.ceil((retryMs - elapsed) / 1000);
      return {
        ok: false,
        reason: `retry_in_${waitSec}s (attempt ${attemptCountToday}/${maxAttempts}, every ${retryMinutes}m)`,
      };
    }
  }
  return { ok: true };
}

async function tick({ force = false, manual = false } = {}) {
  if (processing) {
    lastSkipReason = 'already_running';
    return { ok: false, skipReason: lastSkipReason };
  }

  const cfg = await getKiteAutoLoginSettings();
  const ist = getIstNowParts();

  if (!force && !manual) {
    const gate = shouldAttemptScheduled(cfg, ist);
    if (!gate.ok) {
      lastSkipReason = gate.reason;
      return { ok: false, skipReason: lastSkipReason };
    }
  }

  processing = true;
  lastSkipReason = null;
  lastError = null;
  const retryMinutes = cfg.retryMinutes || DEFAULT_RETRY_MINUTES;
  const maxAttempts = cfg.maxAttempts || DEFAULT_MAX_ATTEMPTS;
  if (!manual) noteAttempt(ist.date);
  const runLabel = manual ? 'Manual Kite token renew' : 'Scheduled Kite token renew';
  console.log(
    `[kiteTokenRenewal] ${runLabel} for ${ist.date}` +
      (manual ? '' : ` (attempt ${attemptCountToday}/${maxAttempts})`)
  );
  pushServiceLog('kite-renewal', 'info', `${runLabel} started`, {
    date: ist.date,
    attempt: manual ? null : attemptCountToday,
    maxAttempts,
  });

  try {
    const result = await renewKiteAccessToken({ restartTicks });
    await setLastRunDate(ist.date);
    noteSuccess(ist.date);
    lastRunSummary = {
      date: ist.date,
      ok: true,
      userId: result.userId,
      accessTokenPreview: result.accessToken
        ? `${result.accessToken.slice(0, 6)}…${result.accessToken.slice(-4)}`
        : '',
      at: new Date().toISOString(),
      manual: !!manual,
    };
    pushServiceLog('kite-renewal', 'info', 'Kite access token renewed', lastRunSummary);
    console.log(`[kiteTokenRenewal] Success for ${result.userId || 'user'}`);
    return { ok: true, lastRun: lastRunSummary, accessToken: result.accessToken };
  } catch (err) {
    lastError = err?.message || String(err);
    noteFailure(ist.date);
    lastRunSummary = {
      date: ist.date,
      ok: false,
      error: lastError,
      attempt: attemptCountToday,
      maxAttempts,
      failCount: failCountToday,
      nextRetryMinutes: retryMinutes,
      at: new Date().toISOString(),
      manual: !!manual,
    };
    console.error('[kiteTokenRenewal] Failed:', lastError);
    pushServiceLog('kite-renewal', 'error', lastError, {
      attempt: attemptCountToday,
      maxAttempts,
    });
    try {
      await query(
        'INSERT INTO app_settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
        [
          'kite_auto_renew_last_status',
          `error ${new Date().toISOString()}: ${lastError} (attempt ${attemptCountToday}/${maxAttempts}, retry every ${retryMinutes}m)`,
        ]
      );
    } catch {
      /* ignore */
    }
    return { ok: false, skipReason: 'error', error: lastError, lastRun: lastRunSummary };
  } finally {
    processing = false;
  }
}

export async function startKiteTokenRenewalService(io) {
  if (io) ioRef = io;
  if (isRunning) {
    return { ok: true, message: 'Kite token renewal already running' };
  }
  isRunning = true;
  lastError = null;
  intervalId = setInterval(() => {
    tick().catch((err) => {
      console.error('[kiteTokenRenewal] Tick error:', err.message);
      lastError = err.message;
    });
  }, 15000);
  tick().catch((err) => {
    console.error('[kiteTokenRenewal] Initial tick error:', err.message);
  });
  console.log(
    '[kiteTokenRenewal] Started (embedded in backend; polls 15s; renews once/day at schedule IST; retry interval + max attempts from admin settings)'
  );
  return { ok: true, message: 'Kite token renewal started.' };
}

export async function stopKiteTokenRenewalService() {
  if (!isRunning && !intervalId) {
    return { ok: true, message: 'Kite token renewal was not running' };
  }
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  isRunning = false;
  console.log('[kiteTokenRenewal] Stopped');
  return { ok: true, message: 'Kite token renewal stopped.' };
}

export async function runKiteTokenRenewalNow({ force = true } = {}) {
  const result = await tick({ force, manual: true });
  if (!result?.ok) {
    return {
      ok: false,
      skipReason: result?.skipReason || lastSkipReason,
      error: result?.error || lastError,
      message: result?.error || result?.skipReason || 'Renew did not run',
      lastRun: lastRunSummary,
    };
  }
  return {
    ok: true,
    lastRun: lastRunSummary,
    accessToken: result.accessToken,
    status: getKiteAutoLoginPublicStatus(await getKiteAutoLoginSettings()),
  };
}

/**
 * Boot self-heal for VPS restarts: if auto-renew is enabled and today's token
 * was not renewed yet (or ticks are broken), renew immediately.
 */
export async function maybeSelfHealKiteTokenOnBoot() {
  try {
    const cfg = await getKiteAutoLoginSettings();
    if (!cfg.enabled || !(cfg.userId && cfg.password && cfg.totpSecret)) {
      return { skipped: true, reason: 'disabled_or_incomplete' };
    }
    const ist = getIstNowParts();
    if (cfg.lastRunDate && cfg.lastRunDate === ist.date) {
      return { skipped: true, reason: 'already_renewed_today' };
    }

    const rows = await query(
      `SELECT \`value\` FROM app_settings WHERE \`key\` = 'kite_access_token' LIMIT 1`
    );
    const token = String(rows?.[0]?.value || '').trim();
    const tickBroken = !!tickEngine.getLastError();
    const pastSchedule = isCarryForwardDue(cfg.checkTime || '06:05', '');
    const needsRenew = !token || tickBroken || pastSchedule;

    if (!needsRenew) {
      return { skipped: true, reason: 'token_ok_before_schedule' };
    }

    console.log(
      `[kiteTokenRenewal] Boot self-heal: renewing (token=${token ? 'present' : 'missing'}, tickError=${tickBroken}, pastSchedule=${pastSchedule})`
    );
    return await tick({ force: true, manual: true });
  } catch (err) {
    console.warn('[kiteTokenRenewal] Boot self-heal skipped:', err?.message || err);
    return { skipped: true, error: err?.message };
  }
}

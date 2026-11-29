/**
 * Carry Forward Monitor
 * Runs once per IST day at the admin-configured time, then stays silent.
 * Early-morning schedules (e.g. 02:30) settle previous-day overnight MIS positions.
 *
 * For each user with open intraday (MIS) or carry (NRML/CNC) positions:
 * - Revalidate existing carry positions (equity vs recalculated holding margin)
 * - If equity >= holding margin (carry leverage), convert MIS to carry forward (NRML)
 * - Else liquidate highest-margin MIS first until the rest can be carried
 */
import { query, getConnection } from './db/index.js';
import {
  getCarryForwardSettings,
  getIstNowParts,
  isCarryForwardDue,
  setCarryForwardLastRunDate,
  getCarryForwardSettlementDate,
  getUsersForCarryForwardMonitor,
  processUserCarryForward,
} from './lib/carryForward.js';
import { isPaperMode } from './lib/paperTrading.js';
import { pushServiceLog } from './lib/serviceLogBuffer.js';

let intervalId = null;
let isRunning = false;
let lastError = null;
let lastRunSummary = null;
let lastSkipReason = null;
/** Prevent overlapping ticks while a run is in progress. */
let processing = false;

export function getCarryForwardMonitorSkipReason() {
  return lastSkipReason;
}

export function isCarryForwardMonitorRunning() {
  return isRunning;
}

export function getCarryForwardMonitorLastError() {
  return lastError;
}

export function getCarryForwardMonitorLastRun() {
  return lastRunSummary;
}

async function tick({ force = false, manual = false } = {}) {
  if (processing) {
    lastSkipReason = 'already_running';
    return { ok: false, skipReason: lastSkipReason };
  }
  if (await isPaperMode()) {
    lastSkipReason = 'paper_mode';
    pushServiceLog('carry-forward', 'warn', 'Skipped — paper trading mode is enabled');
    return { ok: false, skipReason: lastSkipReason };
  }

  const cfg = await getCarryForwardSettings();
  const ist = getIstNowParts();
  const settlementDate = getCarryForwardSettlementDate(cfg.checkTime, ist);

  if (!force) {
    if (cfg.lastRunDate && cfg.lastRunDate === ist.date) {
      lastSkipReason = `already_ran_${ist.date} (next run after tomorrow ${cfg.checkTime} IST)`;
      return { ok: false, skipReason: lastSkipReason };
    }
    if (!isCarryForwardDue(cfg.checkTime, cfg.lastRunDate)) {
      lastSkipReason = `waiting_until_${cfg.checkTime}_IST (now ${String(ist.hour).padStart(2, '0')}:${String(ist.minute).padStart(2, '0')})`;
      return { ok: false, skipReason: lastSkipReason };
    }
  }

  processing = true;
  lastSkipReason = null;
  const runLabel = manual ? 'Manual carry forward check' : 'Scheduled carry forward check';
  console.log(
    `[carryForwardMonitor] ${runLabel} for ${ist.date} at schedule ${cfg.checkTime} IST ` +
      `(now ${String(ist.hour).padStart(2, '0')}:${String(ist.minute).padStart(2, '0')}; settlement day ${settlementDate})`
  );
  pushServiceLog('carry-forward', 'info', `${runLabel} started`, { date: ist.date, settlementDate });

  try {
    const users = await getUsersForCarryForwardMonitor();
    let carried = 0;
    let partial = 0;
    let liquidated = 0;
    let revalidated = 0;
    let carryLiquidated = 0;
    let skipped = 0;
    const errors = [];

    if (users.length === 0) {
      pushServiceLog('carry-forward', 'info', 'No users with open intraday or carry positions — nothing to process', {
        date: ist.date,
        settlementDate,
      });
    }

    for (const { user_id: userId } of users) {
      const conn = await getConnection();
      try {
        await conn.beginTransaction();
        const result = await processUserCarryForward(conn, userId);

        const reval = result.carryRevalidation || {};
        const revalDetails = reval.revalidated > 0 || reval.carryLiquidated > 0
          ? {
              eventType: reval.carryLiquidated > 0 ? 'CARRY_FORWARD_LIQUIDATED' : 'CARRY_FORWARD_REVALIDATION',
              equity: reval.equity,
              holdingMargin: reval.holdingMargin,
              revalidated: reval.revalidatedLabels || [],
              carryLiquidated: reval.liquidatedLabels || [],
            }
          : null;

        if (result.action === 'carried') {
          if (result.marginIncrease > 0) {
            await conn.execute(
              `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
               VALUES (?, 'carry_forward', ?, ?, ?, 'user', ?)`,
              [
                userId,
                'All MIS positions carried forward',
                `Carried ${result.converted} position(s): ${(result.carriedLabels || []).join(', ')}. ` +
                  `Equity ₹${result.equity.toFixed(2)}; additional margin blocked ₹${result.marginIncrease.toFixed(2)}.`,
                -result.marginIncrease,
                userId,
              ]
            );
          }
          await conn.execute(
            `INSERT INTO carry_forward_logs (run_date, settlement_date, user_id, action, converted_count, closed_count, margin_increase, pnl, details)
             VALUES (?, ?, ?, 'carried', ?, ?, ?, ?, ?)`,
            [
              ist.date,
              settlementDate,
              userId,
              result.converted,
              0,
              result.marginIncrease,
              0.0,
              JSON.stringify({
                eventType: 'FIRST_CARRY_FORWARD',
                equity: result.equity,
                marginIncrease: result.marginIncrease,
                carried: result.carriedLabels,
                carryRevalidation: revalDetails,
              }),
            ]
          );
          carried += 1;
        } else if (result.action === 'partial') {
          await conn.execute(
            `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
             VALUES (?, 'carry_forward', ?, ?, ?, 'user', ?)`,
            [
              userId,
              'Carry forward after selective square-off',
              `Liquidated ${result.closed} (highest margin first): ${(result.closedLabels || []).join(', ')}. ` +
                `Carried ${result.converted}: ${(result.carriedLabels || []).join(', ')}. ` +
                `Liquidated P&L ₹${result.totalPnl.toFixed(2)}; extra margin blocked ₹${result.marginIncrease.toFixed(2)}.`,
              result.totalPnl + (result.marginIncrease > 0 ? -result.marginIncrease : 0),
              userId,
            ]
          );
          await conn.execute(
            `INSERT INTO carry_forward_logs (run_date, settlement_date, user_id, action, converted_count, closed_count, margin_increase, pnl, details)
             VALUES (?, ?, ?, 'partial', ?, ?, ?, ?, ?)`,
            [
              ist.date,
              settlementDate,
              userId,
              result.converted,
              result.closed,
              result.marginIncrease,
              result.totalPnl,
              JSON.stringify({
                eventType: 'FIRST_CARRY_FORWARD',
                equity: result.equity,
                marginIncrease: result.marginIncrease,
                totalPnl: result.totalPnl,
                carried: result.carriedLabels,
                closed: result.closedLabels,
                carryRevalidation: revalDetails,
              }),
            ]
          );
          partial += 1;
        } else if (result.action === 'liquidated') {
          await conn.execute(
            `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
             VALUES (?, 'intraday_square_off', ?, ?, ?, 'user', ?)`,
            [
              userId,
              'Intraday positions squared off',
              `Equity ₹${result.equity.toFixed(2)} was below holding margin ₹${result.total_margin_if_carried.toFixed(2)}. ` +
                `Closed ${result.closed} intraday position(s). P&L ₹${result.totalPnl.toFixed(2)}.`,
              result.totalPnl,
              userId,
            ]
          );
          await conn.execute(
            `INSERT INTO carry_forward_logs (run_date, settlement_date, user_id, action, converted_count, closed_count, margin_increase, pnl, details)
             VALUES (?, ?, ?, 'liquidated', ?, ?, ?, ?, ?)`,
            [
              ist.date,
              settlementDate,
              userId,
              0,
              result.closed,
              0.0,
              result.totalPnl,
              JSON.stringify({
                eventType: 'INTRADAY_LIQUIDATED',
                equity: result.equity,
                total_margin_if_carried: result.total_margin_if_carried,
                totalPnl: result.totalPnl,
                closed: result.closedLabels,
                carryRevalidation: revalDetails,
              }),
            ]
          );
          liquidated += 1;
        } else if (result.action === 'revalidated') {
          if (reval.carryLiquidated > 0 && reval.totalPnl) {
            await conn.execute(
              `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
               VALUES (?, 'intraday_square_off', ?, ?, ?, 'user', ?)`,
              [
                userId,
                'Carry positions squared off (revalidation)',
                `Closed ${reval.carryLiquidated} carry position(s) during revalidation. P&L ₹${reval.totalPnl.toFixed(2)}.`,
                reval.totalPnl,
                userId,
              ]
            );
          }
          await conn.execute(
            `INSERT INTO carry_forward_logs (run_date, settlement_date, user_id, action, converted_count, closed_count, margin_increase, pnl, details)
             VALUES (?, ?, ?, 'revalidated', ?, ?, ?, ?, ?)`,
            [
              ist.date,
              settlementDate,
              userId,
              0,
              reval.carryLiquidated,
              0.0,
              reval.totalPnl || 0,
              JSON.stringify({
                eventType: reval.carryLiquidated > 0
                  ? 'CARRY_FORWARD_PARTIAL_LIQUIDATION'
                  : 'CARRY_FORWARD_REVALIDATION',
                equity: reval.equity,
                holdingMargin: reval.holdingMargin,
                revalidated: reval.revalidatedLabels || [],
                carryLiquidated: reval.liquidatedLabels || [],
              }),
            ]
          );
          revalidated += 1;
        } else if (result.action === 'carry_liquidated') {
          await conn.execute(
            `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
             VALUES (?, 'intraday_square_off', ?, ?, ?, 'user', ?)`,
            [
              userId,
              'Carry positions squared off',
              `Equity ₹${reval.equity?.toFixed(2) ?? result.equity.toFixed(2)} was below holding margin ` +
                `₹${reval.holdingMargin?.toFixed(2) ?? '0.00'}. ` +
                `Closed ${reval.carryLiquidated} carry position(s). P&L ₹${reval.totalPnl.toFixed(2)}.`,
              reval.totalPnl,
              userId,
            ]
          );
          await conn.execute(
            `INSERT INTO carry_forward_logs (run_date, settlement_date, user_id, action, converted_count, closed_count, margin_increase, pnl, details)
             VALUES (?, ?, ?, 'carry_liquidated', ?, ?, ?, ?, ?)`,
            [
              ist.date,
              settlementDate,
              userId,
              0,
              reval.carryLiquidated,
              0.0,
              reval.totalPnl,
              JSON.stringify({
                eventType: 'CARRY_FORWARD_LIQUIDATED',
                equity: reval.equity,
                holdingMargin: reval.holdingMargin,
                closed: reval.liquidatedLabels || [],
                totalPnl: reval.totalPnl,
              }),
            ]
          );
          carryLiquidated += 1;
        } else {
          await conn.execute(
            `INSERT INTO carry_forward_logs (run_date, settlement_date, user_id, action, converted_count, closed_count, margin_increase, pnl, details)
             VALUES (?, ?, ?, 'skipped', 0, 0, 0.0, 0.0, ?)`,
            [
              ist.date,
              settlementDate,
              userId,
              JSON.stringify({ reason: result.reason || 'nothing_to_process' }),
            ]
          );
          skipped += 1;
        }

        await conn.commit();
      } catch (err) {
        await conn.rollback();
        errors.push({ userId, message: err.message });
        console.error(`[carryForwardMonitor] User #${userId} failed:`, err.message);
        try {
          const logConn = await getConnection();
          await logConn.execute(
            `INSERT INTO carry_forward_logs (run_date, settlement_date, user_id, action, converted_count, closed_count, margin_increase, pnl, error_message)
             VALUES (?, ?, ?, 'failed', 0, 0, 0.0, 0.0, ?)`,
            [ist.date, settlementDate, userId, err.message]
          );
          logConn.release();
        } catch (logErr) {
          console.error('[carryForwardMonitor] Failed to write error log to db:', logErr.message);
        }
      } finally {
        conn.release();
      }
    }

    // Scheduled runs mark the day done; manual runs do not block the nightly schedule.
    if (!manual) {
      await setCarryForwardLastRunDate(ist.date);
    }
    lastError = errors.length ? errors.map((e) => `#${e.userId}: ${e.message}`).join('; ') : null;
    lastRunSummary = {
      date: ist.date,
      settlementDate,
      checkTime: cfg.checkTime,
      usersChecked: users.length,
      carried,
      partial,
      liquidated,
      revalidated,
      carryLiquidated,
      skipped,
      errors: errors.length,
      manual,
      at: new Date().toISOString(),
    };

    const summaryMsg =
      `${users.length} user(s): ${carried} all-carried, ${partial} partial, ${liquidated} intraday-liquidated, ` +
      `${revalidated} revalidated, ${carryLiquidated} carry-liquidated, ${skipped} skipped` +
      (errors.length ? `, ${errors.length} error(s)` : '');
    console.log(`[carryForwardMonitor] Done for ${ist.date}: ${summaryMsg}`);
    pushServiceLog('carry-forward', errors.length ? 'warn' : 'info', `Completed — ${summaryMsg}`, lastRunSummary);

    return { ok: true, lastRun: lastRunSummary, skipReason: null };
  } finally {
    processing = false;
  }
}

export async function startCarryForwardMonitorService() {
  if (isRunning) {
    return { ok: true, message: 'Carry forward monitor already running' };
  }
  isRunning = true;
  lastError = null;
  intervalId = setInterval(() => {
    tick().catch((err) => {
      console.error('[carryForwardMonitor] Tick error:', err.message);
      lastError = err.message;
    });
  }, 15000);
  tick().catch((err) => {
    console.error('[carryForwardMonitor] Initial tick error:', err.message);
  });
  console.log('[carryForwardMonitor] Started (polls every 15s; runs once per IST day at schedule, then silent)');
  return { ok: true, message: 'Carry forward monitor started.' };
}

export async function stopCarryForwardMonitorService() {
  if (!isRunning && !intervalId) {
    return { ok: true, message: 'Carry forward monitor was not running' };
  }
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  isRunning = false;
  console.log('[carryForwardMonitor] Stopped');
  return { ok: true, message: 'Carry forward monitor stopped.' };
}

/** Manual trigger (admin) — runs immediately without blocking scheduled run. */
export async function runCarryForwardCheckNow({ force = true } = {}) {
  const result = await tick({ force, manual: true });
  if (!result?.ok) {
    return {
      ok: false,
      skipReason: result?.skipReason || lastSkipReason,
      message: result?.skipReason === 'paper_mode'
        ? 'Skipped — disable paper trading mode to run carry forward'
        : result?.skipReason === 'already_running'
          ? 'A carry forward check is already in progress'
          : result?.skipReason || 'Carry forward check did not run',
    };
  }
  return { ok: true, lastRun: lastRunSummary, skipReason: null };
}

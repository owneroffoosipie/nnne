/**
 * Admin batch distributor payouts: brokerage-share and loss-share models.
 *
 * Loss-share uses aligned wallet PnL (opening / deposits / withdrawals / current)
 * rather than ABS(negative realized transactions).
 */

import { query, getConnection } from '../db/index.js';
import { normalizeBrokerageMode, mapDistributorEarningsRow } from './distributorEarnings.js';
import { resetMonthlyPnlForUsers } from './monthlyPnl.js';

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export const REALIZED_PNL_TYPES = [
  'option_close',
  'option_gtt_exec',
  'portfolio_square_off',
  'stock_sell',
  'crypto_close',
  'intl_close',
  'us_stock_sell',
];

export const TRADE_ENTRY_TYPES = [
  'stock_buy',
  'stock_sell',
  'option_buy',
  'option_sell',
  'us_stock_buy',
  'us_stock_sell',
  'option_gtt_exec',
];

const LOSS_SHARE_FORMULA =
  'aligned_pnl = current - opening - deposits + withdrawals; totalUserLoss = max(0, -sum(aligned_pnl)); payout = totalUserLoss * rate / 100';

/** Normalize Date / ISO / date / datetime into MySQL DATETIME (YYYY-MM-DD HH:mm:ss). */
export function toMysqlDateTime(value) {
  if (value == null || value === '') return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const pad = (n) => String(n).padStart(2, '0');
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} ${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`;
  }
  const s = String(value).trim().replace('T', ' ');
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(s)) {
    return s.slice(0, 19);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return `${s} 00:00:00`;
  }
  const d = new Date(String(value).trim());
  if (!Number.isNaN(d.getTime())) return toMysqlDateTime(d);
  return null;
}

/** Last complete calendar month in IST (UTC+5:30). */
export function getLastFullMonthRange() {
  const now = new Date();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istNow = new Date(now.getTime() + istOffsetMs);
  const y = istNow.getUTCFullYear();
  const m = istNow.getUTCMonth();
  const from = new Date(Date.UTC(m === 0 ? y - 1 : y, m === 0 ? 11 : m - 1, 1) - istOffsetMs);
  const to = new Date(Date.UTC(y, m, 1) - istOffsetMs);
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
    label: `${from.toLocaleString('en-IN', { month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}`,
  };
}

/**
 * Parse period input. Accepts YYYY-MM-DD or YYYY-MM-DD HH:mm:ss.
 * Date-only from → 00:00:00; date-only to → 23:59:59.
 */
export function parsePeriodInput({ from, to, preset } = {}) {
  if (String(preset || '').toLowerCase() === 'last_full_month') {
    const range = getLastFullMonthRange();
    return {
      from: `${range.from} 00:00:00`,
      to: `${range.to} 23:59:59`,
      label: range.label,
    };
  }
  const fromRaw = String(from || '').trim();
  const toRaw = String(to || '').trim();
  if (!fromRaw || !toRaw) {
    throw Object.assign(
      new Error('from and to dates are required (YYYY-MM-DD or YYYY-MM-DD HH:mm:ss)'),
      { status: 400 }
    );
  }
  const fromHasTime = /\d{2}:\d{2}/.test(fromRaw) || fromRaw.includes('T');
  const toHasTime = /\d{2}:\d{2}/.test(toRaw) || toRaw.includes('T');
  const fromDt = toMysqlDateTime(fromHasTime ? fromRaw : `${fromRaw.slice(0, 10)} 00:00:00`);
  const toDt = toMysqlDateTime(toHasTime ? toRaw : `${toRaw.slice(0, 10)} 23:59:59`);
  if (!fromDt || !toDt) {
    throw Object.assign(new Error('Invalid from/to datetime'), { status: 400 });
  }
  if (fromDt > toDt) {
    throw Object.assign(new Error('from must be on or before to'), { status: 400 });
  }
  return { from: fromDt, to: toDt, label: `${fromDt} → ${toDt}` };
}

function periodBounds(fromValue, toValue) {
  const fromStr = String(fromValue || '').trim();
  const toStr = String(toValue || '').trim();
  const start =
    fromStr.length > 10
      ? toMysqlDateTime(fromStr)
      : `${fromStr.slice(0, 10)} 00:00:00`;
  const end =
    toStr.length > 10 ? toMysqlDateTime(toStr) : `${toStr.slice(0, 10)} 23:59:59`;
  return { start, end };
}

function resolveRateOverride(rateOverrides, distributorId, fallbackRate) {
  if (!rateOverrides || typeof rateOverrides !== 'object') {
    return Math.max(0, Number(fallbackRate) || 0);
  }
  const raw =
    rateOverrides[distributorId] ??
    rateOverrides[String(distributorId)] ??
    rateOverrides[Number(distributorId)];
  if (raw == null) return Math.max(0, Number(fallbackRate) || 0);
  return Math.max(0, Number(raw) || 0);
}

function buildDistributorIdFilter(distributorIds) {
  let distFilter = '';
  const distParams = [];
  if (Array.isArray(distributorIds) && distributorIds.length) {
    const ids = distributorIds.map(Number).filter((id) => id > 0);
    if (ids.length) {
      distFilter = ` AND d.id IN (${ids.map(() => '?').join(', ')})`;
      distParams.push(...ids);
    }
  }
  return { distFilter, distParams };
}

export async function accrueDistributorBrokerageShare(
  conn,
  userId,
  baseBrokerage,
  { segment = null, transactionLogId = null } = {}
) {
  const exec = async (sql, params) => {
    const [rows] = await conn.execute(sql, params);
    return rows;
  };
  const { getDistributorForUser } = await import('./distributorEarnings.js');
  const distributor = await getDistributorForUser(userId, exec);
  if (!distributor) return null;
  const mode = normalizeBrokerageMode(distributor.brokerageMode);
  if (mode !== 'share') return null;
  const base = round2(baseBrokerage);
  if (base <= 0) return null;
  const rate = Math.max(0, Number(distributor.brokerageValue) || 0);
  if (rate <= 0) return null;
  const shareAmount = round2((base * rate) / 100);
  if (shareAmount <= 0) return null;

  await conn.execute(
    `UPDATE users
     SET distributor_locked_brokerage_balance = distributor_locked_brokerage_balance + ?
     WHERE id = ? AND role = 'distributor'`,
    [shareAmount, distributor.id]
  );

  let logId = null;
  try {
    const [ins] = await conn.execute(
      `INSERT INTO distributor_trade_brokerage_log
        (user_id, distributor_user_id, transaction_log_id, base_brokerage, share_amount, rate_percent, segment, released)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
      [userId, distributor.id, transactionLogId, base, shareAmount, rate, segment || null]
    );
    logId = ins.insertId;
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      await conn.execute(
        `INSERT INTO distributor_trade_brokerage_log (user_id, distributor_user_id, transaction_log_id, base_brokerage)
         VALUES (?, ?, ?, ?)`,
        [userId, distributor.id, transactionLogId, base]
      );
    } else if (err?.code !== 'ER_NO_SUCH_TABLE') {
      throw err;
    }
  }

  return {
    distributorId: distributor.id,
    baseBrokerage: base,
    shareAmount,
    ratePercent: rate,
    segment: segment || null,
    logId,
  };
}

/** @deprecated alias */
export async function logDistributorTradeBrokerage(conn, userId, baseBrokerage, transactionLogId = null) {
  return accrueDistributorBrokerageShare(conn, userId, baseBrokerage, { transactionLogId });
}

async function linkedUserCount(distributorId, code) {
  const rows = await query(
    `SELECT COUNT(*) AS cnt FROM users
     WHERE role = 'user' AND (distributor_user_id = ? OR distributor_code = ?)`,
    [distributorId, code]
  );
  return Number(rows?.[0]?.cnt) || 0;
}

async function loadLinkedUsersForLossShare(distributorId, code) {
  try {
    return (
      (await query(
        `SELECT id, name, email,
                COALESCE(main_wallet_balance, 0) AS mainWalletBalance,
                COALESCE(monthly_pnl, 0) AS monthlyPnl,
                COALESCE(monthly_pnl_opening_balance, 0) AS monthlyPnlOpeningBalance
         FROM users
         WHERE role = 'user' AND (distributor_user_id = ? OR distributor_code = ?)
         ORDER BY id ASC`,
        [distributorId, code]
      )) || []
    );
  } catch (err) {
    if (err?.code !== 'ER_BAD_FIELD_ERROR') throw err;
    return (
      (await query(
        `SELECT id, name, email,
                COALESCE(main_wallet_balance, 0) AS mainWalletBalance,
                0 AS monthlyPnl,
                0 AS monthlyPnlOpeningBalance
         FROM users
         WHERE role = 'user' AND (distributor_user_id = ? OR distributor_code = ?)
         ORDER BY id ASC`,
        [distributorId, code]
      )) || []
    );
  }
}

async function sumCompletedRequestAmount(table, userId, start, end) {
  const rows = await query(
    `SELECT COALESCE(SUM(amount), 0) AS total
     FROM ${table}
     WHERE user_id = ? AND status = 'completed'
       AND COALESCE(completed_at, created_at) >= ?
       AND COALESCE(completed_at, created_at) <= ?`,
    [userId, start, end]
  );
  return round2(Number(rows?.[0]?.total) || 0);
}

async function loadShareDistributors(distFilter, distParams) {
  const baseSelect = `SELECT d.id, d.own_refer_code AS code, d.name, d.email,
            CASE WHEN d.status = 'approved' THEN 'active' ELSE 'inactive' END AS status,
            d.distributor_wallet_balance AS walletBalance,
            d.distributor_locked_brokerage_balance AS lockedBrokerageBalance,
            d.brokerage_mode AS brokerageMode,
            d.brokerage_value AS brokerageValue,
            d.created_at AS createdAt, d.updated_at AS updatedAt`;
  try {
    return (
      (await query(
        `${baseSelect},
            d.last_loss_share_at AS lastLossShareAt
     FROM users d
     WHERE d.role = 'distributor' AND d.status = 'approved'
       AND d.brokerage_mode = 'share'${distFilter}
     ORDER BY d.name ASC`,
        distParams
      )) || []
    );
  } catch (err) {
    if (err?.code !== 'ER_BAD_FIELD_ERROR') throw err;
    return (
      (await query(
        `${baseSelect}
     FROM users d
     WHERE d.role = 'distributor' AND d.status = 'approved'
       AND d.brokerage_mode = 'share'${distFilter}
     ORDER BY d.name ASC`,
        distParams
      )) || []
    );
  }
}

async function loadLossShareDistributors(distFilter, distParams) {
  const baseSelect = `SELECT d.id, d.own_refer_code AS code, d.name, d.email,
            CASE WHEN d.status = 'approved' THEN 'active' ELSE 'inactive' END AS status,
            d.distributor_wallet_balance AS walletBalance,
            d.distributor_locked_brokerage_balance AS lockedBrokerageBalance,
            d.brokerage_mode AS brokerageMode,
            d.brokerage_value AS brokerageValue,
            d.created_at AS createdAt, d.updated_at AS updatedAt`;
  try {
    return (
      (await query(
        `${baseSelect},
            d.last_loss_share_at AS lastLossShareAt
     FROM users d
     WHERE d.role = 'distributor' AND d.status = 'approved'
       AND d.brokerage_mode = 'loss_share'${distFilter}
     ORDER BY d.name ASC`,
        distParams
      )) || []
    );
  } catch (err) {
    if (err?.code !== 'ER_BAD_FIELD_ERROR') throw err;
    return (
      (await query(
        `${baseSelect}
     FROM users d
     WHERE d.role = 'distributor' AND d.status = 'approved'
       AND d.brokerage_mode = 'loss_share'${distFilter}
     ORDER BY d.name ASC`,
        distParams
      )) || []
    );
  }
}

export async function calculateBrokerageShareReleasePreview({
  distributorIds = null,
  rateOverrides = null,
} = {}) {
  const { distFilter, distParams } = buildDistributorIdFilter(distributorIds);
  const distRows = await loadShareDistributors(distFilter, distParams);

  const lines = [];
  for (const d of distRows) {
    const rate = resolveRateOverride(rateOverrides, d.id, d.brokerageValue);
    const locked = round2(Number(d.lockedBrokerageBalance) || 0);
    const userCount = await linkedUserCount(d.id, d.code);
    let pendingBase = 0;
    try {
      const rows = await query(
        `SELECT COALESCE(SUM(base_brokerage), 0) AS total
         FROM distributor_trade_brokerage_log
         WHERE distributor_user_id = ? AND released = 0`,
        [d.id]
      );
      pendingBase = round2(Number(rows?.[0]?.total) || 0);
    } catch {
      pendingBase = 0;
    }

    lines.push({
      distributorId: d.id,
      distributor: mapDistributorEarningsRow(d),
      earningModel: 'share',
      ratePercent: rate,
      userCount,
      lockedBrokerageBalance: locked,
      totalBrokerageBase: pendingBase,
      totalUserLoss: 0,
      totalNetPnl: 0,
      totalDeposits: 0,
      totalWithdrawals: 0,
      totalTrackedPnl: 0,
      periodFrom: null,
      periodTo: null,
      lastLossShareAt: d.lastLossShareAt ?? null,
      formula: null,
      users: [],
      calculatedAmount: locked,
      adjustedAmount: null,
      finalAmount: locked,
      selected: locked > 0,
    });
  }

  return {
    payoutType: 'brokerage_share',
    period: null,
    lines,
    summary: {
      distributorCount: lines.length,
      payableCount: lines.filter((l) => l.selected && l.finalAmount > 0).length,
      totalCalculated: round2(lines.reduce((s, l) => s + (l.selected ? l.finalAmount : 0), 0)),
    },
  };
}

export async function calculateLossSharePayoutPreview({
  from,
  to,
  preset,
  distributorIds = null,
  rateOverrides = null,
} = {}) {
  const hasExplicitPeriod =
    Boolean(preset) || (Boolean(from) && Boolean(to));
  let sharedPeriod = null;
  if (hasExplicitPeriod) {
    sharedPeriod = parsePeriodInput({ from, to, preset });
  }

  const { distFilter, distParams } = buildDistributorIdFilter(distributorIds);
  const distRows = await loadLossShareDistributors(distFilter, distParams);

  const nowDt = toMysqlDateTime(new Date());
  const lines = [];
  let minFrom = null;
  let maxTo = null;

  for (const d of distRows) {
    const rate = resolveRateOverride(rateOverrides, d.id, d.brokerageValue);
    const base = mapDistributorEarningsRow(d);
    const lastLossShareAt = d.lastLossShareAt ?? null;

    let periodFrom;
    let periodTo;
    if (sharedPeriod) {
      periodFrom = sharedPeriod.from;
      periodTo = sharedPeriod.to;
    } else {
      periodFrom =
        toMysqlDateTime(lastLossShareAt || d.createdAt) || nowDt;
      periodTo = nowDt;
    }
    const { start, end } = periodBounds(periodFrom, periodTo);
    periodFrom = start;
    periodTo = end;

    if (!minFrom || periodFrom < minFrom) minFrom = periodFrom;
    if (!maxTo || periodTo > maxTo) maxTo = periodTo;

    const linkedUsers = await loadLinkedUsersForLossShare(d.id, d.code);
    const users = [];
    let totalNetPnl = 0;
    let totalDeposits = 0;
    let totalWithdrawals = 0;
    let totalTrackedPnl = 0;

    for (const u of linkedUsers) {
      const deposits = await sumCompletedRequestAmount('deposit_requests', u.id, start, end);
      const withdrawals = await sumCompletedRequestAmount('withdrawal_requests', u.id, start, end);
      const opening = round2(Number(u.monthlyPnlOpeningBalance) || 0);
      const current = round2(Number(u.mainWalletBalance) || 0);
      const tracked = round2(Number(u.monthlyPnl) || 0);
      const alignedPnl = round2(current - opening - deposits + withdrawals);

      totalNetPnl = round2(totalNetPnl + alignedPnl);
      totalDeposits = round2(totalDeposits + deposits);
      totalWithdrawals = round2(totalWithdrawals + withdrawals);
      totalTrackedPnl = round2(totalTrackedPnl + tracked);

      users.push({
        userId: u.id,
        name: u.name,
        email: u.email,
        openingBalance: opening,
        currentBalance: current,
        deposits,
        withdrawals,
        trackedPnl: tracked,
        alignedPnl,
      });
    }

    const totalUserLoss = totalNetPnl < 0 ? round2(Math.abs(totalNetPnl)) : 0;
    const calculatedAmount = rate > 0 ? round2((totalUserLoss * rate) / 100) : 0;

    lines.push({
      distributorId: d.id,
      distributor: base,
      earningModel: 'loss_share',
      ratePercent: rate,
      userCount: linkedUsers.length,
      lockedBrokerageBalance: round2(Number(d.lockedBrokerageBalance) || 0),
      totalBrokerageBase: 0,
      totalUserLoss,
      totalNetPnl,
      totalDeposits,
      totalWithdrawals,
      totalTrackedPnl,
      periodFrom,
      periodTo,
      lastLossShareAt,
      formula: LOSS_SHARE_FORMULA,
      users,
      calculatedAmount,
      adjustedAmount: null,
      finalAmount: calculatedAmount,
      selected: calculatedAmount > 0,
    });
  }

  const period = sharedPeriod || (minFrom && maxTo
    ? { from: minFrom, to: maxTo, label: `${minFrom} → ${maxTo}` }
    : null);

  return {
    payoutType: 'loss_share',
    period,
    lines,
    summary: {
      distributorCount: lines.length,
      payableCount: lines.filter((l) => l.selected && l.finalAmount > 0).length,
      totalCalculated: round2(lines.reduce((s, l) => s + (l.selected ? l.finalAmount : 0), 0)),
    },
  };
}

export async function calculateDistributorPayoutPreview(opts = {}) {
  const type = String(opts.payoutType || opts.type || 'loss_share').toLowerCase();
  if (type === 'brokerage_share' || type === 'brokerage') {
    return calculateBrokerageShareReleasePreview(opts);
  }
  return calculateLossSharePayoutPreview(opts);
}

export async function createDistributorPayoutDraft({
  adminUserId,
  from,
  to,
  preset,
  lines,
  notes,
  payoutType = 'loss_share',
  distributorIds = null,
  rateOverrides = null,
} = {}) {
  const type = String(payoutType || 'loss_share').toLowerCase();
  const isBrokerage = type === 'brokerage_share' || type === 'brokerage';

  const idsFromLines = (lines || [])
    .map((l) => Number(l.distributorId ?? l.distributor_id))
    .filter((id) => id > 0);
  const resolvedIds =
    Array.isArray(distributorIds) && distributorIds.length
      ? distributorIds
      : idsFromLines.length
        ? idsFromLines
        : null;

  const overridesFromLines = {};
  for (const l of lines || []) {
    const id = Number(l.distributorId ?? l.distributor_id);
    if (!(id > 0)) continue;
    if (l.ratePercent != null || l.rate_percent != null) {
      overridesFromLines[id] = Number(l.ratePercent ?? l.rate_percent);
    }
  }
  const mergedRateOverrides = {
    ...(rateOverrides && typeof rateOverrides === 'object' ? rateOverrides : {}),
    ...overridesFromLines,
  };
  const hasRateOverrides = Object.keys(mergedRateOverrides).length > 0;

  const preview = isBrokerage
    ? await calculateBrokerageShareReleasePreview({
        distributorIds: resolvedIds,
        rateOverrides: hasRateOverrides ? mergedRateOverrides : null,
      })
    : await calculateLossSharePayoutPreview({
        from,
        to,
        preset,
        distributorIds: resolvedIds,
        rateOverrides: hasRateOverrides ? mergedRateOverrides : null,
      });

  const periodFrom =
    toMysqlDateTime(preview.period?.from) ||
    toMysqlDateTime(new Date());
  const periodTo =
    toMysqlDateTime(preview.period?.to) || periodFrom;

  const conn = await getConnection();
  try {
    await conn.beginTransaction();
    const [batchIns] = await conn.execute(
      `INSERT INTO distributor_payout_batches
        (admin_user_id, period_from, period_to, period_preset, payout_type, status, notes)
       VALUES (?, ?, ?, ?, ?, 'draft', ?)`,
      [
        adminUserId || null,
        periodFrom,
        periodTo,
        preset || null,
        isBrokerage ? 'brokerage_share' : 'loss_share',
        notes || null,
      ]
    );
    const batchId = batchIns.insertId;

    const lineMap = new Map((lines || []).map((l) => [Number(l.distributorId ?? l.distributor_id), l]));
    for (const row of preview.lines) {
      const override = lineMap.get(row.distributorId) || {};
      const selected = override.selected != null ? !!override.selected : row.selected;

      let ratePercent = row.ratePercent;
      let calculatedAmount = row.calculatedAmount;
      let totalUserLoss = row.totalUserLoss;

      if (!isBrokerage && (override.ratePercent != null || override.rate_percent != null)) {
        ratePercent = Math.max(0, Number(override.ratePercent ?? override.rate_percent) || 0);
        calculatedAmount = round2((Number(totalUserLoss) * ratePercent) / 100);
      }

      const adjusted = override.adjustedAmount != null ? round2(override.adjustedAmount) : null;
      const finalAmount = selected
        ? round2(adjusted != null ? adjusted : calculatedAmount)
        : 0;

      await conn.execute(
        `INSERT INTO distributor_payout_lines
          (batch_id, distributor_id, earning_model, rate_percent, user_count,
           total_brokerage_base, total_user_loss, calculated_amount, adjusted_amount, final_amount, admin_note, selected)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          batchId,
          row.distributorId,
          row.earningModel === 'loss_share' ? 'loss_share' : row.earningModel === 'share' ? 'share' : 'none',
          ratePercent,
          row.userCount,
          row.totalBrokerageBase,
          totalUserLoss,
          calculatedAmount,
          adjusted,
          finalAmount,
          override.adminNote || null,
          selected ? 1 : 0,
        ]
      );
    }
    await conn.commit();
    return {
      batchId,
      period: preview.period || { from: periodFrom, to: periodTo },
      payoutType: preview.payoutType,
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function markBrokerageLogsReleased(conn, distributorId, releaseAmount) {
  let remaining = round2(releaseAmount);
  if (remaining <= 0) return;
  try {
    const [rows] = await conn.execute(
      `SELECT id, share_amount FROM distributor_trade_brokerage_log
       WHERE distributor_user_id = ? AND released = 0
       ORDER BY id ASC FOR UPDATE`,
      [distributorId]
    );
    for (const row of rows || []) {
      if (remaining <= 0) break;
      const share = round2(Number(row.share_amount) || 0);
      if (share <= 0) {
        await conn.execute(`UPDATE distributor_trade_brokerage_log SET released = 1 WHERE id = ?`, [row.id]);
        continue;
      }
      if (share <= remaining + 0.005) {
        await conn.execute(`UPDATE distributor_trade_brokerage_log SET released = 1 WHERE id = ?`, [row.id]);
        remaining = round2(remaining - share);
      }
    }
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE' || err?.code === 'ER_BAD_FIELD_ERROR') return;
    throw err;
  }
}

async function loadLinkedUserIds(conn, distributorId) {
  const [rows] = await conn.execute(
    `SELECT id FROM users
     WHERE role = 'user' AND (
       distributor_user_id = ?
       OR distributor_code = (SELECT own_refer_code FROM users WHERE id = ? AND role = 'distributor' LIMIT 1)
     )`,
    [distributorId, distributorId]
  );
  return (rows || []).map((r) => Number(r.id)).filter((id) => id > 0);
}

export async function releaseDistributorPayoutBatch(batchId, { lines: lineOverrides } = {}, adminUserId = null) {
  void adminUserId;
  const conn = await getConnection();
  try {
    await conn.beginTransaction();
    const [batchRows] = await conn.execute(
      `SELECT id, status, period_from AS periodFrom, period_to AS periodTo, payout_type AS payoutType
       FROM distributor_payout_batches WHERE id = ? FOR UPDATE`,
      [batchId]
    );
    const batch = batchRows?.[0];
    if (!batch) {
      await conn.rollback();
      throw Object.assign(new Error('Payout batch not found'), { status: 404 });
    }
    if (batch.status === 'released') {
      await conn.rollback();
      throw Object.assign(new Error('Batch already released'), { status: 400 });
    }

    const [lineRows] = await conn.execute(
      `SELECT * FROM distributor_payout_lines WHERE batch_id = ? FOR UPDATE`,
      [batchId]
    );

    const overrideMap = new Map((lineOverrides || []).map((l) => [Number(l.distributorId || l.id), l]));
    const periodToDt = toMysqlDateTime(batch.periodTo) || toMysqlDateTime(new Date());

    let totalReleased = 0;
    for (const line of lineRows || []) {
      const ov = overrideMap.get(Number(line.distributor_id)) || {};
      const selected = ov.selected != null ? !!ov.selected : !!line.selected;
      if (!selected) continue;

      const adjusted = ov.adjustedAmount != null ? round2(ov.adjustedAmount) : null;
      const finalAmount = round2(
        adjusted != null
          ? adjusted
          : line.adjusted_amount != null
            ? Number(line.adjusted_amount)
            : Number(line.calculated_amount)
      );
      if (finalAmount <= 0) continue;

      const earningType = line.earning_model === 'loss_share' ? 'loss_share' : 'brokerage_share';
      const isBrokerageRelease =
        batch.payoutType === 'brokerage_share' || line.earning_model === 'share';

      if (isBrokerageRelease) {
        const [distRows] = await conn.execute(
          `SELECT distributor_locked_brokerage_balance AS lockedBal
           FROM users WHERE id = ? AND role = 'distributor' FOR UPDATE`,
          [line.distributor_id]
        );
        const lockedBal = round2(Number(distRows?.[0]?.lockedBal) || 0);
        if (finalAmount > lockedBal + 0.01) {
          await conn.rollback();
          throw Object.assign(
            new Error(
              `Release amount ₹${finalAmount} exceeds locked brokerage ₹${lockedBal} for distributor ${line.distributor_id}`
            ),
            { status: 400 }
          );
        }
        await conn.execute(
          `UPDATE users
           SET distributor_locked_brokerage_balance = distributor_locked_brokerage_balance - ?,
               distributor_wallet_balance = distributor_wallet_balance + ?
           WHERE id = ? AND role = 'distributor'`,
          [finalAmount, finalAmount, line.distributor_id]
        );
        await markBrokerageLogsReleased(conn, line.distributor_id, finalAmount);
      } else {
        await conn.execute(
          'UPDATE users SET distributor_wallet_balance = distributor_wallet_balance + ? WHERE id = ? AND role = ?',
          [finalAmount, line.distributor_id, 'distributor']
        );

        try {
          await conn.execute(
            `UPDATE users SET last_loss_share_at = ? WHERE id = ? AND role = 'distributor'`,
            [periodToDt, line.distributor_id]
          );
        } catch (err) {
          if (err?.code !== 'ER_BAD_FIELD_ERROR') throw err;
        }

        const linkedIds = await loadLinkedUserIds(conn, line.distributor_id);
        await resetMonthlyPnlForUsers(conn, linkedIds);
      }

      await conn.execute(
        `UPDATE distributor_payout_lines
         SET adjusted_amount = ?, final_amount = ?, selected = 1, admin_note = COALESCE(?, admin_note)
         WHERE id = ?`,
        [adjusted ?? line.adjusted_amount, finalAmount, ov.adminNote || null, line.id]
      );

      await conn.execute(
        `INSERT INTO distributor_earnings
          (distributor_id, user_id, type, amount, base_amount, rate, note, ref_type, ref_id)
         VALUES (?, NULL, ?, ?, ?, ?, ?, 'payout_batch', ?)`,
        [
          line.distributor_id,
          earningType,
          finalAmount,
          line.earning_model === 'loss_share' ? line.total_user_loss : line.total_brokerage_base,
          line.rate_percent,
          `${earningType === 'loss_share' ? 'Loss share' : 'Brokerage share'} payout ${batch.periodFrom} to ${batch.periodTo}`,
          batchId,
        ]
      );

      totalReleased = round2(totalReleased + finalAmount);
    }

    await conn.execute(
      `UPDATE distributor_payout_batches SET status = 'released', released_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [batchId]
    );

    await conn.commit();
    return { batchId, totalReleased, lineCount: lineRows?.length || 0 };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function listDistributorPayoutBatches(limit = 20) {
  const lim = Math.min(50, Math.max(1, Number(limit) || 20));
  const rows = await query(
    `SELECT b.id, b.period_from AS periodFrom, b.period_to AS periodTo, b.period_preset AS periodPreset,
            b.payout_type AS payoutType, b.status, b.notes, b.created_at AS createdAt, b.released_at AS releasedAt,
            (SELECT COALESCE(SUM(final_amount), 0) FROM distributor_payout_lines l WHERE l.batch_id = b.id AND l.selected = 1) AS totalReleased
     FROM distributor_payout_batches b
     ORDER BY b.created_at DESC LIMIT ?`,
    [lim]
  );
  return rows || [];
}

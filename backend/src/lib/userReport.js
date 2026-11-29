/**
 * Full admin user activity report — trades, funding, liquidations, failed attempts, timeline.
 */
import { fetchAdminTradeHistory } from './tradeHistory.js';

const RISK_TYPES = new Set([
  'portfolio_square_off',
  'intraday_square_off',
  'carry_forward',
]);

const WALLET_TYPES = new Set([
  'wallet_deposit',
  'wallet_withdraw',
  'paper_topup',
]);

const CATEGORY_MAP = {
  stock_buy: 'trade',
  stock_sell: 'trade',
  option_buy: 'trade',
  option_sell: 'trade',
  option_close: 'trade',
  option_gtt_exec: 'trade',
  us_stock_buy: 'trade',
  us_stock_sell: 'trade',
  crypto_buy: 'trade',
  crypto_sell: 'trade',
  crypto_close: 'trade',
  intl_buy: 'trade',
  intl_sell: 'trade',
  intl_close: 'trade',
  portfolio_square_off: 'liquidation',
  intraday_square_off: 'liquidation',
  carry_forward: 'risk',
  wallet_deposit: 'deposit',
  wallet_withdraw: 'withdrawal',
  paper_topup: 'deposit',
  fd_invest: 'fd',
  fd_close: 'fd',
  fd_profit: 'fd',
  referral_reward: 'referral',
  referral_transfer_hold: 'referral',
  referral_to_main: 'referral',
  referral_transfer_refund: 'referral',
  distributor_withdraw_hold: 'withdrawal',
  distributor_withdraw: 'withdrawal',
  distributor_withdraw_refund: 'withdrawal',
  admin_balance_credit: 'admin',
  admin_balance_debit: 'admin',
  admin_action: 'admin',
};

function fmtMoney(n) {
  if (n == null || Number.isNaN(Number(n))) return '';
  return Number(n).toFixed(2);
}

function fmtDate(d) {
  if (!d) return '';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function daysBetween(a, b) {
  const ta = new Date(a).getTime();
  const tb = new Date(b).getTime();
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return null;
  return Math.round(Math.abs(tb - ta) / (24 * 60 * 60 * 1000));
}

function categoryForType(type) {
  return CATEGORY_MAP[type] || 'other';
}

function eventLabel(row) {
  const type = row.type;
  const title = row.title || type;
  if (type === 'portfolio_square_off') return 'Account blown — margin liquidation';
  if (type === 'intraday_square_off') return 'Intraday square-off (insufficient equity)';
  if (type === 'wallet_deposit') return 'Deposit credited';
  if (type === 'wallet_withdraw') return 'Withdrawal processed';
  if (type === 'admin_balance_credit') return 'Balance added by admin';
  if (type === 'admin_balance_debit') return 'Balance deducted by admin';
  if (type === 'referral_reward') return 'Referral reward → referral wallet';
  if (type === 'referral_transfer_hold') return 'Referral → Main (hold / pending)';
  if (type === 'referral_to_main') return 'Referral → Main wallet credited';
  if (type === 'referral_transfer_refund') return 'Referral transfer rejected (refunded)';
  if (type === 'distributor_withdraw_hold') return 'Distributor withdraw (hold)';
  if (type === 'distributor_withdraw') return 'Distributor payout processed';
  if (type === 'distributor_withdraw_refund') return 'Distributor withdraw rejected';
  if (type === 'option_buy') return 'Option buy executed';
  if (type === 'option_sell') return 'Option sell / short executed';
  if (type === 'option_close') return 'Option position closed';
  if (type === 'stock_buy') return 'Stock buy executed';
  if (type === 'stock_sell') return 'Stock sell executed';
  return title;
}

function buildInsights({ timeline, deposits, withdrawals, liquidations, failedAttempts, rejectedDeposits, rejectedWithdrawals }) {
  const insights = [];

  if (liquidations.length > 0) {
    insights.push({
      type: 'liquidation',
      severity: 'high',
      text: `Account was liquidated (margin blow) ${liquidations.length} time${liquidations.length === 1 ? '' : 's'}.`,
    });
  }

  if (failedAttempts.length > 0) {
    const byReason = {};
    for (const f of failedAttempts) {
      byReason[f.reasonCode] = (byReason[f.reasonCode] || 0) + 1;
    }
    const top = Object.entries(byReason).sort((a, b) => b[1] - a[1])[0];
    insights.push({
      type: 'failed_orders',
      severity: 'medium',
      text: `${failedAttempts.length} trade${failedAttempts.length === 1 ? '' : 's'} did not open (rejected). Most common reason: ${top?.[0]?.replace(/_/g, ' ') || 'unknown'} (${top?.[1] || 0}×).`,
    });
  }

  const fundingEvents = [...deposits, ...withdrawals]
    .filter((e) => e.status === 'completed' || e.category === 'deposit' || e.category === 'withdrawal')
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  for (let i = 0; i < fundingEvents.length - 1; i++) {
    const cur = fundingEvents[i];
    const next = fundingEvents[i + 1];
    const gap = daysBetween(cur.at, next.at);
    if (gap == null) continue;

    if (cur.category === 'withdrawal' && (next.category === 'deposit' || next.type === 'wallet_deposit' || next.type === 'deposit_completed')) {
      insights.push({
        type: 'funding_pattern',
        severity: 'info',
        text: `Withdrew ₹${fmtMoney(cur.amount)} on ${fmtDate(cur.at)}, then deposited ₹${fmtMoney(next.amount)} ${gap} day${gap === 1 ? '' : 's'} later (${fmtDate(next.at)}).`,
      });
    }
    if ((cur.category === 'deposit' || cur.type === 'wallet_deposit' || cur.type === 'deposit_completed') &&
        (next.category === 'withdrawal' || next.type === 'wallet_withdraw' || next.type === 'withdrawal_completed')) {
      insights.push({
        type: 'funding_pattern',
        severity: 'info',
        text: `Deposited ₹${fmtMoney(cur.amount)} on ${fmtDate(cur.at)}, then withdrew ₹${fmtMoney(next.amount)} ${gap} day${gap === 1 ? '' : 's'} later (${fmtDate(next.at)}).`,
      });
    }
  }

  if (rejectedDeposits.length > 0) {
    insights.push({
      type: 'rejected_deposit',
      severity: 'medium',
      text: `${rejectedDeposits.length} deposit request${rejectedDeposits.length === 1 ? '' : 's'} were rejected and did not credit the wallet.`,
    });
  }

  if (rejectedWithdrawals.length > 0) {
    insights.push({
      type: 'rejected_withdrawal',
      severity: 'medium',
      text: `${rejectedWithdrawals.length} withdrawal request${rejectedWithdrawals.length === 1 ? '' : 's'} were rejected.`,
    });
  }

  const closedTrades = timeline.filter((e) => e.category === 'trade' && e.pnl != null);
  const totalPnl = closedTrades.reduce((s, e) => s + Number(e.pnl || 0), 0);
  if (closedTrades.length > 0) {
    insights.push({
      type: 'pnl',
      severity: totalPnl < 0 ? 'medium' : 'info',
      text: `Closed trade P&L across report: ₹${fmtMoney(totalPnl)} (${closedTrades.length} closing event${closedTrades.length === 1 ? '' : 's'}).`,
    });
  }

  return insights;
}

function timelineToCsvRows(report) {
  const header = ['Date', 'Category', 'Event', 'Details', 'Amount', 'Status', 'Instrument', 'P&L'];
  const rows = [header];
  for (const e of report.timeline) {
    rows.push([
      fmtDate(e.at),
      e.category,
      e.label,
      e.details || '',
      e.amount != null ? fmtMoney(e.amount) : '',
      e.status || '',
      e.instrument || '',
      e.pnl != null ? fmtMoney(e.pnl) : '',
    ]);
  }
  return rows;
}

function escapeCsvCell(v) {
  const s = String(v ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function reportToCsv(report) {
  const lines = [];
  lines.push('User Full Report');
  lines.push(`Name,${escapeCsvCell(report.user?.name)}`);
  lines.push(`Email,${escapeCsvCell(report.user?.email || report.user?.phone)}`);
  lines.push(`Generated,${escapeCsvCell(fmtDate(report.generatedAt))}`);
  lines.push('');
  lines.push('Summary');
  lines.push(`Metric,Value`);
  for (const [k, v] of Object.entries(report.summary)) {
    lines.push(`${escapeCsvCell(k)},${escapeCsvCell(v)}`);
  }
  lines.push('');
  lines.push('Insights');
  lines.push('Type,Severity,Note');
  for (const i of report.insights) {
    lines.push(`${escapeCsvCell(i.type)},${escapeCsvCell(i.severity)},${escapeCsvCell(i.text)}`);
  }
  lines.push('');
  lines.push('Timeline');
  for (const row of timelineToCsvRows(report)) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  if (report.failedAttempts?.length) {
    lines.push('');
    lines.push('Failed Trade Attempts');
    lines.push('Date,Segment,Action,Reason,Message,Instrument');
    for (const f of report.failedAttempts) {
      lines.push([
        fmtDate(f.at),
        f.segment,
        f.action,
        f.reasonCode,
        f.reasonMessage || '',
        f.instrumentName || '',
      ].map(escapeCsvCell).join(','));
    }
  }
  return lines.join('\n');
}

export async function fetchUserFullReport(
  queryFn,
  userId,
  {
    scope = 'all',
    from = null,
    to = null,
    page = 1,
    limit = 50,
    category = 'all',
    paginate = true,
  } = {}
) {
  const uid = Number(userId);
  if (!uid) throw Object.assign(new Error('Invalid user id'), { status: 400 });

  const validDate = (value) => {
    const v = String(value || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
    const parsed = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === v ? v : null;
  };
  const reportScope = scope === 'range' || from || to ? 'range' : 'all';
  if (reportScope === 'range') {
    from = validDate(from);
    to = validDate(to);
    if (!from || !to) {
      throw Object.assign(new Error('Both from and to dates are required'), { status: 400 });
    }
    if (from > to) {
      throw Object.assign(new Error('From date cannot be after to date'), { status: 400 });
    }
  } else {
    from = null;
    to = null;
  }
  const toExclusiveDate = to
    ? new Date(new Date(`${to}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10)
    : null;

  const userRows = await queryFn(
    `SELECT id, name, email, phone, status, created_at AS createdAt,
            main_wallet_balance AS mainWalletBalance, kyc_status AS kycStatus
     FROM users WHERE id = ? LIMIT 1`,
    [uid]
  );
  const user = userRows?.[0];
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });

  let dateFilter = '';
  const dateParams = [];
  if (from) {
    dateFilter += ' AND created_at >= ?';
    dateParams.push(`${from} 00:00:00`);
  }
  if (to) {
    dateFilter += ' AND created_at < ?';
    dateParams.push(`${toExclusiveDate} 00:00:00`);
  }
  const effectiveDateFilter = from
    ? ` AND COALESCE(completed_at, created_at) >= ?
        AND COALESCE(completed_at, created_at) < ?`
    : '';
  const effectiveDateParams = from
    ? [`${from} 00:00:00`, `${toExclusiveDate} 00:00:00`]
    : [];
  const gttDateFilter = from
    ? ` AND COALESCE(updated_at, created_at) >= ?
        AND COALESCE(updated_at, created_at) < ?`
    : '';

  const [
    logRows,
    depositRows,
    withdrawalRows,
    gttRows,
    attemptRows,
    tradeHistory,
  ] = await Promise.all([
    queryFn(
      `SELECT id, type, title, description, amount, ref_type AS refType, ref_id AS refId, created_at AS createdAt
       FROM transaction_log WHERE user_id = ? ${dateFilter} ORDER BY created_at ASC`,
      [uid, ...dateParams]
    ),
    queryFn(
      `SELECT id, amount, status, payment_reference AS paymentReference, rejection_note AS rejectionNote,
              created_at AS createdAt, completed_at AS completedAt, completed_by AS completedBy
       FROM deposit_requests WHERE user_id = ? ${effectiveDateFilter} ORDER BY created_at ASC`,
      [uid, ...effectiveDateParams]
    ),
    queryFn(
      `SELECT id, amount, status, upi_id AS upiId, rejection_note AS rejectionNote,
              created_at AS createdAt, completed_at AS completedAt, completed_by AS completedBy
       FROM withdrawal_requests WHERE user_id = ? ${effectiveDateFilter} ORDER BY created_at ASC`,
      [uid, ...effectiveDateParams]
    ),
    queryFn(
      `SELECT id, display_name AS displayName, status, side, lots, trigger_price AS triggerPrice,
              created_at AS createdAt, updated_at AS updatedAt
       FROM option_gtt_orders WHERE user_id = ? AND status IN ('pending', 'cancelled')
       ${gttDateFilter}
       ORDER BY created_at ASC`,
      [uid, ...effectiveDateParams]
    ).catch(() => []),
    queryFn(
      `SELECT id, segment, action, reason_code AS reasonCode, reason_message AS reasonMessage,
              instrument_name AS instrumentName, requested_qty AS requestedQty, created_at AS createdAt
       FROM order_attempts WHERE user_id = ? ${dateFilter} ORDER BY created_at ASC`,
      [uid, ...dateParams]
    ).catch(() => []),
    fetchAdminTradeHistory(queryFn, { userId: uid, limit: 500, page: 1, status: 'all' }),
  ]);

  const adminIds = [
    ...new Set(
      [...(depositRows || []), ...(withdrawalRows || [])]
        .map((r) => Number(r.completedBy))
        .filter((id) => Number.isFinite(id) && id > 0)
    ),
  ];
  const adminNameById = {};
  if (adminIds.length) {
    const placeholders = adminIds.map(() => '?').join(',');
    const admins = await queryFn(
      `SELECT id, name FROM users WHERE id IN (${placeholders})`,
      adminIds
    ).catch(() => []);
    for (const a of admins || []) {
      adminNameById[Number(a.id)] = a.name || `Admin #${a.id}`;
    }
  }
  const processedBySuffix = (completedBy) => {
    const id = Number(completedBy);
    if (!Number.isFinite(id) || id <= 0) return '';
    const name = adminNameById[id];
    return name ? ` · by ${name}` : ` · by admin #${id}`;
  };

  const timeline = [];
  const liquidations = [];
  const deposits = [];
  const withdrawals = [];

  for (const row of logRows || []) {
    const cat = categoryForType(row.type);
    const entry = {
      id: `log-${row.id}`,
      at: row.createdAt,
      category: cat,
      type: row.type,
      label: eventLabel(row),
      details: row.description || row.title,
      amount: row.amount != null ? Number(row.amount) : null,
      pnl: (cat === 'trade' || cat === 'liquidation') && row.amount != null ? Number(row.amount) : null,
      status: 'completed',
      instrument: null,
      refType: row.refType,
      refId: row.refId,
    };
    timeline.push(entry);
    if (cat === 'liquidation') liquidations.push(entry);
    if (row.type === 'wallet_deposit') deposits.push(entry);
    if (row.type === 'wallet_withdraw') withdrawals.push(entry);
  }

  const rejectedDeposits = [];
  const rejectedWithdrawals = [];

  for (const dr of depositRows || []) {
    if (dr.status === 'pending') {
      timeline.push({
        id: `dep-pending-${dr.id}`,
        at: dr.createdAt,
        category: 'deposit',
        type: 'deposit_pending',
        label: 'Deposit request pending',
        details: `₹${fmtMoney(dr.amount)} — awaiting admin approval`,
        amount: Number(dr.amount),
        status: 'pending',
      });
    } else if (dr.status === 'rejected') {
      rejectedDeposits.push(dr);
      timeline.push({
        id: `dep-rejected-${dr.id}`,
        at: dr.completedAt || dr.createdAt,
        category: 'deposit',
        type: 'deposit_rejected',
        label: 'Deposit request rejected',
        details: (dr.rejectionNote || `₹${fmtMoney(dr.amount)} not credited`) + processedBySuffix(dr.completedBy),
        amount: Number(dr.amount),
        status: 'rejected',
      });
    } else if (dr.status === 'completed') {
      // Prefer the wallet_deposit transaction_log row when present (same as deposits).
      const exists = timeline.some((e) => e.refType === 'deposit_request' && e.refId === dr.id);
      if (!exists) {
        const e = {
          id: `dep-completed-${dr.id}`,
          at: dr.completedAt || dr.createdAt,
          category: 'deposit',
          type: 'deposit_completed',
          label: 'Deposit approved',
          details: `₹${fmtMoney(dr.amount)} credited${processedBySuffix(dr.completedBy)}`,
          amount: Number(dr.amount),
          status: 'completed',
        };
        timeline.push(e);
        deposits.push(e);
      } else {
        const logEntry = timeline.find((e) => e.refType === 'deposit_request' && Number(e.refId) === Number(dr.id));
        if (logEntry && dr.completedBy) {
          logEntry.details = `${logEntry.details || ''}${processedBySuffix(dr.completedBy)}`.trim();
        }
      }
    }
  }

  for (const wr of withdrawalRows || []) {
    if (wr.status === 'pending') {
      timeline.push({
        id: `wd-pending-${wr.id}`,
        at: wr.createdAt,
        category: 'withdrawal',
        type: 'withdrawal_pending',
        label: 'Withdrawal request pending',
        details: `₹${fmtMoney(wr.amount)} to ${wr.upiId || 'UPI'}`,
        amount: Number(wr.amount),
        status: 'pending',
      });
    } else if (wr.status === 'rejected') {
      rejectedWithdrawals.push(wr);
      timeline.push({
        id: `wd-rejected-${wr.id}`,
        at: wr.completedAt || wr.createdAt,
        category: 'withdrawal',
        type: 'withdrawal_rejected',
        label: 'Withdrawal request rejected',
        details: (wr.rejectionNote || `₹${fmtMoney(wr.amount)} refunded to wallet`) + processedBySuffix(wr.completedBy),
        amount: Number(wr.amount),
        status: 'rejected',
      });
    } else if (wr.status === 'completed') {
      // Prefer the wallet_withdraw transaction_log row when present (same as deposits).
      const exists = timeline.some(
        (e) => e.refType === 'withdrawal_request' && Number(e.refId) === Number(wr.id)
      );
      if (!exists) {
        const e = {
          id: `wd-completed-${wr.id}`,
          at: wr.completedAt || wr.createdAt,
          category: 'withdrawal',
          type: 'withdrawal_completed',
          label: 'Withdrawal approved',
          details: `₹${fmtMoney(wr.amount)} paid out${processedBySuffix(wr.completedBy)}`,
          amount: -Math.abs(Number(wr.amount) || 0),
          status: 'completed',
        };
        timeline.push(e);
        withdrawals.push(e);
      } else {
        const logEntry = timeline.find(
          (e) => e.refType === 'withdrawal_request' && Number(e.refId) === Number(wr.id)
        );
        if (logEntry && wr.completedBy) {
          logEntry.details = `${logEntry.details || ''}${processedBySuffix(wr.completedBy)}`.trim();
        }
      }
    }
  }

  for (const g of gttRows || []) {
    timeline.push({
      id: `gtt-${g.id}`,
      at: g.updatedAt || g.createdAt,
      category: 'order_unfilled',
      type: `gtt_${g.status}`,
      label: g.status === 'cancelled' ? 'GTT order cancelled (never triggered)' : 'GTT order still pending',
      details: `${g.displayName || 'Option'} · ${g.side} · ${g.lots} lots @ trigger ₹${fmtMoney(g.triggerPrice)}`,
      amount: null,
      status: g.status,
      instrument: g.displayName,
    });
  }

  const failedAttempts = (attemptRows || []).map((a) => ({
    id: a.id,
    at: a.createdAt,
    segment: a.segment,
    action: a.action,
    reasonCode: a.reasonCode,
    reasonMessage: a.reasonMessage,
    instrumentName: a.instrumentName,
    requestedQty: a.requestedQty,
  }));

  for (const f of failedAttempts) {
    timeline.push({
      id: `attempt-${f.id}`,
      at: f.at,
      category: 'failed_order',
      type: 'order_rejected',
      label: 'Trade did not open',
      details: `${f.segment} ${f.action}: ${f.reasonMessage || f.reasonCode}${f.instrumentName ? ` (${f.instrumentName})` : ''}`,
      amount: null,
      status: 'rejected',
      instrument: f.instrumentName,
    });
  }

  timeline.sort((a, b) => {
    const timeDiff = new Date(b.at).getTime() - new Date(a.at).getTime();
    return timeDiff || String(b.id).localeCompare(String(a.id));
  });

  const tradeCount = (logRows || []).filter((r) => CATEGORY_MAP[r.type] === 'trade').length;
  const gttUnfilled = (gttRows || []).filter((g) => g.status === 'cancelled').length;
  const totalDeposited = deposits.reduce((s, d) => s + Number(d.amount || 0), 0);
  const totalWithdrawn = withdrawals.reduce((s, w) => s + Math.abs(Number(w.amount || 0)), 0);

  const summary = {
    totalTimelineEvents: timeline.length,
    tradesExecuted: tradeCount,
    liquidations: liquidations.length,
    failedOrders: failedAttempts.length,
    gttCancelledOrPending: (gttRows || []).length,
    gttNeverTriggered: gttUnfilled,
    depositsCompleted: deposits.length,
    withdrawalsCompleted: withdrawals.length,
    depositsRejected: rejectedDeposits.length,
    withdrawalsRejected: rejectedWithdrawals.length,
    totalDeposited: fmtMoney(totalDeposited),
    totalWithdrawn: fmtMoney(totalWithdrawn),
    netFunding: fmtMoney(totalDeposited - totalWithdrawn),
    closedTradePnl: fmtMoney(tradeHistory.summary?.totalPnl ?? 0),
    currentBalance: fmtMoney(user.mainWalletBalance),
    accountStatus: user.status,
    memberSince: fmtDate(user.createdAt),
  };

  const insights = buildInsights({
    timeline,
    deposits,
    withdrawals,
    liquidations,
    failedAttempts,
    rejectedDeposits,
    rejectedWithdrawals,
  });

  const normalizedCategory = ['all', 'trades', 'funding', 'risk', 'admin'].includes(category)
    ? category
    : 'all';
  const filteredTimeline = timeline.filter((event) => {
    if (normalizedCategory === 'all') return true;
    if (normalizedCategory === 'trades') return event.category === 'trade';
    if (normalizedCategory === 'funding') {
      return event.category === 'deposit' || event.category === 'withdrawal';
    }
    if (normalizedCategory === 'risk') {
      return ['liquidation', 'risk', 'failed_order', 'order_unfilled'].includes(event.category);
    }
    return event.category === 'admin';
  });
  const pageNum = Math.max(1, Math.floor(Number(page) || 1));
  const limitNum = Math.min(70, Math.max(1, Math.floor(Number(limit) || 50)));
  const offset = (pageNum - 1) * limitNum;
  const pagedTimeline = paginate
    ? filteredTimeline.slice(offset, offset + limitNum)
    : filteredTimeline;
  const timelinePagination = {
    page: pageNum,
    limit: limitNum,
    total: filteredTimeline.length,
    hasMore: paginate ? offset + pagedTimeline.length < filteredTimeline.length : false,
  };

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      status: user.status,
      kycStatus: user.kycStatus,
      mainWalletBalance: Number(user.mainWalletBalance),
      createdAt: user.createdAt,
    },
    generatedAt: new Date().toISOString(),
    range: { scope: reportScope, from, to },
    summary,
    insights,
    timeline: pagedTimeline,
    timelinePagination,
    trades: tradeHistory.trades || [],
    failedAttempts,
    depositRequests: depositRows || [],
    withdrawalRequests: withdrawalRows || [],
    gttOrders: gttRows || [],
  };
}

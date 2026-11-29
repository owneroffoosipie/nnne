/**
 * Per-distributor earnings:
 * - brokerage_mode=share: accrues to locked balance on each trade; admin releases to wallet
 * - brokerage_mode=loss_share: batch-calculated from user losses; admin releases to wallet
 * Deposit commission and extra customer brokerage are discontinued.
 */

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function normalizeBrokerageMode(raw) {
  const m = String(raw || 'none').toLowerCase();
  if (m === 'extra') return 'none';
  return ['none', 'share', 'loss_share'].includes(m) ? m : 'none';
}

export function earningModelLabel(mode) {
  const m = normalizeBrokerageMode(mode);
  if (m === 'share') return 'Brokerage share';
  if (m === 'loss_share') return 'Loss share';
  return 'Disabled';
}

export function mapDistributorEarningsRow(d) {
  if (!d) return null;
  const brokerQrPermissionEnabled = Number(
    d.brokerQrPermissionEnabled ?? d.broker_qr_permission_enabled ?? 0
  ) === 1;
  const brokerQrForceAdmin = Number(
    d.brokerQrForceAdmin ?? d.broker_qr_force_admin ?? 0
  ) === 1;
  const brokerQrEnabled = Number(d.brokerQrEnabled ?? d.broker_qr_enabled ?? 0) === 1;
  const brokerUpiId = String(d.brokerUpiId ?? d.broker_upi_id ?? '').trim();
  const brokerQrUrl = String(d.brokerQrUrl ?? d.broker_qr_url ?? '').trim();
  const brokerQrLabel = String(d.brokerQrLabel ?? d.broker_qr_label ?? '').trim();
  const marketAccessRestricted = Number(
    d.marketAccessRestricted ?? d.market_access_restricted ?? 0
  ) === 1;
  const marketAccessCount = d.marketAccessCount != null ? Number(d.marketAccessCount) : undefined;
  return {
    id: d.id,
    code: d.code,
    name: d.name,
    email: d.email,
    phone: d.phone,
    status: d.status,
    walletBalance: Number(d.walletBalance ?? d.wallet_balance) || 0,
    lockedBrokerageBalance: Number(d.lockedBrokerageBalance ?? d.locked_brokerage_balance ?? d.distributor_locked_brokerage_balance) || 0,
    brokerageMode: normalizeBrokerageMode(d.brokerageMode ?? d.brokerage_mode),
    brokerageValue: Number(d.brokerageValue ?? d.brokerage_value) || 0,
    earningModelLabel: earningModelLabel(d.brokerageMode ?? d.brokerage_mode),
    depositCommissionPercent: 0,
    depositCommissionCap: 0,
    lastLossShareAt: d.lastLossShareAt ?? d.last_loss_share_at ?? null,
    createdAt: d.createdAt ?? d.created_at,
    updatedAt: d.updatedAt ?? d.updated_at,
    userCount: d.userCount != null ? Number(d.userCount) : undefined,
    brokerQrPermissionEnabled,
    brokerQrForceAdmin,
    brokerQrEnabled,
    brokerUpiId,
    brokerQrUrl,
    brokerQrLabel,
    brokerQrConfigured: Boolean(brokerUpiId && brokerQrUrl),
    brokerQrActive:
      brokerQrPermissionEnabled &&
      !brokerQrForceAdmin &&
      brokerQrEnabled &&
      Boolean(brokerUpiId && brokerQrUrl),
    marketAccessRestricted,
    marketAccessCount: Number.isFinite(marketAccessCount) ? marketAccessCount : undefined,
  };
}

const DIST_SELECT = `
  id,
  own_refer_code AS code,
  name, email, phone,
  CASE WHEN status = 'approved' THEN 'active' ELSE 'inactive' END AS status,
  distributor_wallet_balance AS walletBalance,
  distributor_locked_brokerage_balance AS lockedBrokerageBalance,
  brokerage_mode AS brokerageMode,
  brokerage_value AS brokerageValue,
  deposit_commission_percent AS depositCommissionPercent,
  deposit_commission_cap AS depositCommissionCap,
  created_at AS createdAt,
  updated_at AS updatedAt
`;

export async function getDistributorByCode(code, executor) {
  const normalized = String(code || '').trim().toUpperCase().slice(0, 32);
  if (!normalized) return null;
  const rows = await executor(
    `SELECT ${DIST_SELECT} FROM users
     WHERE role = 'distributor' AND own_refer_code = ? AND status = 'approved' LIMIT 1`,
    [normalized.slice(0, 16)]
  );
  return rows?.[0] || null;
}

export async function getDistributorById(id, executor) {
  const distId = Number(id);
  if (!Number.isFinite(distId) || distId <= 0) return null;
  const rows = await executor(
    `SELECT ${DIST_SELECT} FROM users WHERE id = ? AND role = 'distributor' LIMIT 1`,
    [distId]
  );
  return rows?.[0] || null;
}

export async function getDistributorForUser(userId, executor) {
  if (!userId) return null;
  const userRows = await executor(
    `SELECT distributor_user_id AS distributorUserId, distributor_code AS distributorCode
     FROM users WHERE id = ? LIMIT 1`,
    [userId]
  );
  const row = userRows?.[0];
  if (!row) return null;
  if (row.distributorUserId) {
    const byId = await getDistributorById(row.distributorUserId, executor);
    if (byId && String(byId.status) === 'active') return byId;
  }
  const code = row.distributorCode;
  if (!code) return null;
  return getDistributorByCode(code, executor);
}

/**
 * Customer brokerage is never inflated for distributors. Returns base brokerage only.
 * Distributor share is calculated and released by admin in batch payouts.
 */
export function applyDistributorBrokerage(baseBrokerage, distributor) {
  const base = round2(Math.max(0, Number(baseBrokerage) || 0));
  if (!distributor) {
    return { brokerage: base, distributorEarning: 0, distributorId: null, brokerageMode: 'none' };
  }
  const mode = normalizeBrokerageMode(distributor.brokerageMode);
  return {
    brokerage: base,
    distributorEarning: 0,
    distributorId: distributor.id,
    brokerageMode: mode,
  };
}

export function calculateDepositCommission(depositAmount, distributor) {
  const amount = Math.max(0, Number(depositAmount) || 0);
  const percent = Math.max(0, Number(distributor?.depositCommissionPercent) || 0);
  const cap = Math.max(0, Number(distributor?.depositCommissionCap) || 0);
  if (amount <= 0 || percent <= 0) return { commission: 0, percent, cap };
  const raw = (amount * percent) / 100;
  const commission = round2(cap > 0 ? Math.min(raw, cap) : raw);
  return { commission, percent, cap: cap > 0 ? cap : null };
}

async function creditDistributor(conn, {
  distributorId,
  userId,
  type,
  amount,
  baseAmount = null,
  rate = null,
  note = null,
  refType = null,
  refId = null,
}) {
  const amt = round2(amount);
  if (amt <= 0 || !distributorId) return null;

  await conn.execute(
    'UPDATE users SET distributor_wallet_balance = distributor_wallet_balance + ? WHERE id = ? AND role = ?',
    [amt, distributorId, 'distributor']
  );

  const [ins] = await conn.execute(
    `INSERT INTO distributor_earnings
      (distributor_id, user_id, type, amount, base_amount, rate, note, ref_type, ref_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [distributorId, userId || null, type, amt, baseAmount, rate, note, refType, refId]
  );

  return { earningId: ins.insertId, amount: amt };
}

/**
 * Credit brokerage share/extra after a trade. Call inside an open transaction.
 */
export async function creditDistributorBrokerageEarning(conn, {
  userId,
  brokerageAmount,
  distributorEarning,
  distributorId,
  brokerageMode,
  paper = false,
}) {
  if (paper) return null;
  const earning = round2(distributorEarning);
  if (earning <= 0 || !distributorId) return null;

  return creditDistributor(conn, {
    distributorId,
    userId,
    type: 'brokerage',
    amount: earning,
    baseAmount: round2(brokerageAmount),
    rate: brokerageMode === 'share' ? null : earning,
    note: brokerageMode === 'extra'
      ? `Extra brokerage from user trade`
      : `Share of brokerage from user trade`,
    refType: 'trade_brokerage',
    refId: null,
  });
}

/** @deprecated Deposit commission discontinued — no-op */
export async function processDistributorDepositCommission() {
  return null;
}

const IST_TODAY = `DATE(CONVERT_TZ(de.created_at, '+00:00', '+05:30')) = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))`;
const LAST_3_MONTHS = `de.created_at >= (UTC_TIMESTAMP() - INTERVAL 3 MONTH)`;

function emptyEarningSummary() {
  return {
    today: 0,
    last3Months: 0,
    total: 0,
    todayBrokerage: 0,
    todayLossShare: 0,
    last3MonthsBrokerage: 0,
    last3MonthsLossShare: 0,
    brokerageEarned: 0,
    lossShareEarned: 0,
  };
}

function mapEarningSummaryRow(row) {
  if (!row) return emptyEarningSummary();
  return {
    today: Number(row.today) || 0,
    last3Months: Number(row.last3Months) || 0,
    total: Number(row.total) || 0,
    todayBrokerage: Number(row.todayBrokerage) || 0,
    todayLossShare: Number(row.todayLossShare) || 0,
    last3MonthsBrokerage: Number(row.last3MonthsBrokerage) || 0,
    last3MonthsLossShare: Number(row.last3MonthsLossShare) || 0,
    brokerageEarned: Number(row.brokerageEarned) || 0,
    lossShareEarned: Number(row.lossShareEarned) || 0,
  };
}

/**
 * Aggregate earnings for a distributor (optionally scoped to one user).
 * Today = IST calendar day. last3Months = rolling 90-ish days (UTC_TIMESTAMP - 3 MONTH).
 */
export async function getDistributorEarningSummary(distributorId, { userId = null } = {}) {
  const { query } = await import('../db/index.js');
  const params = [distributorId];
  let userFilter = '';
  if (userId != null && userId !== '') {
    userFilter = ' AND de.user_id = ?';
    params.push(Number(userId));
  }

  const rows = await query(
    `SELECT
       COALESCE(SUM(de.amount), 0) AS total,
       COALESCE(SUM(CASE WHEN ${IST_TODAY} THEN de.amount ELSE 0 END), 0) AS today,
       COALESCE(SUM(CASE WHEN ${LAST_3_MONTHS} THEN de.amount ELSE 0 END), 0) AS last3Months,
       COALESCE(SUM(CASE WHEN ${IST_TODAY} AND de.type IN ('brokerage', 'brokerage_share') THEN de.amount ELSE 0 END), 0) AS todayBrokerage,
       COALESCE(SUM(CASE WHEN ${IST_TODAY} AND de.type = 'loss_share' THEN de.amount ELSE 0 END), 0) AS todayLossShare,
       COALESCE(SUM(CASE WHEN ${LAST_3_MONTHS} AND de.type IN ('brokerage', 'brokerage_share') THEN de.amount ELSE 0 END), 0) AS last3MonthsBrokerage,
       COALESCE(SUM(CASE WHEN ${LAST_3_MONTHS} AND de.type = 'loss_share' THEN de.amount ELSE 0 END), 0) AS last3MonthsLossShare,
       COALESCE(SUM(CASE WHEN de.type IN ('brokerage', 'brokerage_share') THEN de.amount ELSE 0 END), 0) AS brokerageEarned,
       COALESCE(SUM(CASE WHEN de.type = 'loss_share' THEN de.amount ELSE 0 END), 0) AS lossShareEarned
     FROM distributor_earnings de
     WHERE de.distributor_id = ?${userFilter}`,
    params
  );
  return mapEarningSummaryRow(rows?.[0]);
}

/**
 * Per-user earning rollups for a distributor's referred users.
 * Returns Map<userId, summary>.
 */
export async function getDistributorEarningsByUserIds(distributorId, userIds = []) {
  const ids = [...new Set((userIds || []).map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0))];
  const map = new Map();
  if (!ids.length) return map;

  const { query } = await import('../db/index.js');
  const placeholders = ids.map(() => '?').join(',');
  const rows = await query(
    `SELECT de.user_id AS userId,
            COALESCE(SUM(de.amount), 0) AS total,
            COALESCE(SUM(CASE WHEN ${IST_TODAY} THEN de.amount ELSE 0 END), 0) AS today,
            COALESCE(SUM(CASE WHEN ${LAST_3_MONTHS} THEN de.amount ELSE 0 END), 0) AS last3Months,
            COALESCE(SUM(CASE WHEN de.type IN ('brokerage', 'brokerage_share') THEN de.amount ELSE 0 END), 0) AS brokerageEarned,
            COALESCE(SUM(CASE WHEN de.type = 'loss_share' THEN de.amount ELSE 0 END), 0) AS lossShareEarned
     FROM distributor_earnings de
     WHERE de.distributor_id = ? AND de.user_id IN (${placeholders})
     GROUP BY de.user_id`,
    [distributorId, ...ids]
  );

  for (const r of rows || []) {
    map.set(Number(r.userId), {
      today: Number(r.today) || 0,
      last3Months: Number(r.last3Months) || 0,
      total: Number(r.total) || 0,
      brokerageEarned: Number(r.brokerageEarned) || 0,
      lossShareEarned: Number(r.lossShareEarned) || 0,
    });
  }
  return map;
}

export async function listDistributorEarnings(distributorId, {
  limit = 50,
  userId = null,
  from = null,
  to = null,
  period = null,
  category = null,
} = {}) {
  const { query } = await import('../db/index.js');
  const where = ['de.distributor_id = ?'];
  const params = [distributorId];

  const cat = String(category || '').toLowerCase();
  if (cat === 'brokerage') {
    where.push("de.type IN ('brokerage', 'brokerage_share')");
  } else if (cat === 'loss') {
    where.push("de.type = 'loss_share'");
  }

  if (userId != null && userId !== '') {
    where.push('de.user_id = ?');
    params.push(Number(userId));
  }

  const periodNorm = String(period || '').toLowerCase();
  if (periodNorm === 'today') {
    where.push(IST_TODAY);
  } else if (periodNorm === '3m' || periodNorm === 'last3months' || periodNorm === 'last_3_months') {
    where.push(LAST_3_MONTHS);
  } else {
    if (from) {
      where.push('de.created_at >= ?');
      params.push(new Date(from));
    }
    if (to) {
      where.push('de.created_at <= ?');
      params.push(new Date(to));
    }
  }

  const lim = Math.min(200, Math.max(1, Number(limit) || 50));

  const rows = await query(
    `SELECT de.id, de.type, de.amount, de.base_amount AS baseAmount, de.rate,
            de.note, de.ref_type AS refType, de.ref_id AS refId, de.created_at AS createdAt,
            de.user_id AS userId, u.name AS userName, u.email AS userEmail
     FROM distributor_earnings de
     LEFT JOIN users u ON u.id = de.user_id
     WHERE ${where.join(' AND ')}
     ORDER BY de.created_at DESC
     LIMIT ${lim}`,
    params
  );
  return (rows || []).map((r) => ({
    ...r,
    userId: r.userId != null ? Number(r.userId) : null,
    amount: Number(r.amount) || 0,
    baseAmount: r.baseAmount != null ? Number(r.baseAmount) : null,
    rate: r.rate != null ? Number(r.rate) : null,
  }));
}

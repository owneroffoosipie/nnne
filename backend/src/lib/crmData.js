/**
 * CRM-safe user & activity data (no passwords, MPIN, or internal flags).
 */
import { query } from '../db/index.js';
import { fetchAdminTradeHistory } from './tradeHistory.js';

const CRM_USER_FIELDS = `
  u.id,
  u.client_id AS clientId,
  u.name,
  u.email,
  u.phone,
  u.role,
  u.status,
  u.kyc_status AS kycStatus,
  u.own_refer_code AS ownReferCode,
  u.referred_by_code AS referredByCode,
  u.referred_by_user_id AS referredByUserId,
  u.distributor_code AS distributorCode,
  u.distributor_user_id AS distributorUserId,
  u.main_wallet_balance AS mainWalletBalance,
  u.referral_wallet_balance AS referralWalletBalance,
  u.options_balance AS optionsBalance,
  u.stocks_balance AS stocksBalance,
  u.signup_state AS signupState,
  u.signup_city AS signupCity,
  u.signup_country AS signupCountry,
  u.last_seen_at AS lastSeenAt,
  u.created_at AS createdAt,
  u.updated_at AS updatedAt,
  (SELECT s.name FROM users s WHERE s.id = u.assigned_sales_id LIMIT 1) AS assignedSalesName,
  (SELECT r.name FROM users r WHERE r.id = u.assigned_rm_id LIMIT 1) AS assignedRmName
`;

function num(v) {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function mapUserForCrm(row) {
  if (!row) return null;
  return {
    id: row.id,
    clientId: row.clientId || null,
    name: row.name || null,
    email: row.email || null,
    phone: row.phone || null,
    role: row.role,
    status: row.status,
    kycStatus: row.kycStatus || null,
    ownReferCode: row.ownReferCode || null,
    referredByCode: row.referredByCode || null,
    referredByUserId: row.referredByUserId ?? null,
    distributorCode: row.distributorCode || null,
    distributorUserId: row.distributorUserId ?? null,
    referralCount: row.referralCount != null ? Number(row.referralCount) || 0 : undefined,
    wallets: {
      main: num(row.mainWalletBalance),
      referral: num(row.referralWalletBalance),
      options: num(row.optionsBalance),
      stocks: num(row.stocksBalance),
    },
    location: {
      state: row.signupState || null,
      city: row.signupCity || null,
      country: row.signupCountry || null,
    },
    assignedSalesName: row.assignedSalesName || null,
    assignedRmName: row.assignedRmName || null,
    lastSeenAt: row.lastSeenAt || null,
    createdAt: row.createdAt || null,
    updatedAt: row.updatedAt || null,
  };
}

export async function fetchCrmUsers(queryFn, { page = 1, limit = 50, status, search, updatedSince } = {}) {
  const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const offset = (pageNum - 1) * limitNum;

  let where = "u.role = 'user'";
  const params = [];

  if (status && ['pending', 'approved', 'rejected'].includes(status)) {
    where += ' AND u.status = ?';
    params.push(status);
  }
  if (search) {
    where += ' AND (u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR u.client_id LIKE ?)';
    const s = `%${String(search).trim()}%`;
    params.push(s, s, s, s);
  }
  if (updatedSince) {
    where += ' AND u.updated_at >= ?';
    params.push(updatedSince);
  }

  const [countRows, rows] = await Promise.all([
    queryFn(`SELECT COUNT(*) AS total FROM users u WHERE ${where}`, params),
    queryFn(
      `SELECT ${CRM_USER_FIELDS}
       FROM users u
       WHERE ${where}
       ORDER BY u.updated_at DESC, u.id DESC
       LIMIT ${limitNum} OFFSET ${offset}`,
      params
    ),
  ]);

  const total = Number(countRows?.[0]?.total) || 0;
  return {
    users: (rows || []).map(mapUserForCrm),
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
    },
  };
}

export async function fetchCrmUserById(queryFn, userId) {
  const rows = await queryFn(
    `SELECT ${CRM_USER_FIELDS} FROM users u WHERE u.id = ? AND u.role = 'user' LIMIT 1`,
    [userId]
  );
  return mapUserForCrm(rows?.[0]);
}

export async function fetchCrmUserByClientId(queryFn, clientId) {
  const rows = await queryFn(
    `SELECT ${CRM_USER_FIELDS} FROM users u WHERE u.client_id = ? AND u.role = 'user' LIMIT 1`,
    [String(clientId).trim()]
  );
  return mapUserForCrm(rows?.[0]);
}

export async function fetchCrmUserByEmail(queryFn, email) {
  const rows = await queryFn(
    `SELECT ${CRM_USER_FIELDS} FROM users u WHERE u.email = ? AND u.role = 'user' LIMIT 1`,
    [String(email).trim().toLowerCase()]
  );
  return mapUserForCrm(rows?.[0]);
}

export async function fetchCrmUserByPhone(queryFn, phone) {
  const digits = String(phone || '').replace(/\D/g, '').slice(-10);
  if (digits.length !== 10) return null;
  const rows = await queryFn(
    `SELECT ${CRM_USER_FIELDS} FROM users u WHERE u.phone = ? AND u.role = 'user' LIMIT 1`,
    [digits]
  );
  return mapUserForCrm(rows?.[0]);
}

export async function fetchCrmUserByReferCode(queryFn, referCode) {
  const code = String(referCode || '').trim().toUpperCase();
  if (!code) return null;
  const rows = await queryFn(
    `SELECT ${CRM_USER_FIELDS} FROM users u WHERE u.own_refer_code = ? AND u.role = 'user' LIMIT 1`,
    [code]
  );
  return mapUserForCrm(rows?.[0]);
}

export async function fetchCrmReferrals(queryFn, userId, { page = 1, limit = 50 } = {}) {
  const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const offset = (pageNum - 1) * limitNum;

  const where = 'referred_by_user_id = ? AND role = \'user\'';
  const params = [userId];

  const [countRows, rows] = await Promise.all([
    queryFn(`SELECT COUNT(*) AS total FROM users WHERE ${where}`, params),
    queryFn(
      `SELECT id, client_id AS clientId, name, email, phone, status, own_refer_code AS ownReferCode,
              created_at AS createdAt
       FROM users WHERE ${where}
       ORDER BY created_at DESC
       LIMIT ${limitNum} OFFSET ${offset}`,
      params
    ),
  ]);

  const total = Number(countRows?.[0]?.total) || 0;
  return {
    referrals: rows || [],
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
    },
  };
}

export async function fetchCrmReferralSummary(queryFn, userId) {
  const user = await fetchCrmUserById(queryFn, userId);
  if (!user) return null;

  const countRows = await queryFn(
    'SELECT COUNT(*) AS cnt FROM users WHERE referred_by_user_id = ? AND role = \'user\'',
    [userId]
  ).catch(() => [{ cnt: 0 }]);

  let referredBy = null;
  if (user.referredByUserId) {
    const refRows = await queryFn(
      `SELECT id, client_id AS clientId, name, email, own_refer_code AS ownReferCode
       FROM users WHERE id = ? LIMIT 1`,
      [user.referredByUserId]
    ).catch(() => []);
    referredBy = refRows?.[0] || null;
  }

  return {
    ownReferCode: user.ownReferCode,
    referredByCode: user.referredByCode,
    referredBy,
    referralCount: Number(countRows?.[0]?.cnt) || 0,
  };
}

export async function fetchCrmDeposits(queryFn, userId, { page = 1, limit = 50, status } = {}) {
  const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const offset = (pageNum - 1) * limitNum;

  let where = 'user_id = ?';
  const params = [userId];
  if (status && ['pending', 'completed', 'rejected'].includes(status)) {
    where += ' AND status = ?';
    params.push(status);
  }

  const [countRows, rows] = await Promise.all([
    queryFn(`SELECT COUNT(*) AS total FROM deposit_requests WHERE ${where}`, params),
    queryFn(
      `SELECT id, amount, status, payment_reference AS paymentReference,
              rejection_note AS rejectionNote, created_at AS createdAt, completed_at AS completedAt
       FROM deposit_requests WHERE ${where}
       ORDER BY created_at DESC LIMIT ${limitNum} OFFSET ${offset}`,
      params
    ),
  ]);

  const total = Number(countRows?.[0]?.total) || 0;
  return {
    deposits: (rows || []).map((r) => ({ ...r, amount: num(r.amount) })),
    pagination: { page: pageNum, limit: limitNum, total, totalPages: Math.ceil(total / limitNum) || 1 },
  };
}

export async function fetchCrmWithdrawals(queryFn, userId, { page = 1, limit = 50, status } = {}) {
  const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const offset = (pageNum - 1) * limitNum;

  let where = 'user_id = ?';
  const params = [userId];
  if (status && ['pending', 'completed', 'rejected'].includes(status)) {
    where += ' AND status = ?';
    params.push(status);
  }

  const [countRows, rows] = await Promise.all([
    queryFn(`SELECT COUNT(*) AS total FROM withdrawal_requests WHERE ${where}`, params),
    queryFn(
      `SELECT id, amount, status, upi_id AS upiId, account_name AS accountName,
              rejection_note AS rejectionNote, created_at AS createdAt, completed_at AS completedAt
       FROM withdrawal_requests WHERE ${where}
       ORDER BY created_at DESC LIMIT ${limitNum} OFFSET ${offset}`,
      params
    ),
  ]);

  const total = Number(countRows?.[0]?.total) || 0;
  return {
    withdrawals: (rows || []).map((r) => ({ ...r, amount: num(r.amount) })),
    pagination: { page: pageNum, limit: limitNum, total, totalPages: Math.ceil(total / limitNum) || 1 },
  };
}

export async function fetchCrmKyc(queryFn, userId) {
  const rows = await queryFn(
    `SELECT id, full_name AS fullName, status,
            created_at AS createdAt, verified_at AS verifiedAt
     FROM kyc_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`,
    [userId]
  );
  const row = rows?.[0];
  if (!row) return null;
  return {
    id: row.id,
    fullName: row.fullName || null,
    status: row.status,
    createdAt: row.createdAt,
    verifiedAt: row.verifiedAt || null,
  };
}

export async function fetchCrmTrades(queryFn, userId, { page = 1, limit = 50 } = {}) {
  const result = await fetchAdminTradeHistory(queryFn, {
    userId,
    page,
    limit,
    status: 'all',
  });
  const trades = (result.trades || []).map((t) => ({
    id: t.logId,
    instrument: t.instrumentName,
    segment: t.segment,
    side: t.side,
    qty: t.qty,
    lotSize: t.lotSize,
    entryPrice: t.entryPrice,
    exitPrice: t.exitPrice,
    pnl: t.pnl,
    status: t.status,
    entryTime: t.entryTime,
    exitTime: t.exitTime,
  }));
  return { trades, pagination: result.pagination, summary: result.summary };
}

/** Resolve user id from numeric id, client_id, email, or phone */
export async function resolveCrmUserRef(queryFn, ref) {
  const raw = String(ref || '').trim();
  if (!raw) return null;

  const idNum = parseInt(raw, 10);
  if (raw === String(idNum) && idNum > 0) {
    const user = await fetchCrmUserById(queryFn, idNum);
    return user ? { userId: idNum, user } : null;
  }

  if (raw.includes('@')) {
    const user = await fetchCrmUserByEmail(queryFn, raw);
    return user ? { userId: user.id, user } : null;
  }

  const phoneDigits = raw.replace(/\D/g, '');
  if (phoneDigits.length === 10) {
    const user = await fetchCrmUserByPhone(queryFn, phoneDigits);
    return user ? { userId: user.id, user } : null;
  }

  const user = await fetchCrmUserByClientId(queryFn, raw);
  return user ? { userId: user.id, user } : null;
}

export { query };

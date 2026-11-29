/**
 * Build CRM webhook payloads from DB records.
 */
import { query } from '../db/index.js';
import { fetchCrmUserById, mapUserForCrm } from './crmData.js';
import { emitCrmWebhook } from './webhookEmitter.js';

async function fetchReferrerSummary(referrerUserId) {
  if (!referrerUserId) return null;
  const rows = await query(
    `SELECT id, client_id AS clientId, name, email, phone, own_refer_code AS ownReferCode, role
     FROM users WHERE id = ? LIMIT 1`,
    [referrerUserId]
  ).catch(() => []);
  const r = rows?.[0];
  if (!r) return null;
  return {
    id: r.id,
    clientId: r.clientId || null,
    name: r.name || null,
    email: r.email || null,
    phone: r.phone || null,
    ownReferCode: r.ownReferCode || null,
    role: r.role,
  };
}

export async function buildUserRegisteredPayload(userId) {
  const rows = await query(
    `SELECT u.id, u.client_id AS clientId, u.name, u.email, u.phone, u.role, u.status,
            u.kyc_status AS kycStatus, u.own_refer_code AS ownReferCode,
            u.referred_by_code AS referredByCode, u.referred_by_user_id AS referredByUserId,
            u.distributor_code AS distributorCode, u.distributor_user_id AS distributorUserId,
            u.signup_state AS signupState, u.signup_city AS signupCity, u.signup_country AS signupCountry,
            u.created_at AS createdAt,
            (SELECT COUNT(*) FROM users r WHERE r.referred_by_user_id = u.id) AS referralCount
     FROM users u WHERE u.id = ? LIMIT 1`,
    [userId]
  ).catch(() => []);

  const row = rows?.[0];
  if (!row) return null;

  const user = mapUserForCrm(row);
  user.referralCount = Number(row.referralCount) || 0;

  let referral = null;
  if (row.referredByUserId) {
    const referrer = await fetchReferrerSummary(row.referredByUserId);
    referral = {
      type: 'referral',
      usedCode: row.referredByCode || null,
      referrer,
    };
  } else if (row.distributorUserId) {
    const referrer = await fetchReferrerSummary(row.distributorUserId);
    referral = {
      type: 'distributor',
      usedCode: row.distributorCode || null,
      referrer,
    };
  }

  return { user, referral };
}

export async function buildDepositPayload(depositId, { action } = {}) {
  const rows = await query(
    `SELECT d.id, d.user_id AS userId, d.amount, d.status,
            d.payment_reference AS paymentReference, d.payment_method AS paymentMethod,
            d.rejection_note AS rejectionNote, d.created_at AS createdAt, d.completed_at AS completedAt,
            u.client_id AS clientId, u.name AS userName, u.email AS userEmail
     FROM deposit_requests d
     JOIN users u ON u.id = d.user_id
     WHERE d.id = ? LIMIT 1`,
    [depositId]
  ).catch(() => []);

  const row = rows?.[0];
  if (!row) return null;

  const reference = `DEP${String(row.id).padStart(6, '0')}`;
  const user = await fetchCrmUserById(query, row.userId);

  return {
    deposit: {
      id: row.id,
      reference,
      amount: Number(row.amount) || 0,
      status: row.status,
      paymentReference: row.paymentReference || null,
      paymentMethod: row.paymentMethod || null,
      rejectionNote: row.rejectionNote || null,
      createdAt: row.createdAt,
      completedAt: row.completedAt || null,
    },
    user: user || {
      id: row.userId,
      clientId: row.clientId,
      name: row.userName,
      email: row.userEmail,
    },
    action: action || null,
  };
}

export async function buildWithdrawalPayload(withdrawalId, { action } = {}) {
  const rows = await query(
    `SELECT w.id, w.user_id AS userId, w.amount, w.status,
            w.upi_id AS upiId, w.account_name AS accountName,
            w.rejection_note AS rejectionNote, w.created_at AS createdAt, w.completed_at AS completedAt,
            u.client_id AS clientId, u.name AS userName, u.email AS userEmail
     FROM withdrawal_requests w
     JOIN users u ON u.id = w.user_id
     WHERE w.id = ? LIMIT 1`,
    [withdrawalId]
  ).catch(() => []);

  const row = rows?.[0];
  if (!row) return null;

  const reference = `WDR${String(row.id).padStart(6, '0')}`;
  const user = await fetchCrmUserById(query, row.userId);

  return {
    withdrawal: {
      id: row.id,
      reference,
      amount: Number(row.amount) || 0,
      status: row.status,
      upiId: row.upiId || null,
      accountName: row.accountName || null,
      rejectionNote: row.rejectionNote || null,
      createdAt: row.createdAt,
      completedAt: row.completedAt || null,
    },
    user: user || {
      id: row.userId,
      clientId: row.clientId,
      name: row.userName,
      email: row.userEmail,
    },
    action: action || null,
  };
}

export async function emitUserRegisteredWebhook(userId) {
  const payload = await buildUserRegisteredPayload(userId);
  if (payload) emitCrmWebhook('user.registered', payload);
}

export async function emitDepositWebhook(depositId, eventType, { action } = {}) {
  const payload = await buildDepositPayload(depositId, { action });
  if (payload) emitCrmWebhook(eventType, payload);
}

export async function emitWithdrawalWebhook(withdrawalId, eventType, { action } = {}) {
  const payload = await buildWithdrawalPayload(withdrawalId, { action });
  if (payload) emitCrmWebhook(eventType, payload);
}

import { query } from '../db/index.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CLIENT_ID_PREFIX = 'TB';
const CLIENT_ID_BODY_LEN = 8;

export function normalizeReferCode(raw) {
  if (raw == null) return null;
  const code = String(raw).trim().toUpperCase();
  return code || null;
}

export function normalizeClientId(raw) {
  if (raw == null) return null;
  const code = String(raw).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code || null;
}

function randomCode(length) {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

export async function generateUniqueReferCode(executor = query) {
  for (let attempt = 0; attempt < 25; attempt++) {
    const code = randomCode(8);
    const rows = await executor('SELECT id FROM users WHERE own_refer_code = ? LIMIT 1', [code]);
    if (!rows?.length) return code;
  }
  throw new Error('Could not generate referral code');
}

/** Public client ID e.g. TB4K9MH2P7 — distinct from referral codes */
export async function generateUniqueClientId(executor = query) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const code = `${CLIENT_ID_PREFIX}${randomCode(CLIENT_ID_BODY_LEN)}`;
    const rows = await executor('SELECT id FROM users WHERE client_id = ? LIMIT 1', [code]);
    if (!rows?.length) return code;
  }
  throw new Error('Could not generate client ID');
}

/** Ensure user has a client_id; returns the id (existing or newly assigned). */
export async function ensureUserClientId(userId, executor = query) {
  const rows = await executor(
    'SELECT client_id AS clientId FROM users WHERE id = ? LIMIT 1',
    [userId]
  );
  const existing = normalizeClientId(rows?.[0]?.clientId);
  if (existing) return existing;
  const clientId = await generateUniqueClientId(executor);
  await executor('UPDATE users SET client_id = ? WHERE id = ? AND client_id IS NULL', [clientId, userId]);
  const again = await executor(
    'SELECT client_id AS clientId FROM users WHERE id = ? LIMIT 1',
    [userId]
  );
  return normalizeClientId(again?.[0]?.clientId) || clientId;
}

export async function findUserByReferCode(code, executor = query) {
  const normalized = normalizeReferCode(code);
  if (!normalized) return null;
  const rows = await executor(
    `SELECT id, name, role, status, own_refer_code AS ownReferCode
     FROM users WHERE own_refer_code = ? LIMIT 1`,
    [normalized]
  );
  return rows?.[0] || null;
}

export async function getReferralSettings(executor = query) {
  const rows = await executor(
    `SELECT \`key\`, \`value\` FROM app_settings
     WHERE \`key\` IN (
       'refer_commission_percent',
       'refer_commission_cap',
       'referral_transfer_requires_approval'
     )`
  );
  const map = Object.fromEntries((rows || []).map((r) => [r.key, r.value]));
  const percent = Math.max(0, Number(map.refer_commission_percent) || 0);
  const cap = Math.max(0, Number(map.refer_commission_cap) || 0);
  const requiresApproval = String(map.referral_transfer_requires_approval ?? '1') !== '0';
  return { commissionPercent: percent, commissionCap: cap, requiresApproval };
}

export function calculateReferralCommission(depositAmount, settings) {
  const amount = Math.max(0, Number(depositAmount) || 0);
  const percent = Math.max(0, Number(settings?.commissionPercent) || 0);
  const cap = Math.max(0, Number(settings?.commissionCap) || 0);
  if (amount <= 0 || percent <= 0) return { commission: 0, percent, cap };
  const raw = (amount * percent) / 100;
  const commission = cap > 0 ? Math.min(raw, cap) : raw;
  return {
    commission: Math.round(commission * 100) / 100,
    percent,
    cap: cap > 0 ? cap : null,
  };
}

/**
 * Pay referral commission on first approved deposit. Call inside an open transaction.
 */
export async function processFirstDepositReferralReward(conn, {
  depositorUserId,
  depositRequestId,
  depositAmount,
}) {
  const amount = Number(depositAmount) || 0;
  if (amount <= 0) return null;

  const [priorRows] = await conn.execute(
    `SELECT COUNT(*) AS cnt FROM deposit_requests
     WHERE user_id = ? AND status = 'completed' AND id <> ?`,
    [depositorUserId, depositRequestId]
  );
  const priorCount = Number(priorRows?.[0]?.cnt) || 0;
  if (priorCount > 0) return null;

  const [userRows] = await conn.execute(
    'SELECT referred_by_code AS referredByCode FROM users WHERE id = ? LIMIT 1',
    [depositorUserId]
  );
  const referredByCode = normalizeReferCode(userRows?.[0]?.referredByCode);
  if (!referredByCode) return null;

  const [referrerRows] = await conn.execute(
    'SELECT id, name FROM users WHERE own_refer_code = ? LIMIT 1',
    [referredByCode]
  );
  const referrer = referrerRows?.[0];
  if (!referrer?.id || Number(referrer.id) === Number(depositorUserId)) return null;

  const settings = await getReferralSettings(async (sql, params) => {
    const [rows] = await conn.execute(sql, params);
    return rows;
  });
  const { commission, percent, cap } = calculateReferralCommission(amount, settings);
  if (commission <= 0) return null;

  const [dupRows] = await conn.execute(
    'SELECT id FROM referral_rewards WHERE deposit_request_id = ? LIMIT 1',
    [depositRequestId]
  );
  if (dupRows?.length) return null;

  await conn.execute(
    'UPDATE users SET referral_wallet_balance = referral_wallet_balance + ? WHERE id = ?',
    [commission, referrer.id]
  );

  const [ins] = await conn.execute(
    `INSERT INTO referral_rewards
      (referrer_user_id, referred_user_id, deposit_request_id, deposit_amount, commission_percent, commission_amount, commission_cap)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [referrer.id, depositorUserId, depositRequestId, amount, percent, commission, cap]
  );

  await conn.execute(
    `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id, metadata)
     VALUES (?, 'referral_reward', 'Referral reward', ?, ?, 'referral_reward', ?, ?)`,
    [
      referrer.id,
      `[Referral] Commission on first deposit ₹${amount.toFixed(2)} → referral wallet`,
      commission,
      ins.insertId,
      JSON.stringify({ wallet: 'referral', label: 'Referral reward' }),
    ]
  );

  return {
    referrerUserId: referrer.id,
    commission,
    rewardId: ins.insertId,
  };
}

/**
 * Move amount from referral_wallet → main_wallet.
 * Debits referral immediately. If requiresApproval, leaves pending for admin;
 * otherwise credits main in the same transaction.
 */
export async function createReferralTransfer(conn, {
  userId,
  amount,
  adminUserId = null,
  forceDirect = null,
}) {
  const amountNum = Math.round(Number(amount) * 100) / 100;
  if (!Number.isFinite(amountNum) || amountNum <= 0) {
    const err = new Error('Valid amount is required');
    err.status = 400;
    throw err;
  }

  const settings = await getReferralSettings(async (sql, params) => {
    const [rows] = await conn.execute(sql, params);
    return rows;
  });
  const requiresApproval =
    forceDirect === true ? false : forceDirect === false ? true : settings.requiresApproval;

  const [users] = await conn.execute(
    'SELECT id, referral_wallet_balance FROM users WHERE id = ? FOR UPDATE',
    [userId]
  );
  const user = users?.[0];
  if (!user) {
    const err = new Error('User not found');
    err.status = 404;
    throw err;
  }
  const bal = Number(user.referral_wallet_balance) || 0;
  if (bal < amountNum) {
    const err = new Error('Insufficient referral wallet balance');
    err.status = 400;
    err.balance = bal;
    throw err;
  }

  await conn.execute(
    'UPDATE users SET referral_wallet_balance = referral_wallet_balance - ? WHERE id = ?',
    [amountNum, userId]
  );

  const [ins] = await conn.execute(
    `INSERT INTO referral_transfer_requests (user_id, amount, status)
     VALUES (?, ?, ?)`,
    [userId, amountNum, requiresApproval ? 'pending' : 'completed']
  );
  const requestId = ins.insertId;

  await conn.execute(
    `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id, metadata)
     VALUES (?, 'referral_transfer_hold', 'Referral transfer hold', ?, ?, 'referral_transfer_request', ?, ?)`,
    [
      userId,
      `[Referral] ₹${amountNum.toFixed(2)} held from referral wallet${requiresApproval ? ' (awaiting admin approval)' : ' (auto)'}`,
      -amountNum,
      requestId,
      JSON.stringify({
        wallet: 'referral',
        label: 'Referral → Main (hold)',
        requiresApproval,
      }),
    ]
  );

  if (!requiresApproval) {
    await conn.execute(
      'UPDATE users SET main_wallet_balance = main_wallet_balance + ? WHERE id = ?',
      [amountNum, userId]
    );
    if (adminUserId) {
      await conn.execute(
        `UPDATE referral_transfer_requests
         SET completed_at = CURRENT_TIMESTAMP, completed_by = ? WHERE id = ?`,
        [adminUserId, requestId]
      );
    } else {
      await conn.execute(
        `UPDATE referral_transfer_requests SET completed_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [requestId]
      );
    }
    await conn.execute(
      `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id, metadata)
       VALUES (?, 'referral_to_main', 'Referral → Main wallet', ?, ?, 'referral_transfer_request', ?, ?)`,
      [
        userId,
        `[Referral] ₹${amountNum.toFixed(2)} credited to main wallet (direct transfer)`,
        amountNum,
        requestId,
        JSON.stringify({ wallet: 'main', label: 'Referral → Main', mode: 'direct' }),
      ]
    );
  }

  return {
    id: requestId,
    amount: amountNum,
    status: requiresApproval ? 'pending' : 'completed',
    requiresApproval,
  };
}

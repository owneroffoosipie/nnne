import { query, getConnection } from '../db/index.js';
import { isPaperMode } from './paperTrading.js';

export const SUBSCRIPTION_DAYS = 30;
const GATEWAY_BASE = (process.env.GATEWAY_BASE_URL || 'https://codydeveloper.xyz').replace(/\/$/, '');

export async function expireSubscriptionIfNeeded(userId) {
  await query(
    `UPDATE users SET subscription_active = 0
     WHERE id = ? AND subscription_active = 1
       AND subscription_expires_at IS NOT NULL AND subscription_expires_at <= NOW()`,
    [userId]
  );
}

export async function getUserSubscription(userId) {
  await expireSubscriptionIfNeeded(userId);
  const rows = await query(
    `SELECT subscription_active, subscription_started_at, subscription_expires_at, subscription_order_id
     FROM users WHERE id = ?`,
    [userId]
  );
  const u = rows[0] || {};
  const expiresAt = u.subscription_expires_at;
  const startedAt = u.subscription_started_at;
  const active =
    Boolean(u.subscription_active) &&
    expiresAt != null &&
    new Date(expiresAt).getTime() > Date.now();
  return {
    active,
    started_at: startedAt,
    expires_at: expiresAt,
    order_id: u.subscription_order_id || null,
    days: SUBSCRIPTION_DAYS,
  };
}

export async function isPremiumRequired(userId) {
  if (!(await isPaperMode())) return false;
  const sub = await getUserSubscription(userId);
  return !sub.active;
}

export async function checkGatewayStatus(orderId) {
  const url = `${GATEWAY_BASE}/api/status.php?order_id=${encodeURIComponent(orderId)}`;
  const res = await fetch(url);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `Gateway status check failed (${res.status})`);
  }
  return res.json();
}

export function buildPaymentUrl(orderId, user = {}) {
  const params = new URLSearchParams({ order_id: orderId });
  if (user.name) params.set('name', String(user.name));
  if (user.email) params.set('email', String(user.email));
  if (user.phone) params.set('mobile', String(user.phone));
  return `${GATEWAY_BASE}/index.php?${params.toString()}`;
}

export async function getPendingSubscriptionOrder(userId) {
  const rows = await query(
    `SELECT order_id, status, created_at
     FROM subscription_orders
     WHERE user_id = ? AND status = 'pending'
     ORDER BY created_at DESC
     LIMIT 1`,
    [userId]
  );
  const row = rows[0];
  if (!row) return null;
  return {
    order_id: row.order_id,
    status: row.status,
    created_at: row.created_at,
  };
}

export async function createSubscriptionOrder(userId) {
  const orderId = `PX${userId}T${Date.now()}`;
  await query(
    `INSERT INTO subscription_orders (user_id, order_id, status) VALUES (?, ?, 'pending')`,
    [userId, orderId]
  );
  await query(`UPDATE users SET subscription_order_id = ? WHERE id = ?`, [orderId, userId]);
  return orderId;
}

export async function activateSubscription(userId, orderId) {
  const conn = await getConnection();
  try {
    await conn.beginTransaction();
    const [orderRows] = await conn.execute(
      `SELECT id, status FROM subscription_orders WHERE order_id = ? AND user_id = ? FOR UPDATE`,
      [orderId, userId]
    );
    if (!orderRows[0]) {
      const err = new Error('Order not found');
      err.code = 'ORDER_NOT_FOUND';
      throw err;
    }
    if (orderRows[0].status === 'paid') {
      await conn.commit();
      return getUserSubscription(userId);
    }

    const [userRows] = await conn.execute(
      `SELECT subscription_active, subscription_started_at, subscription_expires_at
       FROM users WHERE id = ?`,
      [userId]
    );
    const existing = userRows[0] || {};
    const now = new Date();
    let base = now;
    if (existing.subscription_active && existing.subscription_expires_at) {
      const currentExpiry = new Date(existing.subscription_expires_at);
      if (currentExpiry > now) base = currentExpiry;
    }
    const expires = new Date(base);
    expires.setDate(expires.getDate() + SUBSCRIPTION_DAYS);
    const startedAt = existing.subscription_started_at || now;

    await conn.execute(
      `UPDATE users
       SET subscription_active = 1,
           subscription_started_at = ?,
           subscription_expires_at = ?,
           subscription_order_id = ?
       WHERE id = ?`,
      [startedAt, expires, orderId, userId]
    );
    await conn.execute(
      `UPDATE subscription_orders SET status = 'paid', paid_at = NOW() WHERE order_id = ?`,
      [orderId]
    );
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  return getUserSubscription(userId);
}

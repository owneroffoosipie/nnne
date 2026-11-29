import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { query } from '../db/index.js';
import { getClientIp } from './userIp.js';

const JWT_SECRET = process.env.JWT_SECRET || 'change-me-in-production';
const JWT_EXPIRY = process.env.JWT_EXPIRY || '7d';

let defaultLimitCache = { value: 3, at: 0 };
const DEFAULT_CACHE_MS = 5000;
let tableReady = null;

/** Short-lived account status cache so ban kicks apply quickly without a DB hit every request. */
const statusCache = new Map(); // userId -> { status, at }
const STATUS_CACHE_MS = 3000;

async function ensureSessionsTable() {
  if (tableReady === true) return true;
  if (tableReady === false) return false;
  tableReady = query('SELECT 1 FROM user_auth_sessions LIMIT 1')
    .then(() => true)
    .catch(() => false);
  return tableReady;
}

export async function getDefaultMaxConcurrentSessions() {
  const now = Date.now();
  if (now - defaultLimitCache.at < DEFAULT_CACHE_MS) return defaultLimitCache.value;

  const rows = await query(
    "SELECT `value` FROM app_settings WHERE `key` = 'max_concurrent_sessions_default' LIMIT 1"
  ).catch(() => []);
  const raw = rows?.[0]?.value;
  const n = raw === '' || raw == null ? 3 : Math.floor(Number(raw));
  const value = Number.isFinite(n) && n >= 0 ? n : 3;
  defaultLimitCache = { value, at: now };
  return value;
}

export function invalidateSessionLimitCache() {
  defaultLimitCache.at = 0;
}

export function invalidateUserAuthCache(userId) {
  const id = Number(userId);
  if (Number.isFinite(id)) statusCache.delete(id);
}

export async function getUserAccountStatus(userId) {
  const id = Number(userId);
  if (!Number.isFinite(id)) return null;
  const now = Date.now();
  const cached = statusCache.get(id);
  if (cached && now - cached.at < STATUS_CACHE_MS) return cached.status;

  const rows = await query('SELECT status FROM users WHERE id = ? LIMIT 1', [id]).catch(() => []);
  const status = rows?.[0]?.status != null ? String(rows[0].status) : null;
  if (status != null) statusCache.set(id, { status, at: now });
  return status;
}

/**
 * Revoke all login sessions and clear status cache (call when banning / rejecting a user).
 * Optionally emit socket force_logout when `io` is provided.
 */
export async function kickUserSessions(userId, { io = null, reason = 'ACCOUNT_BLOCKED' } = {}) {
  const id = Number(userId);
  if (!Number.isFinite(id)) return;
  invalidateUserAuthCache(id);
  await revokeAllUserSessions(id);
  const message =
    reason === 'ADMIN_FORCE_LOGOUT'
      ? 'An admin ended your session. Please log in again.'
      : reason === 'SESSION_REVOKED'
        ? 'Logged out because this account signed in on another device'
        : 'Your account has been blocked. Please contact support.';
  try {
    io?.to?.(`presence:user:${id}`)?.emit?.('force_logout', {
      code: reason,
      message,
    });
  } catch {
    /* ignore */
  }
}

/** @returns {number} 0 = unlimited */
export async function getEffectiveMaxConcurrentSessions(userId) {
  if (!(await ensureSessionsTable())) return await getDefaultMaxConcurrentSessions();

  const rows = await query(
    'SELECT max_concurrent_sessions FROM users WHERE id = ? LIMIT 1',
    [userId]
  ).catch(() => []);
  const userVal = rows?.[0]?.max_concurrent_sessions;
  if (userVal != null && userVal !== '') {
    const n = Math.floor(Number(userVal));
    return Number.isFinite(n) && n >= 0 ? n : await getDefaultMaxConcurrentSessions();
  }
  return getDefaultMaxConcurrentSessions();
}

function clientMeta(req) {
  const ip = getClientIp(req);
  const userAgent = String(req?.headers?.['user-agent'] || '').slice(0, 512) || null;
  return { ip, userAgent };
}

async function countActiveSessions(userId) {
  if (!(await ensureSessionsTable())) return 0;
  const rows = await query(
    `SELECT COUNT(*) AS cnt FROM user_auth_sessions WHERE user_id = ? AND revoked_at IS NULL`,
    [userId]
  );
  return Number(rows?.[0]?.cnt) || 0;
}

async function revokeOldestSession(userId) {
  if (!(await ensureSessionsTable())) return;
  const rows = await query(
    `SELECT jti FROM user_auth_sessions
     WHERE user_id = ? AND revoked_at IS NULL
     ORDER BY created_at ASC, id ASC
     LIMIT 1`,
    [userId]
  );
  const jti = rows?.[0]?.jti;
  if (!jti) return;
  await query(
    `UPDATE user_auth_sessions SET revoked_at = CURRENT_TIMESTAMP WHERE jti = ? AND user_id = ?`,
    [jti, userId]
  );
}

export async function registerLoginSession(userId, req) {
  if (!(await ensureSessionsTable())) {
    return crypto.randomUUID();
  }

  const limit = await getEffectiveMaxConcurrentSessions(userId);
  if (limit > 0) {
    while ((await countActiveSessions(userId)) >= limit) {
      await revokeOldestSession(userId);
    }
  }

  const jti = crypto.randomUUID();
  const { ip, userAgent } = clientMeta(req);
  await query(
    `INSERT INTO user_auth_sessions (user_id, jti, ip, user_agent) VALUES (?, ?, ?, ?)`,
    [userId, jti, ip, userAgent]
  );
  return jti;
}

export async function isSessionActive(jti, userId) {
  if (!jti || !(await ensureSessionsTable())) return true;
  const rows = await query(
    `SELECT id FROM user_auth_sessions WHERE jti = ? AND user_id = ? AND revoked_at IS NULL LIMIT 1`,
    [jti, userId]
  );
  return rows.length > 0;
}

export async function touchSession(jti) {
  if (!jti || !(await ensureSessionsTable())) return;
  await query(
    `UPDATE user_auth_sessions SET last_seen_at = CURRENT_TIMESTAMP WHERE jti = ? AND revoked_at IS NULL`,
    [jti]
  ).catch(() => {});
}

export async function revokeSession(jti, userId) {
  if (!jti || !(await ensureSessionsTable())) return;
  await query(
    `UPDATE user_auth_sessions SET revoked_at = CURRENT_TIMESTAMP WHERE jti = ? AND user_id = ? AND revoked_at IS NULL`,
    [jti, userId]
  );
}

export async function revokeAllUserSessions(userId, exceptJti = null) {
  if (!(await ensureSessionsTable())) return;
  invalidateUserAuthCache(userId);
  if (exceptJti) {
    await query(
      `UPDATE user_auth_sessions SET revoked_at = CURRENT_TIMESTAMP
       WHERE user_id = ? AND revoked_at IS NULL AND jti <> ?`,
      [userId, exceptJti]
    );
    return;
  }
  await query(
    `UPDATE user_auth_sessions SET revoked_at = CURRENT_TIMESTAMP
     WHERE user_id = ? AND revoked_at IS NULL`,
    [userId]
  );
}

export async function verifyAuthToken(token) {
  const payload = jwt.verify(token, JWT_SECRET);
  // Admin "login as user" may inspect blocked accounts — skip session/status gates.
  if (payload?.impersonation) return payload;

  const userId = Number(payload.userId ?? payload.id);
  if (!Number.isFinite(userId)) {
    const err = new Error('Invalid token');
    err.code = 'INVALID_TOKEN';
    throw err;
  }

  const status = await getUserAccountStatus(userId);
  if (status && status !== 'approved') {
    const err = new Error('Your account has been blocked. Please contact support.');
    err.code = 'ACCOUNT_BLOCKED';
    err.status = status;
    throw err;
  }

  if (payload?.jti) {
    const active = await isSessionActive(payload.jti, userId);
    if (!active) {
      const err = new Error('Session logged out on another device');
      err.code = 'SESSION_REVOKED';
      throw err;
    }
    touchSession(payload.jti).catch(() => {});
  }
  return payload;
}

export async function signLoginToken(basePayload, req, { expiresIn = JWT_EXPIRY, skipSession = false } = {}) {
  const payload = { ...basePayload };
  if (!skipSession && !payload.impersonation) {
    payload.jti = await registerLoginSession(payload.userId, req);
  }
  const token = jwt.sign(payload, JWT_SECRET, { expiresIn });
  return { token, jti: payload.jti || null };
}

export { JWT_SECRET, JWT_EXPIRY };

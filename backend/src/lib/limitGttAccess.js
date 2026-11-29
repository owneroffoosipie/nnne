import { query } from '../db/index.js';

export function limitGttDisabledError() {
  return Object.assign(
    new Error('Limit, GTT and SL/TP orders are disabled for your account'),
    { status: 403, code: 'LIMIT_GTT_DISABLED' }
  );
}

export async function assertLimitGttEnabled(userId, conn = null, { lock = false } = {}) {
  const sql = `SELECT enable_limit_gtt AS enabled
               FROM users WHERE id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`;
  const rows = conn
    ? (await conn.execute(sql, [userId]))[0]
    : await query(sql, [userId]);
  if (!rows?.[0]) {
    throw Object.assign(new Error('User not found'), { status: 404 });
  }
  if (Number(rows[0].enabled) !== 1) throw limitGttDisabledError();
  return true;
}

export async function requireLimitGttEnabled(req, res, next) {
  try {
    await assertLimitGttEnabled(req.userId);
    next();
  } catch (err) {
    res.status(err.status || 500).json({
      error: err.message || 'Unable to verify limit-order access',
      code: err.code,
    });
  }
}

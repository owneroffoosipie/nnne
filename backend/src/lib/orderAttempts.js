/**
 * Log trade attempts that were rejected before execution (for admin reports).
 */
import { query } from '../db/index.js';

export async function logOrderAttempt(userId, {
  segment = 'unknown',
  action = 'buy',
  reasonCode = 'rejected',
  reasonMessage = null,
  instrumentName = null,
  requestedQty = null,
  requestedPrice = null,
} = {}) {
  const uid = Number(userId);
  if (!uid) return null;
  try {
    await query(
      `INSERT INTO order_attempts
        (user_id, segment, action, status, reason_code, reason_message, instrument_name, requested_qty, requested_price)
       VALUES (?, ?, ?, 'rejected', ?, ?, ?, ?, ?)`,
      [
        uid,
        String(segment).slice(0, 32),
        String(action).slice(0, 16),
        String(reasonCode).slice(0, 64),
        reasonMessage ? String(reasonMessage).slice(0, 255) : null,
        instrumentName ? String(instrumentName).slice(0, 255) : null,
        requestedQty != null ? Number(requestedQty) : null,
        requestedPrice != null ? Number(requestedPrice) : null,
      ]
    );
    return true;
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') return null;
    console.error('[orderAttempts] log failed:', err?.message || err);
    return null;
  }
}

/** Fire-and-forget helper for route handlers */
export function scheduleOrderAttemptLog(userId, payload) {
  if (!userId) return;
  setImmediate(() => {
    logOrderAttempt(userId, payload).catch(() => {});
  });
}

export function rejectWithLog(res, userId, status, payload, body) {
  scheduleOrderAttemptLog(userId, payload);
  return res.status(status).json(body);
}

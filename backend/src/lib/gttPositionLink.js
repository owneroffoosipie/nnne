/**
 * Keep pending GTT orders in sync with open positions.
 * Exit/cover GTTs must be cancelled when the linked position is closed manually.
 */

export function optionGttRequiresOpenPosition(gtt) {
  if (!gtt) return false;
  if (gtt.position_id != null && gtt.position_id !== '') return true;
  const posSide = String(gtt.position_side || '').toUpperCase();
  const side = String(gtt.side || '').toUpperCase();
  if (side === 'BUY' && posSide === 'SELL') return true;
  if (side === 'SELL' && posSide === 'BUY') return true;
  return false;
}

export async function findOpenOptionPositionForGtt(conn, gtt) {
  const userId = gtt.user_id;
  const token = String(gtt.instrument_token || '').trim();
  const posSide = String(gtt.position_side || '').toUpperCase();
  const side = String(gtt.side || '').toUpperCase();
  const isShortCover = side === 'BUY' && posSide === 'SELL';
  const isExitLong = side === 'SELL' && (posSide === 'BUY' || gtt.position_id);

  if (isShortCover) {
    const sql = gtt.position_id
      ? `SELECT id, lots FROM option_positions
         WHERE id = ? AND user_id = ? AND status = 'open' AND side = 'SELL' LIMIT 1`
      : `SELECT id, lots FROM option_positions
         WHERE user_id = ? AND instrument_token = ? AND status = 'open' AND side = 'SELL' LIMIT 1`;
    const params = gtt.position_id ? [gtt.position_id, userId] : [userId, token];
    const [rows] = await conn.execute(sql, params);
    return rows?.[0] || null;
  }

  if (isExitLong) {
    const sql = gtt.position_id
      ? `SELECT id, lots FROM option_positions
         WHERE id = ? AND user_id = ? AND status = 'open' AND side = 'BUY' LIMIT 1`
      : `SELECT id, lots FROM option_positions
         WHERE user_id = ? AND instrument_token = ? AND status = 'open' AND side = 'BUY' LIMIT 1`;
    const params = gtt.position_id ? [gtt.position_id, userId] : [userId, token];
    const [rows] = await conn.execute(sql, params);
    return rows?.[0] || null;
  }

  return null;
}

/** Cancel pending option GTT orders tied to a closed (or closing) position. */
export async function cancelPendingOptionGttsForPosition(conn, {
  userId,
  positionId,
  instrumentToken,
  positionSide,
  fullyClosed = true,
}) {
  if (!fullyClosed) return 0;
  let total = 0;

  if (positionId) {
    const [byId] = await conn.execute(
      `UPDATE option_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
       WHERE position_id = ? AND status = 'pending'`,
      [positionId]
    );
    total += byId.affectedRows || 0;
  }

  const side = String(positionSide || 'BUY').toUpperCase();
  const gttOrderSide = side === 'BUY' ? 'SELL' : 'BUY';
  const token = String(instrumentToken || '').trim();
  if (token && userId) {
    const [byToken] = await conn.execute(
      `UPDATE option_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
       WHERE user_id = ? AND instrument_token = ? AND status = 'pending'
         AND position_id IS NULL AND UPPER(COALESCE(position_side, '')) = ? AND side = ?`,
      [userId, token, side, gttOrderSide]
    );
    total += byToken.affectedRows || 0;
  }

  return total;
}

/** Cancel pending market GTT orders linked by position_id. */
export async function cancelPendingMarketGttsForPosition(conn, {
  positionId,
  fullyClosed = true,
}) {
  if (!fullyClosed || !positionId) return 0;
  const [r] = await conn.execute(
    `UPDATE market_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
     WHERE position_id = ? AND status = 'pending'`,
    [positionId]
  );
  return r.affectedRows || 0;
}

export function isStaleGttPositionError(message) {
  return /No open .* position found for GTT|position not found for GTT|Position has no lots/i.test(String(message || ''));
}

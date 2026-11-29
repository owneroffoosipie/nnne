/**
 * Cancel pending exit GTT orders (SL/TP) when a position is fully closed.
 */

export async function cancelPendingGttsForPosition(conn, userId, positionId) {
  const pid = Number(positionId);
  const uid = Number(userId);
  if (!Number.isFinite(pid) || pid <= 0 || !Number.isFinite(uid)) {
    return { optionCancelled: 0, marketCancelled: 0, optionIds: [], marketIds: [] };
  }

  const [optIdRows] = await conn.execute(
    `SELECT id FROM option_gtt_orders
     WHERE user_id = ? AND position_id = ? AND status = 'pending'`,
    [uid, pid]
  );
  let mktIdRows = [];
  try {
    [mktIdRows] = await conn.execute(
      `SELECT id FROM market_gtt_orders
       WHERE user_id = ? AND position_id = ? AND status = 'pending'`,
      [uid, pid]
    );
  } catch (_) {
    mktIdRows = [];
  }

  const optionIds = (optIdRows || []).map((r) => Number(r.id)).filter(Boolean);
  const marketIds = (mktIdRows || []).map((r) => Number(r.id)).filter(Boolean);
  if (optionIds.length === 0 && marketIds.length === 0) {
    return { optionCancelled: 0, marketCancelled: 0, optionIds: [], marketIds: [] };
  }

  if (optionIds.length > 0) {
    await conn.execute(
      `UPDATE option_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
       WHERE user_id = ? AND position_id = ? AND status = 'pending'`,
      [uid, pid]
    );
  }
  if (marketIds.length > 0) {
    await conn.execute(
      `UPDATE market_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
       WHERE user_id = ? AND position_id = ? AND status = 'pending'`,
      [uid, pid]
    );
  }

  return {
    optionCancelled: optionIds.length,
    marketCancelled: marketIds.length,
    optionIds,
    marketIds,
  };
}

export async function evictCancelledGttsFromRuntimeCache({ optionIds = [], marketIds = [] } = {}) {
  if (!optionIds?.length && !marketIds?.length) return;
  try {
    const { evictPendingGttFromCache } = await import('../gttService.js');
    for (const id of optionIds || []) evictPendingGttFromCache(id);
  } catch (_) { /* gtt service may not be loaded */ }
  try {
    const { evictMarketGttFromCache } = await import('./marketGtt.js');
    for (const id of marketIds || []) evictMarketGttFromCache(id);
  } catch (_) { /* ignore */ }
}

/** Cancel + evict pending exit GTTs when a position is fully closed. */
export async function cleanupGttsOnFullPositionClose(conn, userId, positionId) {
  const result = await cancelPendingGttsForPosition(conn, userId, positionId);
  await evictCancelledGttsFromRuntimeCache(result);
  return result;
}

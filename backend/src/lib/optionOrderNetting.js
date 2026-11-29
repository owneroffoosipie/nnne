/** Split order lots into exit (opposite position) vs new open lots. */
export function splitNettingLots(orderLots, oppositeLots) {
  const order = Math.max(0, Number(orderLots) || 0);
  const opposite = Math.max(0, Number(oppositeLots) || 0);
  const closeLots = Math.min(order, opposite);
  return { closeLots, openLots: order - closeLots };
}

/** Find open position on the opposite side for the same instrument token. */
export async function findOppositeOptionPosition(conn, userId, instrumentToken, orderSide) {
  const oppositeSide = orderSide === 'BUY' ? 'SELL' : 'BUY';
  const [rows] = await conn.execute(
    `SELECT id, lots, avg_price AS avgPrice, brokerage, side, margin_used AS marginUsed
     FROM option_positions
     WHERE user_id = ? AND instrument_token = ? AND status = 'open' AND side = ?
     FOR UPDATE`,
    [userId, String(instrumentToken).trim(), oppositeSide]
  );
  return rows[0] || null;
}

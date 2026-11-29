import { computeMarginLevel } from "@/lib/marginLevel";

/** Sum live PnL per user from open position rows. */
export function sumPnlByUser(positions) {
  const map = new Map();
  for (const pos of positions || []) {
    const id = Number(pos.userId);
    const pnl = Number(pos.pnl);
    if (!Number.isFinite(id) || !Number.isFinite(pnl)) continue;
    map.set(id, (map.get(id) || 0) + pnl);
  }
  return map;
}

/**
 * Recompute margin level from API snapshot + live PnL delta.
 * equity_live = equity_snapshot + (livePnl - snapshotPnl)
 */
export function applyLiveUserMargins(users, livePnlByUser, snapshotPnlByUser) {
  if (!snapshotPnlByUser || !users?.length) return users || [];

  return users.map((u) => {
    const userId = Number(u.userId);
    const equity = Number(u.equity);
    const marginUsed = Number(u.marginUsed);
    const mainWallet = Number(u.mainWalletBalance);
    const livePnl = livePnlByUser.get(userId);
    const snapPnl = snapshotPnlByUser.get(userId);

    if (!Number.isFinite(equity) || livePnl == null || snapPnl == null) return u;

    const liveEquity = equity + (livePnl - snapPnl);
    const marginLevel = computeMarginLevel(liveEquity, marginUsed);
    const marginCallLevel = Number(u.marginCallLevel) || 120;
    const inMarginCall =
      marginLevel != null && marginCallLevel > 0 && marginLevel <= marginCallLevel;

    let balanceLossPct = u.balanceLossPct;
    if (Number.isFinite(mainWallet) && mainWallet > 0) {
      balanceLossPct = (Math.max(0, -livePnl) / mainWallet) * 100;
    }

    let atLiquidationRisk = !!u.atLiquidationRisk;
    const threshold = Number(u.lossLimitPercent);
    if (threshold > 0 && Number.isFinite(balanceLossPct)) {
      atLiquidationRisk = balanceLossPct >= threshold;
    }

    return {
      ...u,
      marginLevel,
      balanceLossPct,
      inMarginCall,
      atLiquidationRisk,
    };
  });
}

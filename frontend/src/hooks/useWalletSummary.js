"use client";

import { useState, useEffect, useCallback } from "react";
import { safeJson } from "@/lib/safeJson";
import { getClientApiBase } from "@/lib/apiBase";
import { checkSessionRevokedResponse, handleSessionRevoked } from "@/lib/panelSession";
import { computeMarginLevel } from "@/lib/marginLevel";

function parseUser(u) {
  if (!u) return null;
  const marginUsed = Number(u.margin_used ?? u.used_margin) || 0;
  const gttMarginReserved = Number(u.gtt_margin_reserved) || 0;
  const positionMarginUsed = Math.max(0, marginUsed - gttMarginReserved);
  const unrealizedPnl = Number(u.unrealized_pnl) || 0;
  const equity =
    u.equity != null ? Number(u.equity) : Number(u.main_wallet_balance) + unrealizedPnl;
  const freeMargin =
    u.free_margin != null
      ? Number(u.free_margin)
      : u.margin_available != null
        ? Number(u.margin_available)
        : Math.max(0, equity - marginUsed);
  return {
    mainWalletBalance: Number(u.main_wallet_balance) || 0,
    marginUsed,
    positionMarginUsed,
    gttMarginReserved,
    unrealizedPnl,
    equity,
    freeMargin,
    marginLevel: computeMarginLevel(equity, marginUsed, u.margin_level),
    holdingMargin: Number(u.holding_margin) || 0,
    intradayMarginUsed: Number(u.intraday_margin_used) || 0,
    inMarginCall: Boolean(u.in_margin_call),
    atLiquidationRisk: Boolean(u.at_liquidation_risk),
    marginCallLevel: Number(u.margin_call_level) || 120,
    liquidationLevel:
      Number(u.liquidation_margin_level ?? u.effective_loss_limit_percent) || 0,
    canCarryForward: u.can_carry_forward,
    paperMode: Boolean(u.paper_mode),
    bonusWalletBalance: Math.max(0, Number(u.bonus_wallet_balance) || 0),
    bonusUsagePercent: Math.max(0, Number(u.bonus_usage_percent) || 0),
  };
}

/** Live wallet + margin summary from /api/user/me */
export function useWalletSummary(token, { pollMs = 30000 } = {}) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(!!token);

  const refresh = useCallback(() => {
    if (!token) {
      setSummary(null);
      setLoading(false);
      return Promise.resolve();
    }
    return fetch(`${getClientApiBase()}/api/user/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        if (await checkSessionRevokedResponse(r)) {
          handleSessionRevoked("/login");
          return null;
        }
        return safeJson(r, {});
      })
      .then((d) => {
        if (d?.user) setSummary(parseUser(d.user));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => {
    if (!token) {
      setSummary(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    refresh();
    const onRefresh = () => refresh();
    window.addEventListener("wallet:refresh", onRefresh);
    if (!pollMs) {
      return () => window.removeEventListener("wallet:refresh", onRefresh);
    }
    const id = setInterval(refresh, pollMs);
    return () => {
      clearInterval(id);
      window.removeEventListener("wallet:refresh", onRefresh);
    };
  }, [token, pollMs, refresh]);

  return { summary, loading, refresh };
}

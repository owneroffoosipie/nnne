export function formatPolicyWait(seconds) {
  const s = Math.max(0, Math.ceil(Number(seconds) || 0));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  if (m > 0) return `${m}:${String(sec).padStart(2, "0")}`;
  return `${sec}s`;
}

export function parseOpenedAtMs(openedAt) {
  if (openedAt == null || openedAt === "") return NaN;
  if (openedAt instanceof Date) return openedAt.getTime();
  const s = String(openedAt).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) {
    return new Date(`${s.replace(" ", "T")}Z`).getTime();
  }
  return new Date(s).getTime();
}

export function getStoredUserPolicy() {
  if (typeof window === "undefined") return null;
  try {
    const user = JSON.parse(localStorage.getItem("user") || "null");
    if (!user) return null;
    const exit = Number(user.policy_profit_exit_hold_minutes);
    const slTp = Number(user.policy_profit_sl_tp_hold_minutes);
    return {
      exitHoldMinutes: Number.isFinite(exit) ? Math.max(0, exit) : null,
      slTpHoldMinutes: Number.isFinite(slTp) ? Math.max(0, slTp) : null,
    };
  } catch {
    return null;
  }
}

/** Effective hold minutes: position policy → logged-in user (/me) → global app settings */
export function resolveHoldMinutes(position, kind, appSettings) {
  const policy = position?.policy;
  const policyKey = kind === "slTp" ? "profitSlTpHoldMinutes" : "profitExitHoldMinutes";
  if (policy && policy[policyKey] != null && policy[policyKey] !== "") {
    return Math.max(0, Number(policy[policyKey]) || 0);
  }

  const stored = getStoredUserPolicy();
  if (stored) {
    const fromUser = kind === "slTp" ? stored.slTpHoldMinutes : stored.exitHoldMinutes;
    if (fromUser != null) return fromUser;
  }

  const settingsKey = kind === "slTp" ? "policy_profit_sl_tp_hold_minutes" : "policy_profit_exit_hold_minutes";
  return Math.max(0, Number(appSettings?.[settingsKey]) || 0);
}

/**
 * When in profit, block until holdMinutes elapsed since openedAt.
 * Loss or breakeven (pnl <= 0) is always allowed.
 */
export function evaluateProfitHoldPolicy({ openedAt, holdMinutes, unrealizedPnl, now = Date.now() }) {
  const hold = Math.max(0, Number(holdMinutes) || 0);
  const pnl = Number(unrealizedPnl);
  const inProfit = Number.isFinite(pnl) && pnl > 0;

  if (hold <= 0 || !inProfit) {
    return { allowed: true, inProfit, waitSecondsRemaining: 0 };
  }

  const openedMs = parseOpenedAtMs(openedAt);
  if (Number.isNaN(openedMs)) {
    return { allowed: true, inProfit, waitSecondsRemaining: 0 };
  }

  const requiredMs = hold * 60 * 1000;
  const elapsedMs = now - openedMs;
  if (elapsedMs >= requiredMs) {
    return { allowed: true, inProfit, waitSecondsRemaining: 0 };
  }

  const waitSecondsRemaining = Math.ceil((requiredMs - elapsedMs) / 1000);
  return { allowed: false, inProfit, waitSecondsRemaining };
}

export function getExitPolicyState({ openedAt, holdMinutes, unrealizedPnl, now }) {
  const result = evaluateProfitHoldPolicy({ openedAt, holdMinutes, unrealizedPnl, now });
  return {
    ...result,
    waitLabel: result.waitSecondsRemaining > 0 ? formatPolicyWait(result.waitSecondsRemaining) : "",
  };
}

export function getSlTpPolicyState({ openedAt, holdMinutes, unrealizedPnl, now }) {
  return getExitPolicyState({ openedAt, holdMinutes, unrealizedPnl, now });
}

/** Prefer server-computed wait from positions API; tick down from anchor time. */
export function getSyncedPolicyState({
  serverPolicy,
  waitKey,
  canKey,
  openedAt,
  holdMinutes,
  unrealizedPnl,
  anchorAt,
  now = Date.now(),
}) {
  const client = getExitPolicyState({ openedAt, holdMinutes, unrealizedPnl, now });

  if (!serverPolicy) return client;

  const serverCan = serverPolicy[canKey];
  const serverWait = Number(serverPolicy[waitKey]) || 0;
  const hasLivePnl = Number.isFinite(Number(unrealizedPnl));

  // Live mark PnL is authoritative. Positions API often attaches canExit:true when
  // LTP was missing at fetch; that must not hide the timer once the trade is live in profit.
  if (hasLivePnl && !client.allowed) {
    if (serverCan === false && serverWait > 0 && anchorAt) {
      const elapsed = Math.floor((now - anchorAt) / 1000);
      const waitSecondsRemaining = Math.max(0, serverWait - elapsed);
      return {
        allowed: waitSecondsRemaining <= 0,
        inProfit: true,
        waitSecondsRemaining,
        waitLabel: waitSecondsRemaining > 0 ? formatPolicyWait(waitSecondsRemaining) : "",
      };
    }
    return client;
  }

  if (hasLivePnl) return client;

  const inProfit = serverPolicy.inProfit ?? client.inProfit;
  if (serverCan === true) {
    return { allowed: true, inProfit, waitSecondsRemaining: 0, waitLabel: "" };
  }

  if (serverCan === false && inProfit && serverWait > 0 && anchorAt) {
    const elapsed = Math.floor((now - anchorAt) / 1000);
    const waitSecondsRemaining = Math.max(0, serverWait - elapsed);
    return {
      allowed: waitSecondsRemaining <= 0,
      inProfit: true,
      waitSecondsRemaining,
      waitLabel: waitSecondsRemaining > 0 ? formatPolicyWait(waitSecondsRemaining) : "",
    };
  }

  return client;
}

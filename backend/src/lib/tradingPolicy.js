import { query } from '../db/index.js';

const POLICY_KEYS = ['policy_profit_exit_hold_minutes', 'policy_profit_sl_tp_hold_minutes'];

let globalCache = null;
let globalCacheAt = 0;
const CACHE_MS = 15000;

export function invalidateTradingPolicyCache() {
  globalCache = null;
  globalCacheAt = 0;
}

function parseHoldMinutes(value) {
  return Math.max(0, Math.floor(Number(value) || 0));
}

export async function getGlobalTradingPolicySettings() {
  if (globalCache && Date.now() - globalCacheAt < CACHE_MS) return globalCache;
  const rows = await query(
    `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN (${POLICY_KEYS.map(() => '?').join(',')})`,
    POLICY_KEYS
  );
  const map = {};
  for (const { key, value } of rows || []) {
    map[key] = value;
  }
  globalCache = {
    profitExitHoldMinutes: parseHoldMinutes(map.policy_profit_exit_hold_minutes),
    profitSlTpHoldMinutes: parseHoldMinutes(map.policy_profit_sl_tp_hold_minutes),
  };
  globalCacheAt = Date.now();
  return globalCache;
}

/**
 * Effective policy for a user: per-user override when set, else global default.
 */
export async function getTradingPolicySettings(userId = null) {
  const global = await getGlobalTradingPolicySettings();
  if (userId == null || userId === '') {
    return {
      ...global,
      exitHoldSource: 'global',
      slTpHoldSource: 'global',
    };
  }

  const rows = await query(
    `SELECT policy_profit_exit_hold_minutes AS exitHold,
            policy_profit_sl_tp_hold_minutes AS slTpHold
     FROM users WHERE id = ? LIMIT 1`,
    [userId]
  );
  const row = rows?.[0];
  if (!row) {
    return {
      ...global,
      exitHoldSource: 'global',
      slTpHoldSource: 'global',
    };
  }

  const exitOverride = row.exitHold;
  const slTpOverride = row.slTpHold;

  return {
    profitExitHoldMinutes: exitOverride != null
      ? parseHoldMinutes(exitOverride)
      : global.profitExitHoldMinutes,
    profitSlTpHoldMinutes: slTpOverride != null
      ? parseHoldMinutes(slTpOverride)
      : global.profitSlTpHoldMinutes,
    exitHoldSource: exitOverride != null ? 'user' : 'global',
    slTpHoldSource: slTpOverride != null ? 'user' : 'global',
    userExitHoldOverride: exitOverride != null ? parseHoldMinutes(exitOverride) : null,
    userSlTpHoldOverride: slTpOverride != null ? parseHoldMinutes(slTpOverride) : null,
    globalProfitExitHoldMinutes: global.profitExitHoldMinutes,
    globalProfitSlTpHoldMinutes: global.profitSlTpHoldMinutes,
  };
}

export function formatPolicyWait(seconds) {
  const s = Math.max(0, Math.ceil(Number(seconds) || 0));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  if (m > 0) return `${m}m ${String(sec).padStart(2, '0')}s`;
  return `${sec}s`;
}

/** Timestamp for profit hold: last quantity add, else original open time. */
export function policyHoldOpenedAt(row) {
  if (!row) return null;
  const last = row.lastAddedAt ?? row.last_added_at;
  const created = row.createdAt ?? row.created_at;
  if (last != null && String(last).trim() !== '') return last;
  return created ?? null;
}

export function parseOpenedAtMs(openedAt) {
  if (openedAt == null || openedAt === '') return NaN;
  if (openedAt instanceof Date) return openedAt.getTime();
  const s = String(openedAt).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) {
    return new Date(`${s.replace(' ', 'T')}Z`).getTime();
  }
  return new Date(s).getTime();
}

/**
 * When in profit, block until holdMinutes elapsed since openedAt.
 * Loss or breakeven (pnl <= 0) is always allowed.
 */
export function evaluateProfitHoldPolicy({ openedAt, holdMinutes, unrealizedPnl }) {
  const hold = Math.max(0, Number(holdMinutes) || 0);
  const pnl = Number(unrealizedPnl);
  const inProfit = Number.isFinite(pnl) && pnl > 0;

  if (hold <= 0 || !inProfit) {
    return { allowed: true, inProfit, waitSecondsRemaining: 0 };
  }

  const openedMs = openedAt ? parseOpenedAtMs(openedAt) : NaN;
  if (Number.isNaN(openedMs)) {
    return { allowed: true, inProfit, waitSecondsRemaining: 0 };
  }

  const requiredMs = hold * 60 * 1000;
  const elapsedMs = Date.now() - openedMs;
  if (elapsedMs >= requiredMs) {
    return { allowed: true, inProfit, waitSecondsRemaining: 0 };
  }

  const waitSecondsRemaining = Math.ceil((requiredMs - elapsedMs) / 1000);
  return {
    allowed: false,
    inProfit,
    waitSecondsRemaining,
    reason: `Available in ${formatPolicyWait(waitSecondsRemaining)} (profit exit hold policy)`,
  };
}

function policyError(result, action) {
  const label = action === 'sl_tp' ? 'SL/TP' : 'Exit';
  const msg = result.reason || `Available in ${formatPolicyWait(result.waitSecondsRemaining)} (${label} hold policy)`;
  return Object.assign(new Error(msg), {
    status: 400,
    code: 'POLICY_HOLD',
    waitSecondsRemaining: result.waitSecondsRemaining,
    inProfit: result.inProfit,
  });
}

export async function assertPolicyExitAllowed({ userId, openedAt, unrealizedPnl, skipPolicyCheck = false }) {
  if (skipPolicyCheck) return;
  const settings = await getTradingPolicySettings(userId);
  const result = evaluateProfitHoldPolicy({
    openedAt,
    holdMinutes: settings.profitExitHoldMinutes,
    unrealizedPnl,
  });
  if (!result.allowed) throw policyError(result, 'exit');
}

export async function assertPolicySlTpAllowed({ userId, openedAt, unrealizedPnl, skipPolicyCheck = false }) {
  if (skipPolicyCheck) return;
  const settings = await getTradingPolicySettings(userId);
  const result = evaluateProfitHoldPolicy({
    openedAt,
    holdMinutes: settings.profitSlTpHoldMinutes,
    unrealizedPnl,
  });
  if (!result.allowed) throw policyError(result, 'sl_tp');
}

/** Apply exit or SL/TP profit hold policy on position close. */
export async function assertPolicyCloseAllowed({
  userId,
  openedAt,
  unrealizedPnl,
  policyMode = 'exit',
  skipPolicyCheck = false,
}) {
  if (skipPolicyCheck) return;
  if (policyMode === 'sl_tp') {
    await assertPolicySlTpAllowed({ userId, openedAt, unrealizedPnl });
    return;
  }
  await assertPolicyExitAllowed({ userId, openedAt, unrealizedPnl });
}

export function attachPolicyFields(item, settings, { pnl, openedAt } = {}) {
  const holdSince = openedAt ?? policyHoldOpenedAt(item);
  const exitPolicy = evaluateProfitHoldPolicy({
    openedAt: holdSince,
    holdMinutes: settings.profitExitHoldMinutes,
    unrealizedPnl: pnl,
  });
  const slTpPolicy = evaluateProfitHoldPolicy({
    openedAt: holdSince,
    holdMinutes: settings.profitSlTpHoldMinutes,
    unrealizedPnl: pnl,
  });
  return {
    ...item,
    lastAddedAt: item.lastAddedAt ?? item.last_added_at ?? holdSince,
    policy: {
      profitExitHoldMinutes: settings.profitExitHoldMinutes,
      profitSlTpHoldMinutes: settings.profitSlTpHoldMinutes,
      exitHoldSource: settings.exitHoldSource || 'global',
      slTpHoldSource: settings.slTpHoldSource || 'global',
      canExit: exitPolicy.allowed,
      canSetSlTp: slTpPolicy.allowed,
      exitWaitSeconds: exitPolicy.waitSecondsRemaining,
      slTpWaitSeconds: slTpPolicy.waitSecondsRemaining,
      inProfit: exitPolicy.inProfit,
      holdSince,
      createdAt: holdSince,
    },
  };
}

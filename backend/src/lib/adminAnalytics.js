import { query } from '../db/index.js';

const IST_DAY_EXPR = (alias) => `DATE(CONVERT_TZ(${alias}.created_at, '+00:00', '+05:30'))`;

const EXIT_PNL_TYPES = [
  'option_close',
  'stock_sell',
  'option_gtt_exec',
  'portfolio_square_off',
  'crypto_close',
  'intl_close',
  'intraday_square_off',
];

const TRADE_ENTRY_TYPES = [
  'option_buy',
  'option_sell',
  'stock_buy',
  'stock_sell',
  'option_gtt_exec',
  'crypto_buy',
  'crypto_sell',
  'intl_buy',
  'intl_sell',
];

/** Real (non-demo) users only — demo accounts are excluded from dashboard P&L. */
const REAL_USER_JOIN = 'JOIN users u ON u.id = t.user_id AND COALESCE(u.is_demo, 0) = 0';

const TOP_PNL_LIMIT = 5;

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function periodFilter(alias = 't', period = 'today', date = null) {
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
    return `${IST_DAY_EXPR(alias)} = '${date}'`;
  }
  if (period === '7d') {
    return `${alias}.created_at >= (UTC_TIMESTAMP() - INTERVAL 7 DAY)`;
  }
  if (period === '30d') {
    return `${alias}.created_at >= (UTC_TIMESTAMP() - INTERVAL 30 DAY)`;
  }
  return `${IST_DAY_EXPR(alias)} = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))`;
}

export function getKiteCallbackUrl() {
  const base =
    process.env.KITE_CALLBACK_BASE_URL
    || process.env.NEXT_PUBLIC_API_URL
    || process.env.FRONTEND_URL?.replace(':3000', ':4000')
    || `http://localhost:${process.env.PORT || 4000}`;
  return `${String(base).replace(/\/$/, '')}/api/kite/callback`;
}

export async function fetchFinancialAnalytics(period = 'today', { date = null } = {}) {
  const pf = periodFilter('t', period, date);
  const dePf = periodFilter('de', period, date);
  const dayPf = date && /^\d{4}-\d{2}-\d{2}$/.test(String(date))
    ? `'${date}'`
    : `DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))`;

  const exitTypesSql = EXIT_PNL_TYPES.map(() => '?').join(',');
  const entryTypesSql = TRADE_ENTRY_TYPES.map(() => '?').join(',');

  const [
    distRows,
    pnlRows,
    tradeRows,
    depositRows,
    withdrawRows,
    settingsRows,
    chartDist,
    chartPnl,
    topDistributors,
    recentTrades,
    topProfitUsersToday,
    topLossUsersToday,
  ] = await Promise.all([
    query(
      `SELECT
         COALESCE(SUM(de.amount), 0) AS distributorTotal,
         COALESCE(SUM(CASE WHEN de.type = 'brokerage' THEN de.amount ELSE 0 END), 0) AS distributorBrokerage,
         COALESCE(SUM(CASE WHEN de.type = 'deposit' THEN de.amount ELSE 0 END), 0) AS distributorDeposit,
         COALESCE(SUM(CASE WHEN de.type = 'brokerage' THEN COALESCE(de.base_amount, 0) - de.amount ELSE 0 END), 0) AS platformFromDistTrades,
         COALESCE(SUM(CASE WHEN de.type = 'brokerage' THEN COALESCE(de.base_amount, 0) ELSE 0 END), 0) AS grossBrokerageOnDistTrades
       FROM distributor_earnings de
       WHERE ${dePf}`
    ).catch(() => [{}]),

    query(
      `SELECT
         COALESCE(SUM(CASE WHEN t.amount > 0 THEN t.amount ELSE 0 END), 0) AS userProfit,
         COALESCE(SUM(CASE WHEN t.amount < 0 THEN t.amount ELSE 0 END), 0) AS userLoss,
         COALESCE(SUM(t.amount), 0) AS userNetPnl
       FROM transaction_log t
       ${REAL_USER_JOIN}
       WHERE t.type IN (${exitTypesSql})
         AND t.amount IS NOT NULL
         AND ${pf}`,
      EXIT_PNL_TYPES
    ).catch(() => [{ userProfit: 0, userLoss: 0, userNetPnl: 0 }]),

    query(
      `SELECT COUNT(*) AS cnt FROM transaction_log t
       WHERE t.type IN (${entryTypesSql}) AND ${pf}`,
      TRADE_ENTRY_TYPES
    ).catch(() => [{ cnt: 0 }]),

    query(
      `SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS cnt
       FROM deposit_requests dr
       WHERE dr.status = 'completed' AND ${periodFilter('dr', period)}`
    ).catch(() => [{ total: 0, cnt: 0 }]),

    query(
      `SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS cnt
       FROM withdrawal_requests wr
       WHERE wr.status = 'completed' AND ${periodFilter('wr', period)}`
    ).catch(() => [{ total: 0, cnt: 0 }]),

    query(
      `SELECT \`key\`, \`value\` FROM app_settings
       WHERE \`key\` IN ('brokerage_enabled', 'brokerage_amount')`
    ).catch(() => []),

    query(
      `SELECT DATE_FORMAT(${IST_DAY_EXPR('de')}, '%Y-%m-%d') AS day,
              COALESCE(SUM(de.amount), 0) AS distributorEarnings,
              COALESCE(SUM(CASE WHEN de.type = 'brokerage' THEN COALESCE(de.base_amount, 0) - de.amount ELSE 0 END), 0) AS platformBrokerage
       FROM distributor_earnings de
       WHERE de.created_at >= (UTC_TIMESTAMP() - INTERVAL 7 DAY)
       GROUP BY DATE_FORMAT(${IST_DAY_EXPR('de')}, '%Y-%m-%d')
       ORDER BY day ASC`
    ).catch(() => []),

    query(
      `SELECT DATE_FORMAT(${IST_DAY_EXPR('t')}, '%Y-%m-%d') AS day,
              COALESCE(SUM(CASE WHEN t.amount > 0 THEN t.amount ELSE 0 END), 0) AS userProfit,
              COALESCE(SUM(CASE WHEN t.amount < 0 THEN ABS(t.amount) ELSE 0 END), 0) AS userLoss
       FROM transaction_log t
       ${REAL_USER_JOIN}
       WHERE t.type IN (${exitTypesSql})
         AND t.amount IS NOT NULL
         AND t.created_at >= (UTC_TIMESTAMP() - INTERVAL 7 DAY)
       GROUP BY DATE_FORMAT(${IST_DAY_EXPR('t')}, '%Y-%m-%d')
       ORDER BY day ASC`,
      EXIT_PNL_TYPES
    ).catch(() => []),

    query(
      `SELECT u.id, u.name, u.own_refer_code AS code,
              COALESCE(SUM(de.amount), 0) AS earnings
       FROM distributor_earnings de
       JOIN users u ON u.id = de.distributor_id
       WHERE ${dePf}
       GROUP BY u.id, u.name, u.own_refer_code
       ORDER BY earnings DESC
       LIMIT 8`
    ).catch(() => []),

    query(
      `SELECT t.id, t.type, t.title, t.amount, t.created_at AS createdAt,
              u.name AS userName
       FROM transaction_log t
       JOIN users u ON u.id = t.user_id AND COALESCE(u.is_demo, 0) = 0
       WHERE t.type IN (${exitTypesSql})
         AND ${pf}
       ORDER BY t.created_at DESC
       LIMIT 12`,
      EXIT_PNL_TYPES
    ).catch(() => []),

    query(
      `SELECT u.id, u.name, u.email, u.phone,
              COALESCE(SUM(t.amount), 0) AS pnl
       FROM transaction_log t
       JOIN users u ON u.id = t.user_id AND COALESCE(u.is_demo, 0) = 0
       WHERE t.type IN (${exitTypesSql})
         AND t.amount IS NOT NULL
         AND ${IST_DAY_EXPR('t')} = ${dayPf}
       GROUP BY u.id, u.name, u.email, u.phone
       HAVING pnl > 0
       ORDER BY pnl DESC
       LIMIT ${TOP_PNL_LIMIT}`,
      EXIT_PNL_TYPES
    ).catch(() => []),

    query(
      `SELECT u.id, u.name, u.email, u.phone,
              COALESCE(SUM(t.amount), 0) AS pnl
       FROM transaction_log t
       JOIN users u ON u.id = t.user_id AND COALESCE(u.is_demo, 0) = 0
       WHERE t.type IN (${exitTypesSql})
         AND t.amount IS NOT NULL
         AND ${IST_DAY_EXPR('t')} = ${dayPf}
       GROUP BY u.id, u.name, u.email, u.phone
       HAVING pnl < 0
       ORDER BY pnl ASC
       LIMIT ${TOP_PNL_LIMIT}`,
      EXIT_PNL_TYPES
    ).catch(() => []),
  ]);

  const settings = {};
  (settingsRows || []).forEach(({ key, value }) => { settings[key] = value; });
  const brokerageEnabled = settings.brokerage_enabled !== '0';
  const flatBrokerage = Math.max(0, Number(settings.brokerage_amount) || 0);
  const tradeCount = Number(tradeRows?.[0]?.cnt ?? 0);
  const dist = distRows?.[0] || {};
  const platformFromDist = Number(dist.platformFromDistTrades) || 0;
  const estimatedFlatBrokerage = brokerageEnabled ? round2(tradeCount * flatBrokerage) : 0;
  const platformBrokerage = round2(Math.max(platformFromDist, estimatedFlatBrokerage - (Number(dist.distributorBrokerage) || 0)));

  const pnl = pnlRows?.[0] || {};
  const userProfit = round2(Number(pnl.userProfit) || 0);
  const userLoss = round2(Math.abs(Number(pnl.userLoss) || 0));
  const userNetPnl = round2(Number(pnl.userNetPnl) || 0);
  const platformPnlVsUsers = round2(userLoss - userProfit);

  const chartMap = new Map();
  for (const row of chartDist || []) {
    const key = String(row.day).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
    chartMap.set(key, {
      day: key,
      distributorEarnings: round2(Number(row.distributorEarnings) || 0),
      platformBrokerage: round2(Number(row.platformBrokerage) || 0),
      userProfit: 0,
      userLoss: 0,
    });
  }
  for (const row of chartPnl || []) {
    const key = String(row.day).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
    const existing = chartMap.get(key) || {
      day: key,
      distributorEarnings: 0,
      platformBrokerage: 0,
      userProfit: 0,
      userLoss: 0,
    };
    existing.userProfit = round2(Number(row.userProfit) || 0);
    existing.userLoss = round2(Number(row.userLoss) || 0);
    chartMap.set(key, existing);
  }

  // Always return last 7 IST calendar days so the graph has a full X axis
  const chart = [];
  const istTodayRows = await query(
    `SELECT DATE_FORMAT(DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30')), '%Y-%m-%d') AS today`
  ).catch(() => []);
  const todayStr = String(istTodayRows?.[0]?.today || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const todayDate = new Date(`${todayStr}T12:00:00Z`);
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(todayDate);
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    const row = chartMap.get(key);
    chart.push({
      day: key,
      distributorEarnings: round2(Number(row?.distributorEarnings) || 0),
      platformBrokerage: round2(Number(row?.platformBrokerage) || 0),
      userProfit: round2(Number(row?.userProfit) || 0),
      userLoss: round2(Number(row?.userLoss) || 0),
    });
  }

  return {
    period,
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(String(date)) ? date : null,
    brokerage: {
      enabled: brokerageEnabled,
      flatRate: flatBrokerage,
      tradeCount,
      platformBrokerage,
      estimatedGross: estimatedFlatBrokerage,
      grossOnDistTrades: round2(Number(dist.grossBrokerageOnDistTrades) || 0),
    },
    distributor: {
      total: round2(Number(dist.distributorTotal) || 0),
      brokerage: round2(Number(dist.distributorBrokerage) || 0),
      deposit: round2(Number(dist.distributorDeposit) || 0),
      top: (topDistributors || []).map((d) => ({
        id: d.id,
        name: d.name,
        code: d.code,
        earnings: round2(Number(d.earnings) || 0),
      })),
    },
    userPnl: {
      profitPaidToUsers: userProfit,
      lossCollectedFromUsers: userLoss,
      netUserPnl: userNetPnl,
      platformVsUsers: platformPnlVsUsers,
    },
    funding: {
      depositsApproved: round2(Number(depositRows?.[0]?.total) || 0),
      depositsCount: Number(depositRows?.[0]?.cnt ?? 0),
      withdrawalsApproved: round2(Number(withdrawRows?.[0]?.total) || 0),
      withdrawalsCount: Number(withdrawRows?.[0]?.cnt ?? 0),
    },
    chart,
    recentPnlTrades: (recentTrades || []).map((t) => ({
      id: t.id,
      type: t.type,
      title: t.title,
      amount: round2(Number(t.amount) || 0),
      userName: t.userName,
      createdAt: t.createdAt,
    })),
    topProfitUsersToday: (topProfitUsersToday || []).map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      pnl: round2(Number(u.pnl) || 0),
    })),
    topLossUsersToday: (topLossUsersToday || []).map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      pnl: round2(Number(u.pnl) || 0),
    })),
  };
}

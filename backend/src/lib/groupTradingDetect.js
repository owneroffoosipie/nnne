/**
 * Manual group-trading analysis (no auto-flagging).
 * Admin picks a date range (+ optional users) and gets a report of opposite
 * trades on the same script around the same time.
 */

import { query } from '../db/index.js';

const TRADE_TYPES = [
  'stock_buy', 'stock_sell',
  'option_buy', 'option_sell', 'option_gtt_exec',
  'crypto_buy', 'crypto_sell',
  'intl_buy', 'intl_sell',
  'us_stock_buy', 'us_stock_sell',
];

export const GROUP_TRADING_ANALYZE_DEFAULTS = {
  /** Opposite trades within this many seconds count as "around same time" */
  timeWindowSec: 180,
};

function pairKey(a, b) {
  const x = Number(a);
  const y = Number(b);
  return x < y ? `${x}:${y}` : `${y}:${x}`;
}

function isExitLog(row) {
  const type = row.type;
  const title = String(row.title || '').toLowerCase();
  if (type === 'option_close' || type === 'portfolio_square_off') return true;
  if (type === 'crypto_close' || type === 'intl_close') return true;
  if (type === 'us_stock_sell' && !title.includes('short')) return true;
  if (type === 'stock_sell' && !title.includes('short')) return true;
  if (type === 'stock_buy' && title.includes('cover')) return true;
  if (type === 'option_gtt_exec' && (title.includes('profit') || title.includes('loss') || title.includes('stop'))) {
    return true;
  }
  return false;
}

function isEntryLog(row) {
  if (isExitLog(row)) return false;
  const type = row.type;
  const title = String(row.title || '').toLowerCase();
  if (type === 'option_buy' || type === 'option_sell') return true;
  if (type === 'stock_buy') return true;
  if (type === 'us_stock_buy') return true;
  if (type === 'crypto_buy' || type === 'crypto_sell') return true;
  if (type === 'intl_buy' || type === 'intl_sell') return true;
  if (type === 'stock_sell' && title.includes('short')) return true;
  if (type === 'us_stock_sell' && title.includes('short')) return true;
  if (type === 'option_gtt_exec') return true;
  return false;
}

function inferSide(row) {
  const type = String(row.type || '');
  const title = String(row.title || '').toLowerCase();
  const desc = String(row.description || '').toLowerCase();
  if (title.includes('cover') || desc.includes('cover')) return 'BUY';
  if (type === 'option_sell' || type === 'crypto_sell' || type === 'intl_sell') return 'SELL';
  if (type === 'stock_sell' && title.includes('short')) return 'SELL';
  if (type === 'us_stock_sell' && title.includes('short')) return 'SELL';
  if (
    type === 'option_buy'
    || type === 'stock_buy'
    || type === 'us_stock_buy'
    || type === 'crypto_buy'
    || type === 'intl_buy'
  ) {
    return 'BUY';
  }
  if (row.positionSide === 'SELL' || row.positionSide === 'BUY') return row.positionSide;
  if (title.includes('short') || desc.includes(' short')) return 'SELL';
  return 'BUY';
}

function segmentFromRow(row) {
  if (row.refType === 'crypto_position' || String(row.type).startsWith('crypto')) return 'crypto';
  if (row.refType === 'us_stock_position' || String(row.type).startsWith('us_stock')) return 'us_stock';
  if (row.refType === 'international_position' || String(row.type).startsWith('intl')) {
    return String(row.intlMarket || 'forex').toLowerCase();
  }
  if (row.refType === 'stock_position' || String(row.type).startsWith('stock')) return 'stock';
  if (row.isMcx) return 'mcx';
  if (row.isFuture) return 'future';
  return 'option';
}

function instrumentKeyFromRow(row) {
  if (row.instrumentToken) return `${segmentFromRow(row)}:${row.instrumentToken}`;
  if (row.stockInstrumentId) return `stock:${row.stockInstrumentId}`;
  if (row.usStockInstrumentId) return `us_stock:${row.usStockInstrumentId}`;
  if (row.intlInstrumentId) return `intl:${row.market || 'x'}:${row.intlInstrumentId}`;
  if (row.cryptoInstrumentId) return `crypto:${row.cryptoInstrumentId}`;
  const name = String(row.displayName || row.description || row.title || '').slice(0, 80);
  return `${segmentFromRow(row)}:name:${name.toLowerCase()}`;
}

function toMysqlDatetime(value, endOfDay = false) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return endOfDay ? `${value.trim()} 23:59:59` : `${value.trim()} 00:00:00`;
  }
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

async function loadTradesInRange(fromSql, toSql, userIds = null) {
  const placeholders = TRADE_TYPES.map(() => '?').join(',');
  const params = [...TRADE_TYPES, fromSql, toSql];
  let userFilter = '';
  if (Array.isArray(userIds) && userIds.length > 0) {
    const ids = userIds.map((id) => Number(id)).filter((id) => id > 0);
    if (ids.length) {
      userFilter = ` AND tl.user_id IN (${ids.map(() => '?').join(',')})`;
      params.push(...ids);
    }
  }

  const rows = await query(
    `SELECT tl.id, tl.user_id AS userId, tl.type, tl.title, tl.description, tl.amount,
            tl.ref_type AS refType, tl.ref_id AS refId, tl.created_at AS createdAt,
            u.name AS userName, u.email AS userEmail, u.client_id AS clientId,
            op.instrument_token AS optionToken, op.display_name AS optionName, op.side AS optionSide,
            oi.is_mcx AS isMcx, oi.is_future AS isFuture,
            sp.instrument_id AS stockInstrumentId, sp.side AS stockSide, i.name AS stockName,
            cp.instrument_token AS cryptoToken, cp.display_name AS cryptoName, cp.side AS cryptoSide,
            cp.crypto_instrument_id AS cryptoInstrumentId,
            ip.instrument_token AS intlToken, ip.display_name AS intlName, ip.side AS intlSide,
            ip.instrument_id AS intlInstrumentId, ip.market AS intlMarket,
            usp.us_stock_instrument_id AS usStockInstrumentId, usp.side AS usStockSide,
            usi.name AS usStockName
     FROM transaction_log tl
     JOIN users u ON u.id = tl.user_id
     LEFT JOIN option_positions op ON tl.ref_type = 'option_position' AND tl.ref_id = op.id
     LEFT JOIN option_instruments oi ON op.option_instrument_id = oi.id
     LEFT JOIN stock_positions sp ON tl.ref_type = 'stock_position' AND tl.ref_id = sp.id
     LEFT JOIN instruments i ON sp.instrument_id = i.id
     LEFT JOIN crypto_positions cp ON tl.ref_type = 'crypto_position' AND tl.ref_id = cp.id
     LEFT JOIN international_positions ip ON tl.ref_type = 'international_position' AND tl.ref_id = ip.id
     LEFT JOIN us_stock_positions usp ON tl.ref_type = 'us_stock_position' AND tl.ref_id = usp.id
     LEFT JOIN us_stocks_instruments usi ON usp.us_stock_instrument_id = usi.id
     WHERE tl.type IN (${placeholders})
       AND tl.created_at >= ?
       AND tl.created_at <= ?
       ${userFilter}
     ORDER BY tl.created_at ASC
     LIMIT 50000`,
    params
  );

  return (rows || []).map((r) => {
    const positionSide = r.optionSide || r.stockSide || r.cryptoSide || r.intlSide || r.usStockSide || null;
    const displayName = r.optionName || r.stockName || r.cryptoName || r.intlName || r.usStockName || null;
    const instrumentToken = r.optionToken || r.cryptoToken || r.intlToken || null;
    const enriched = {
      ...r,
      positionSide,
      displayName,
      instrumentToken,
      stockInstrumentId: r.stockInstrumentId,
      usStockInstrumentId: r.usStockInstrumentId,
      cryptoInstrumentId: r.cryptoInstrumentId,
      intlInstrumentId: r.intlInstrumentId,
      market: r.intlMarket,
      isMcx: r.isMcx,
      isFuture: r.isFuture,
    };
    return {
      id: Number(r.id),
      userId: Number(r.userId),
      userName: r.userName,
      userEmail: r.userEmail,
      clientId: r.clientId,
      type: r.type,
      title: r.title,
      description: r.description,
      amount: r.amount != null ? Number(r.amount) : null,
      createdAt: r.createdAt,
      side: inferSide(enriched),
      segment: segmentFromRow(enriched),
      instrumentKey: instrumentKeyFromRow(enriched),
      instrumentName: displayName || String(r.description || r.title || '').slice(0, 120),
    };
  }).filter((t) => t.userId > 0 && t.instrumentKey && isEntryLog({ type: t.type, title: t.title, description: t.description }));
}

function findOppositeCoincidences(trades, timeWindowSec) {
  const byInstrument = new Map();
  for (const t of trades) {
    if (!byInstrument.has(t.instrumentKey)) byInstrument.set(t.instrumentKey, []);
    byInstrument.get(t.instrumentKey).push(t);
  }

  const events = [];
  const seenEvent = new Set();

  for (const [, list] of byInstrument) {
    list.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const aMs = new Date(a.createdAt).getTime();
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        const bMs = new Date(b.createdAt).getTime();
        const diff = Math.abs(bMs - aMs) / 1000;
        if (diff > timeWindowSec) break;
        if (a.userId === b.userId) continue;
        if (a.side === b.side) continue;

        const ek = [a.id, b.id].sort((x, y) => x - y).join(':');
        if (seenEvent.has(ek)) continue;
        seenEvent.add(ek);

        const [low, high] = a.userId < b.userId ? [a, b] : [b, a];
        events.push({
          userAId: low.userId,
          userBId: high.userId,
          userAName: low.userName,
          userBName: high.userName,
          userAEmail: low.userEmail,
          userBEmail: high.userEmail,
          userAClientId: low.clientId,
          userBClientId: high.clientId,
          segment: a.segment,
          instrumentKey: a.instrumentKey,
          instrumentName: a.instrumentName,
          sideA: low.side,
          sideB: high.side,
          tradeALogId: low.id,
          tradeBLogId: high.id,
          tradeAAt: low.createdAt,
          tradeBAt: high.createdAt,
          timeDiffSeconds: Math.round(diff),
          amountA: low.amount,
          amountB: high.amount,
          tradeATitle: low.title,
          tradeBTitle: high.title,
          tradeADesc: String(low.description || '').slice(0, 500),
          tradeBDesc: String(high.description || '').slice(0, 500),
          tradeAType: low.type,
          tradeBType: high.type,
        });
      }
    }
  }
  return events;
}

function scoreConfidence(evidenceList) {
  if (!evidenceList.length) return 0;
  const n = evidenceList.length;
  const instruments = new Set(evidenceList.map((e) => e.instrumentKey));
  const avgDiff = evidenceList.reduce((s, e) => s + e.timeDiffSeconds, 0) / n;
  const days = new Set(
    evidenceList.map((e) => new Date(e.tradeAAt).toISOString().slice(0, 10))
  );

  let score = Math.min(55, n * 12);
  if (n === 1) score = 20;
  if (n === 2) score = 32;
  if (instruments.size >= 2) score += 10;
  if (instruments.size >= 3) score += 8;
  if (avgDiff <= 60) score += 15;
  else if (avgDiff <= 120) score += 8;
  if (days.size >= 2) score += 12;
  if (days.size >= 3) score += 8;
  return Math.max(0, Math.min(100, Math.round(score)));
}

function unionFindCluster(pairs) {
  const parent = new Map();
  function find(x) {
    if (!parent.has(x)) parent.set(x, x);
    if (parent.get(x) !== x) parent.set(x, find(parent.get(x)));
    return parent.get(x);
  }
  function union(a, b) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  }
  for (const { userA, userB } of pairs) union(userA, userB);
  const clusters = new Map();
  for (const { userA, userB } of pairs) {
    const root = find(userA);
    if (!clusters.has(root)) clusters.set(root, new Set());
    clusters.get(root).add(userA);
    clusters.get(root).add(userB);
  }
  return [...clusters.values()].map((s) => [...s].sort((a, b) => a - b));
}

/**
 * Analyze trades in [from, to].
 * - If userIds provided: report even a single opposite coincidence among them.
 * - If no userIds: analyze all users in the range (still report from 1 hit; sorted by confidence).
 *
 * Does NOT flag or mutate user records.
 */
export async function analyzeGroupTrading({
  from,
  to,
  userIds = null,
  timeWindowSec = GROUP_TRADING_ANALYZE_DEFAULTS.timeWindowSec,
} = {}) {
  const fromSql = toMysqlDatetime(from, false);
  const toSql = toMysqlDatetime(to, true);
  if (!fromSql || !toSql) {
    throw Object.assign(new Error('Valid from and to dates are required (YYYY-MM-DD)'), { status: 400 });
  }
  if (new Date(fromSql) > new Date(toSql)) {
    throw Object.assign(new Error('from date must be before to date'), { status: 400 });
  }

  const selectedUserIds = Array.isArray(userIds)
    ? [...new Set(userIds.map((id) => Number(id)).filter((id) => id > 0))]
    : [];

  // When users are selected, load their trades in range.
  // Opposite matches only count between selected users (or among all if none selected).
  const trades = await loadTradesInRange(
    fromSql,
    toSql,
    selectedUserIds.length ? selectedUserIds : null
  );

  let events = findOppositeCoincidences(trades, timeWindowSec);

  // If a subset of users was selected, only keep events where BOTH users are in the set
  // (loadTradesInRange already filtered, so this is redundant but safe).
  if (selectedUserIds.length) {
    const set = new Set(selectedUserIds);
    events = events.filter((e) => set.has(e.userAId) && set.has(e.userBId));
  }

  const byPair = new Map();
  for (const e of events) {
    const pk = pairKey(e.userAId, e.userBId);
    if (!byPair.has(pk)) byPair.set(pk, []);
    byPair.get(pk).push(e);
  }

  const pairs = [];
  for (const [pk, list] of byPair) {
    const [a, b] = pk.split(':').map(Number);
    const instruments = new Set(list.map((e) => e.instrumentKey));
    const confidence = scoreConfidence(list);
    pairs.push({
      userAId: a,
      userBId: b,
      userAName: list[0].userAName,
      userBName: list[0].userBName,
      userAEmail: list[0].userAEmail,
      userBEmail: list[0].userBEmail,
      hits: list.length,
      instrumentCount: instruments.size,
      confidence,
      avgTimeDiffSeconds: Math.round(
        list.reduce((s, e) => s + e.timeDiffSeconds, 0) / list.length
      ),
      evidence: list.sort((x, y) => new Date(y.tradeAAt) - new Date(x.tradeAAt)),
    });
  }
  pairs.sort((a, b) => b.confidence - a.confidence || b.hits - a.hits);

  const clusters = unionFindCluster(pairs.map((p) => ({ userA: p.userAId, userB: p.userBId })));
  const userMeta = new Map();
  for (const t of trades) {
    if (!userMeta.has(t.userId)) {
      userMeta.set(t.userId, {
        userId: t.userId,
        userName: t.userName,
        userEmail: t.userEmail,
        clientId: t.clientId,
      });
    }
  }

  const groups = clusters.map((memberIds, idx) => {
    const groupPairs = pairs.filter(
      (p) => memberIds.includes(p.userAId) && memberIds.includes(p.userBId)
    );
    const evidence = groupPairs.flatMap((p) => p.evidence);
    const instruments = new Set(evidence.map((e) => e.instrumentKey));
    const confidence = Math.max(
      ...groupPairs.map((p) => p.confidence),
      scoreConfidence(evidence)
    );
    return {
      id: idx + 1,
      memberIds,
      members: memberIds.map((id) => userMeta.get(id) || { userId: id }),
      hits: evidence.length,
      pairCount: groupPairs.length,
      instrumentCount: instruments.size,
      confidence,
      pairs: groupPairs,
      evidence: evidence.sort((a, b) => new Date(b.tradeAAt) - new Date(a.tradeAAt)),
    };
  }).sort((a, b) => b.confidence - a.confidence || b.hits - a.hits);

  return {
    ok: true,
    from: fromSql,
    to: toSql,
    timeWindowSec,
    selectedUserIds,
    scannedTrades: trades.length,
    oppositeEvents: events.length,
    pairCount: pairs.length,
    groupCount: groups.length,
    note: selectedUserIds.length
      ? 'Selected-user mode: even a single opposite activity is included. Nothing was auto-flagged.'
      : 'Full-range mode: all opposite pairs in the window are listed. Nothing was auto-flagged — review and act manually.',
    groups,
    pairs,
  };
}

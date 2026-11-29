/**
 * Admin pending order feed + attach SL/TP GTT metadata to open positions.
 */
import { optionGttRequiresOpenPosition } from './gttPositionLink.js';

function isExitGtt(row) {
  if (row.positionId != null && row.positionId !== '') return true;
  if (row.position_id != null && row.position_id !== '') return true;
  return optionGttRequiresOpenPosition(row);
}

function normalizeGttRow(row, source) {
  const triggerPrice = row.triggerPrice ?? row.trigger_price ?? null;
  const stopLossPrice = row.stopLossPrice ?? row.stop_loss_price ?? null;
  const hasTp = triggerPrice != null && Number(triggerPrice) > 0;
  const hasSl = stopLossPrice != null && Number(stopLossPrice) > 0;
  const exit = isExitGtt(row);
  let exitTypeLabel = null;
  let orderKindLabel = null;
  if (exit) {
    if (hasTp && hasSl) exitTypeLabel = 'TP + SL exit';
    else if (hasTp) exitTypeLabel = 'Take profit exit';
    else if (hasSl) exitTypeLabel = 'Stop loss exit';
    else exitTypeLabel = 'Position exit';
  } else {
    orderKindLabel = String(row.side || '').toUpperCase() === 'SELL' ? 'Sell limit' : 'Buy limit';
  }
  return {
    id: Number(row.id),
    source,
    userId: Number(row.userId ?? row.user_id),
    userName: row.userName ?? row.user_name ?? null,
    userEmail: row.userEmail ?? row.user_email ?? null,
    clientId: row.clientId ?? row.client_id ?? null,
    market: row.market ?? (source === 'option' ? 'options' : source),
    displayName: row.displayName ?? row.display_name ?? null,
    side: row.side,
    lots: Number(row.lots) || 0,
    lotSize: Number(row.lotSize ?? row.lot_size) || 1,
    triggerPrice: triggerPrice != null ? Number(triggerPrice) : null,
    stopLossPrice: stopLossPrice != null ? Number(stopLossPrice) : null,
    totalAmount: Number(row.totalAmount ?? row.total_amount) || 0,
    positionId: row.positionId ?? row.position_id ?? null,
    positionSide: row.positionSide ?? row.position_side ?? null,
    createdAt: row.createdAt ?? row.created_at,
    orderPurpose: exit ? 'exit_sl_tp' : 'new_position',
    hasTp,
    hasSl,
    exitTypeLabel,
    orderKindLabel,
  };
}

function matchesKind(order, kind) {
  const k = String(kind || 'all').toLowerCase();
  if (k === 'all') return true;
  if (k === 'sl_tp' || k === 'exit') return order.orderPurpose === 'exit_sl_tp';
  if (k === 'limit' || k === 'entry') return order.orderPurpose !== 'exit_sl_tp';
  return true;
}

function matchesSearch(order, search) {
  const term = String(search || '').trim().toLowerCase();
  if (!term) return true;
  const hay = [
    order.displayName,
    order.userName,
    order.userEmail,
    order.clientId,
    order.market,
    order.side,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return hay.includes(term);
}

async function loadPendingOptionGtts(queryFn, { userId, search } = {}) {
  let where = "g.status = 'pending'";
  const params = [];
  if (userId) {
    where += ' AND g.user_id = ?';
    params.push(Number(userId));
  }
  const rows = await queryFn(
    `SELECT g.id, g.user_id AS userId, u.name AS userName, u.email AS userEmail, u.client_id AS clientId,
            g.display_name AS displayName, g.side, g.trigger_price AS triggerPrice, g.stop_loss_price AS stopLossPrice,
            g.lots, g.lot_size AS lotSize, g.total_amount AS totalAmount,
            g.position_id AS positionId, g.position_side AS positionSide, g.created_at AS createdAt
     FROM option_gtt_orders g
     JOIN users u ON u.id = g.user_id
     WHERE ${where}
     ORDER BY g.created_at DESC`,
    params
  ).catch(() => []);
  return (rows || [])
    .map((row) => normalizeGttRow(row, 'option'))
    .filter((o) => matchesSearch(o, search));
}

async function loadPendingMarketGtts(queryFn, { userId, search } = {}) {
  let where = "m.status = 'pending'";
  const params = [];
  if (userId) {
    where += ' AND m.user_id = ?';
    params.push(Number(userId));
  }
  const rows = await queryFn(
    `SELECT m.id, m.user_id AS userId, u.name AS userName, u.email AS userEmail, u.client_id AS clientId,
            m.market, m.display_name AS displayName, m.side,
            m.trigger_price AS triggerPrice, m.stop_loss_price AS stopLossPrice,
            m.lots, m.lot_size AS lotSize, m.total_amount AS totalAmount,
            m.position_id AS positionId, m.position_side AS positionSide, m.created_at AS createdAt
     FROM market_gtt_orders m
     JOIN users u ON u.id = m.user_id
     WHERE ${where}
     ORDER BY m.created_at DESC`,
    params
  ).catch(() => []);
  return (rows || [])
    .map((row) => normalizeGttRow(row, 'market'))
    .filter((o) => matchesSearch(o, search));
}

async function loadPendingCryptoGtts(queryFn, { userId, search } = {}) {
  let where = "c.status = 'pending'";
  const params = [];
  if (userId) {
    where += ' AND c.user_id = ?';
    params.push(Number(userId));
  }
  const rows = await queryFn(
    `SELECT c.id, c.user_id AS userId, u.name AS userName, u.email AS userEmail, u.client_id AS clientId,
            c.display_name AS displayName, c.side, c.trigger_price AS triggerPrice,
            NULL AS stopLossPrice, c.lots, c.lot_size AS lotSize,
            0 AS totalAmount, c.created_at AS createdAt, 'crypto' AS market
     FROM crypto_gtt_orders c
     JOIN users u ON u.id = c.user_id
     WHERE ${where}
     ORDER BY c.created_at DESC`,
    params
  ).catch(() => []);
  return (rows || [])
    .map((row) => normalizeGttRow({ ...row, order_type: 'LIMIT' }, 'crypto'))
    .filter((o) => matchesSearch(o, search));
}

export async function fetchAdminPendingOrders(queryFn, {
  userId = null,
  search = '',
  kind = 'all',
  page = 1,
  limit = 40,
} = {}) {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 40));
  const offset = (pageNum - 1) * limitNum;

  const [optionOrders, marketOrders, cryptoOrders] = await Promise.all([
    loadPendingOptionGtts(queryFn, { userId, search }),
    loadPendingMarketGtts(queryFn, { userId, search }),
    loadPendingCryptoGtts(queryFn, { userId, search }),
  ]);

  const merged = [...optionOrders, ...marketOrders, ...cryptoOrders]
    .filter((o) => matchesKind(o, kind))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const usersMap = new Map();
  for (const order of merged) {
    if (!usersMap.has(order.userId)) {
      usersMap.set(order.userId, {
        id: order.userId,
        name: order.userName,
        email: order.userEmail,
        clientId: order.clientId,
      });
    }
  }

  const total = merged.length;
  const orders = merged.slice(offset, offset + limitNum);
  return {
    orders,
    usersWithOrders: [...usersMap.values()],
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
    },
  };
}

export async function fetchPendingExitGttMap(queryFn, { userId = null } = {}) {
  const userFilter = userId ? ' AND user_id = ?' : '';
  const userParams = userId ? [Number(userId)] : [];
  const [optionRows, marketRows] = await Promise.all([
    queryFn(
      `SELECT id, position_id AS positionId, trigger_price AS triggerPrice, stop_loss_price AS stopLossPrice,
              lots, side, position_side AS positionSide, created_at AS createdAt
       FROM option_gtt_orders
       WHERE status = 'pending' AND (
         position_id IS NOT NULL
         OR (side = 'BUY' AND UPPER(COALESCE(position_side, '')) = 'SELL')
         OR (side = 'SELL' AND UPPER(COALESCE(position_side, '')) = 'BUY')
       )${userFilter}`,
      userParams
    ).catch(() => []),
    queryFn(
      `SELECT id, position_id AS positionId, trigger_price AS triggerPrice, stop_loss_price AS stopLossPrice,
              lots, side, position_side AS positionSide, created_at AS createdAt
       FROM market_gtt_orders
       WHERE status = 'pending' AND position_id IS NOT NULL${userFilter}`,
      userParams
    ).catch(() => []),
  ]);

  const map = new Map();
  const attach = (row, source) => {
    const pid = Number(row.positionId ?? row.position_id);
    if (!pid) return;
    const normalized = normalizeGttRow({ ...row, positionId: pid }, source);
    const existing = map.get(pid);
    if (!existing || new Date(normalized.createdAt) > new Date(existing.createdAt)) {
      map.set(pid, normalized);
    }
  };
  for (const row of optionRows || []) attach(row, 'option');
  for (const row of marketRows || []) attach(row, 'market');
  return map;
}

export function attachPendingGttToPositions(positions, gttMap, _assetType) {
  return (positions || []).map((p) => {
    const pid = Number(p.id ?? p.positionId);
    const gtt = Number.isFinite(pid) ? (gttMap?.get?.(pid) ?? gttMap?.[pid]) : null;
    if (!gtt) {
      return { ...p, slTpEnabled: false, hasTp: false, hasSl: false };
    }
    const parts = [];
    if (gtt.hasTp) parts.push('TP');
    if (gtt.hasSl) parts.push('SL');
    return {
      ...p,
      pendingGtt: gtt,
      slTpEnabled: true,
      hasTp: gtt.hasTp,
      hasSl: gtt.hasSl,
      slTpTypeLabel: gtt.exitTypeLabel || parts.join(' + ') || 'SL / TP',
      slTpLabel: parts.length ? parts.join('/') : 'SL/TP',
    };
  });
}

export async function attachPendingGttMixedPositions(positions, queryFn, { userIds } = {}) {
  const userId = Array.isArray(userIds) && userIds.length === 1 ? userIds[0] : null;
  const gttMap = await fetchPendingExitGttMap(queryFn, userId ? { userId } : {});
  return attachPendingGttToPositions(positions, gttMap, 'mixed');
}

/** Attach exit SL/TP metadata to a user's open positions (portfolio API). */
export async function attachPendingExitGttForUser(positions, queryFn, userId) {
  const gttMap = await fetchPendingExitGttMap(queryFn, { userId });
  return attachPendingGttToPositions(positions, gttMap, 'mixed');
}

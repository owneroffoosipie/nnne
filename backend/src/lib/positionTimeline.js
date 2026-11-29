import { query } from '../db/index.js';

const POSITION_REF_TYPES = new Set([
  'option_position',
  'stock_position',
  'crypto_position',
  'international_position',
  'us_stock_position',
]);

function parsePrice(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const m = desc.match(/@\s*[₹$]?\s*(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

function parseQty(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const lot = desc.match(/(\d+(?:\.\d+)?)\s+lot\(s\)/i);
  if (lot) return Number(lot[1]);
  const share = desc.match(/(\d+(?:\.\d+)?)\s+share(s)?/i);
  if (share) return Number(share[1]);
  const qty = desc.match(/(?:Bought|Sold|Closed|Covered)\s+(\d+(?:\.\d+)?)/i);
  if (qty) return Number(qty[1]);
  return null;
}

function parseMarginBlocked(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const patterns = [
    /fixed\s+margin\s*[₹$]?\s*(\d+(?:\.\d+)?)/i,
    /\(\s*\d+(?:\.\d+)?x,\s*margin\s*[₹$]?\s*(\d+(?:\.\d+)?)\s*\)/i,
  ];
  for (const re of patterns) {
    const m = desc.match(re);
    if (!m) continue;
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

function parseMarginReleased(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const m = desc.match(/margin\s+released\s*:?\s*[₹$]?\s*(\d+(?:\.\d+)?)/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseLeverage(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const m = desc.match(/(\d+(?:\.\d+)?)x(?:\s+leverage)?/i);
  return m ? Number(m[1]) : null;
}

function parsePnl(desc, amount) {
  if (!desc || typeof desc !== 'string') {
    const n = Number(amount);
    return Number.isFinite(n) && Math.abs(n) > 0.0000001 ? n : null;
  }
  const lossParen = desc.match(/\(\s*Loss\s*[₹$]?\s*(-?\d+(?:\.\d+)?)\s*\)/i);
  if (lossParen) return -Math.abs(Number(lossParen[1]));
  const profitParen = desc.match(/\(\s*Profit\s*[₹$]?\s*(-?\d+(?:\.\d+)?)\s*\)/i);
  if (profitParen) return Math.abs(Number(profitParen[1]));
  const pnlColon = desc.match(/(?:P&L|PnL|Realized P&L|MTM)\s*:?\s*[₹$]?\s*(-?\d+(?:\.\d+)?)/i);
  if (pnlColon) return Number(pnlColon[1]);
  const profitFlat = desc.match(/Profit\s*[₹$]?\s*(-?\d+(?:\.\d+)?)/i);
  if (profitFlat && !/loss/i.test(desc.slice(0, profitFlat.index))) return Math.abs(Number(profitFlat[1]));
  const lossFlat = desc.match(/Loss\s*[₹$]?\s*(-?\d+(?:\.\d+)?)/i);
  if (lossFlat) return -Math.abs(Number(lossFlat[1]));
  const n = Number(amount);
  if (Number.isFinite(n) && Math.abs(n) > 0.0000001) return n;
  return null;
}

function classifyEvent(type, title, description) {
  const t = String(type || '').toLowerCase();
  const blob = `${title || ''} ${description || ''}`.toLowerCase();
  if (t === 'portfolio_square_off') return 'square_off';
  if (t.includes('close') || t.includes('square')) return 'close';
  if (t.includes('gtt')) return 'gtt';
  if (/exit\s*\+\s*add|partial|reduce/i.test(blob)) return 'adjust';
  if (t.includes('_buy') || t.includes('_sell')) return 'open';
  return 'other';
}

function eventLabel(kind, type, title) {
  if (title) return title;
  const labels = {
    open: 'Position opened',
    adjust: 'Size adjusted',
    close: 'Position reduced / closed',
    gtt: 'Limit order',
    square_off: 'Auto square-off',
    other: type || 'Activity',
  };
  return labels[kind] || type || 'Activity';
}

function enrichTimelineRow(row, ctx = {}) {
  const desc = row.description || '';
  const kind = classifyEvent(row.type, row.title, desc);
  const price = parsePrice(desc);
  const parsedQty = parseQty(desc);
  const marginPaid = parseMarginBlocked(desc);
  const marginReleased = parseMarginReleased(desc);
  const leverage = parseLeverage(desc);
  const isFixedMargin = /fixed\s+margin/i.test(desc);
  const refType = ctx.refType || null;
  const posLotSize = ctx.lotSize != null && Number(ctx.lotSize) > 0 ? Number(ctx.lotSize) : null;
  const isSharePosition = refType === 'stock_position' || refType === 'us_stock_position';

  let lots = null;
  let quantity = null;
  if (isSharePosition) {
    quantity = parsedQty;
  } else if (parsedQty != null) {
    lots = parsedQty;
    quantity = posLotSize != null ? Math.round(lots * posLotSize * 10000) / 10000 : null;
  }

  let notional = null;
  if (price != null && quantity != null && quantity > 0) {
    notional = Math.round(price * quantity * 100) / 100;
  }

  // Gross exposure / full contract value before leverage discount.
  let grossMarginNeeded = notional;
  if (leverage != null && leverage > 0 && notional != null) {
    grossMarginNeeded = notional;
  } else if (isFixedMargin && marginPaid != null) {
    grossMarginNeeded = notional;
  }

  const pnl = parsePnl(desc, row.amount);

  return {
    id: row.id,
    type: row.type,
    title: row.title || null,
    kind,
    label: eventLabel(kind, row.type, row.title),
    description: desc,
    price,
    lots,
    lotSize: posLotSize,
    quantity,
    notional,
    grossMarginNeeded,
    marginPaid,
    marginReleased,
    leverage,
    isFixedMargin,
    pnl,
    walletAmount: row.amount != null ? Number(row.amount) : null,
    createdAt: row.createdAt,
  };
}

async function fetchPositionSnapshot(refType, refId) {
  const queries = {
    option_position: `
      SELECT id, user_id AS userId, display_name AS displayName, side,
             lots, lot_size AS lotSize, (lots * lot_size) AS quantity,
             avg_price AS avgPrice, margin_used AS marginUsed, status,
             product_type AS productType, created_at AS createdAt,
             last_added_at AS lastAddedAt, updated_at AS updatedAt
      FROM option_positions WHERE id = ? LIMIT 1`,
    crypto_position: `
      SELECT id, user_id AS userId, display_name AS displayName, side,
             lots, lot_size AS lotSize, (lots * lot_size) AS quantity,
             avg_price AS avgPrice, margin_used AS marginUsed, status,
             product_type AS productType, created_at AS createdAt,
             last_added_at AS lastAddedAt, updated_at AS updatedAt
      FROM crypto_positions WHERE id = ? LIMIT 1`,
    international_position: `
      SELECT id, user_id AS userId, display_name AS displayName, side,
             lots, lot_size AS lotSize, (lots * lot_size) AS quantity,
             avg_price AS avgPrice, margin_used AS marginUsed, status,
             product_type AS productType, created_at AS createdAt,
             last_added_at AS lastAddedAt, updated_at AS updatedAt
      FROM international_positions WHERE id = ? LIMIT 1`,
    stock_position: `
      SELECT sp.id, sp.user_id AS userId, si.name AS displayName, sp.side,
             sp.quantity, sp.avg_price AS avgPrice, sp.margin_used AS marginUsed, sp.status,
             sp.product_type AS productType, sp.created_at AS createdAt,
             sp.last_added_at AS lastAddedAt, sp.updated_at AS updatedAt
      FROM stock_positions sp
      JOIN stock_instruments si ON si.id = sp.instrument_id
      WHERE sp.id = ? LIMIT 1`,
    us_stock_position: `
      SELECT sp.id, sp.user_id AS userId, ui.name AS displayName, sp.side,
             sp.quantity, sp.avg_price AS avgPrice, sp.margin_used AS marginUsed, sp.status,
             sp.product_type AS productType, sp.created_at AS createdAt,
             sp.last_added_at AS lastAddedAt, sp.updated_at AS updatedAt
      FROM us_stock_positions sp
      JOIN us_stocks_instruments ui ON ui.id = sp.us_stock_instrument_id
      WHERE sp.id = ? LIMIT 1`,
  };
  const sql = queries[refType];
  if (!sql) return null;
  const rows = await query(sql, [refId]).catch(() => []);
  return rows?.[0] || null;
}

export async function fetchPositionTimeline({ refType, refId, userId = null }) {
  const rt = String(refType || '').trim();
  const rid = Number(refId);
  if (!POSITION_REF_TYPES.has(rt) || !Number.isFinite(rid) || rid <= 0) {
    const err = new Error('Invalid refType or refId');
    err.status = 400;
    throw err;
  }

  const params = [rt, rid];
  let userFilter = '';
  if (userId != null) {
    userFilter = ' AND user_id = ?';
    params.push(Number(userId));
  }

  const [logRows, snapshot] = await Promise.all([
    query(
      `SELECT id, type, title, description, amount, created_at AS createdAt
       FROM transaction_log
       WHERE ref_type = ? AND ref_id = ?${userFilter}
       ORDER BY created_at ASC, id ASC`,
      params
    ),
    fetchPositionSnapshot(rt, rid),
  ]);

  const events = (logRows || []).map((row) =>
    enrichTimelineRow(row, {
      refType: rt,
      lotSize: snapshot?.lotSize ?? null,
    })
  );

  return {
    refType: rt,
    refId: rid,
    userId: snapshot?.userId ?? (userId != null ? Number(userId) : null),
    position: snapshot,
    events,
    eventCount: events.length,
  };
}

export function refTypeForPanelKind(kind) {
  const map = {
    option: 'option_position',
    stock: 'stock_position',
    crypto: 'crypto_position',
    international: 'international_position',
    us_stock: 'us_stock_position',
  };
  return map[String(kind || '').toLowerCase()] || null;
}

/**
 * Per-user per-script trading footprint from transaction_log (+ pending GTT).
 */

const TRADE_LOG_TYPES = [
  'stock_buy', 'stock_sell',
  'option_buy', 'option_sell', 'option_close', 'option_gtt_exec',
  'portfolio_square_off',
  'crypto_buy', 'crypto_sell', 'crypto_close',
  'intl_buy', 'intl_sell', 'intl_close',
  'us_stock_buy', 'us_stock_sell',
];

function parseMetadata(raw) {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function parsePrice(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const m = desc.match(/@\s*[₹$]?\s*(\d+\.?\d*)/);
  return m ? Number(m[1]) : null;
}

function parseQty(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const lot = desc.match(/(\d+\.?\d*)\s+lot\(s\)/i);
  if (lot) return { qty: Number(lot[1]), unit: 'lots' };
  const share = desc.match(/(\d+\.?\d*)\s+share(s)?/i);
  if (share) return { qty: Number(share[1]), unit: 'shares' };
  return null;
}

function classifyFootprintEvent(row) {
  const meta = parseMetadata(row.metadata);
  const type = String(row.type || '');
  const title = String(row.title || '');
  const desc = String(row.description || '');

  let source = meta?.source || 'manual';
  if (type.includes('gtt') || /limit order/i.test(title)) source = 'gtt';

  let action = meta?.action || 'trade';
  if (!meta?.action) {
    if (type.includes('close') || type === 'portfolio_square_off') {
      action = 'close';
    } else if (/added/i.test(desc) || /add/i.test(title)) {
      action = 'add';
    } else if (
      type === 'option_buy' || type === 'option_sell' || type === 'stock_buy'
      || type === 'us_stock_buy' || type === 'crypto_buy' || type === 'crypto_sell'
      || type === 'intl_buy' || type === 'intl_sell'
      || (type === 'stock_sell' && /short/i.test(title))
      || type === 'option_gtt_exec'
    ) {
      action = /added/i.test(desc) ? 'add' : 'open';
    } else if (
      (type === 'stock_sell' && (/profit|loss/i.test(title)))
      || (type === 'stock_buy' && /cover/i.test(title))
      || type === 'us_stock_sell' || type === 'crypto_close' || type === 'intl_close'
    ) {
      action = 'close';
    }
  }

  const parsedQty = parseQty(desc);
  const qty = meta?.qty ?? meta?.lots ?? parsedQty?.qty ?? null;
  const unit = meta?.unit ?? parsedQty?.unit ?? (desc.includes('lot') ? 'lots' : desc.includes('share') ? 'shares' : null);
  const price = meta?.price ?? parsePrice(desc);
  const pnl = type.includes('close') || (/profit|loss/i.test(title) && row.amount != null)
    ? Number(row.amount)
    : null;

  const actionLabels = {
    open: 'Opened',
    add: 'Added',
    close: 'Closed',
    trade: 'Trade',
  };
  const sourceLabels = { manual: 'Manual', gtt: 'GTT' };

  return {
    id: row.id,
    type: row.type,
    title: row.title,
    description: row.description,
    amount: row.amount != null ? Number(row.amount) : null,
    createdAt: row.createdAt,
    refType: row.refType,
    refId: row.refId,
    action,
    actionLabel: actionLabels[action] || action,
    source,
    sourceLabel: sourceLabels[source] || source,
    qty,
    unit,
    price,
    pnl,
    instrumentName: row.instrumentName || null,
    instrumentToken: row.instrumentToken || null,
    side: row.positionSide || row.side || null,
  };
}

function instrumentKey(row) {
  if (row.instrumentToken) return String(row.instrumentToken);
  if (row.instrumentName) return String(row.instrumentName).toLowerCase();
  return 'unknown';
}

/**
 * Fetch chronological footprint events for a user, optionally filtered by script/position.
 */
export async function fetchPositionFootprint(queryFn, {
  userId,
  positionId = null,
  refType = null,
  instrumentToken = null,
  instrumentName = null,
  includePendingGtt = true,
  limit = 200,
} = {}) {
  if (!userId) throw Object.assign(new Error('userId is required'), { status: 400 });

  const placeholders = TRADE_LOG_TYPES.map(() => '?').join(', ');
  let where = `tl.user_id = ? AND tl.type IN (${placeholders})`;
  const params = [userId, ...TRADE_LOG_TYPES];

  if (positionId && refType) {
    where += ' AND tl.ref_type = ? AND tl.ref_id = ?';
    params.push(refType, Number(positionId));
  }

  const nameTerm = String(instrumentName || '').trim();
  const tokenTerm = String(instrumentToken || '').trim();
  if (!positionId && (tokenTerm || nameTerm)) {
    if (tokenTerm) {
      where += ` AND (
        op.instrument_token = ? OR sp.instrument_token = ? OR cp.instrument_token = ?
        OR ip.instrument_token = ? OR usp.instrument_token = ?
        OR tl.description LIKE ?
      )`;
      const like = `%${tokenTerm}%`;
      params.push(tokenTerm, tokenTerm, tokenTerm, tokenTerm, tokenTerm, like);
    } else if (nameTerm) {
      const like = `%${nameTerm}%`;
      where += ` AND (
        op.display_name LIKE ? OR i.name LIKE ? OR cp.display_name LIKE ?
        OR ip.display_name LIKE ? OR usi.name LIKE ? OR tl.description LIKE ?
      )`;
      params.push(like, like, like, like, like, like);
    }
  }

  const limitNum = Math.min(500, Math.max(1, Number(limit) || 200));

  const logRows = await queryFn(
    `SELECT tl.id, tl.type, tl.title, tl.description, tl.amount, tl.metadata,
            tl.ref_type AS refType, tl.ref_id AS refId, tl.created_at AS createdAt,
            op.instrument_token AS optionToken, op.display_name AS optionName, op.side AS optionSide,
            sp.side AS stockSide, i.name AS stockName, i.symbol AS stockSymbol,
            cp.instrument_token AS cryptoToken, cp.display_name AS cryptoName, cp.side AS cryptoSide,
            ip.instrument_token AS intlToken, ip.display_name AS intlName, ip.side AS intlSide,
            usp.side AS usSide, usi.name AS usName, usi.symbol AS usSymbol
     FROM transaction_log tl
     LEFT JOIN option_positions op ON tl.ref_type = 'option_position' AND tl.ref_id = op.id
     LEFT JOIN stock_positions sp ON tl.ref_type = 'stock_position' AND tl.ref_id = sp.id
     LEFT JOIN instruments i ON sp.instrument_id = i.id
     LEFT JOIN crypto_positions cp ON tl.ref_type = 'crypto_position' AND tl.ref_id = cp.id
     LEFT JOIN international_positions ip ON tl.ref_type = 'international_position' AND tl.ref_id = ip.id
     LEFT JOIN us_stock_positions usp ON tl.ref_type = 'us_stock_position' AND tl.ref_id = usp.id
     LEFT JOIN us_stocks_instruments usi ON usp.us_stock_instrument_id = usi.id
     WHERE ${where}
     ORDER BY tl.created_at ASC
     LIMIT ${limitNum}`,
    params
  );

  const events = (logRows || []).map((row) => {
    const instrumentNameResolved =
      row.optionName || row.stockName || row.cryptoName || row.intlName || row.usName || null;
    const instrumentTokenResolved =
      row.optionToken || row.cryptoToken || row.intlToken
      || (row.stockSymbol ? `stock:${row.stockSymbol}` : null)
      || (row.usSymbol ? `us:${row.usSymbol}` : null)
      || null;
    const side = row.optionSide || row.stockSide || row.cryptoSide || row.intlSide || row.usSide || null;
    return classifyFootprintEvent({
      ...row,
      instrumentName: instrumentNameResolved,
      instrumentToken: instrumentTokenResolved,
      positionSide: side,
    });
  });

  let pendingGtts = [];
  if (includePendingGtt) {
    const gttParams = [userId];
    let gttWhere = "g.status = 'pending' AND g.user_id = ?";
    if (tokenTerm) {
      gttWhere += ' AND g.instrument_token = ?';
      gttParams.push(tokenTerm);
    } else if (nameTerm) {
      gttWhere += ' AND g.display_name LIKE ?';
      gttParams.push(`%${nameTerm}%`);
    }
    if (positionId) {
      gttWhere += ' AND g.position_id = ?';
      gttParams.push(Number(positionId));
    }

    const [optionGtts, marketGtts] = await Promise.all([
      queryFn(
        `SELECT g.id, g.display_name AS displayName, g.instrument_token AS instrumentToken,
                g.side, g.trigger_price AS triggerPrice, g.stop_loss_price AS stopLossPrice,
                g.lots, g.lot_size AS lotSize, g.position_id AS positionId, g.created_at AS createdAt
         FROM option_gtt_orders g WHERE ${gttWhere}`,
        gttParams
      ).catch(() => []),
      queryFn(
        `SELECT m.id, m.display_name AS displayName, m.instrument_token AS instrumentToken,
                m.side, m.trigger_price AS triggerPrice, m.stop_loss_price AS stopLossPrice,
                m.lots, m.lot_size AS lotSize, m.position_id AS positionId, m.created_at AS createdAt,
                m.market
         FROM market_gtt_orders m
         WHERE m.status = 'pending' AND m.user_id = ?
         ${tokenTerm ? 'AND m.instrument_token = ?' : ''}
         ${nameTerm && !tokenTerm ? 'AND m.display_name LIKE ?' : ''}
         ${positionId ? 'AND m.position_id = ?' : ''}`,
        [
          userId,
          ...(tokenTerm ? [tokenTerm] : []),
          ...(nameTerm && !tokenTerm ? [`%${nameTerm}%`] : []),
          ...(positionId ? [Number(positionId)] : []),
        ]
      ).catch(() => []),
    ]);

    pendingGtts = [
      ...(optionGtts || []).map((g) => ({
        id: `gtt-opt-${g.id}`,
        type: 'pending_gtt',
        action: 'pending_gtt',
        actionLabel: 'Pending GTT',
        source: 'gtt',
        sourceLabel: 'GTT',
        title: 'Pending limit / SL-TP order',
        description: `${g.side} ${g.lots} lot(s) — TP ${g.triggerPrice ?? '—'} / SL ${g.stopLossPrice ?? '—'}`,
        qty: Number(g.lots),
        unit: 'lots',
        price: g.triggerPrice != null ? Number(g.triggerPrice) : null,
        createdAt: g.createdAt,
        instrumentName: g.displayName,
        instrumentToken: g.instrumentToken,
        side: g.side,
        gttId: g.id,
        gttSource: 'option',
        pending: true,
      })),
      ...(marketGtts || []).map((g) => ({
        id: `gtt-mkt-${g.id}`,
        type: 'pending_gtt',
        action: 'pending_gtt',
        actionLabel: 'Pending GTT',
        source: 'gtt',
        sourceLabel: 'GTT',
        title: `Pending GTT (${g.market})`,
        description: `${g.side} ${g.lots} lot(s) — TP ${g.triggerPrice ?? '—'} / SL ${g.stopLossPrice ?? '—'}`,
        qty: Number(g.lots),
        unit: 'lots',
        price: g.triggerPrice != null ? Number(g.triggerPrice) : null,
        createdAt: g.createdAt,
        instrumentName: g.displayName,
        instrumentToken: g.instrumentToken,
        side: g.side,
        gttId: g.id,
        gttSource: 'market',
        pending: true,
      })),
    ];
  }

  const timeline = [...events, ...pendingGtts].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  const byScript = {};
  for (const ev of timeline) {
    const key = instrumentKey(ev);
    if (!byScript[key]) {
      byScript[key] = {
        instrumentToken: ev.instrumentToken,
        instrumentName: ev.instrumentName,
        events: [],
      };
    }
    byScript[key].events.push(ev);
  }

  return {
    userId: Number(userId),
    timeline,
    byScript: Object.values(byScript),
    totalEvents: timeline.length,
  };
}

export { classifyFootprintEvent, parseQty, parsePrice };

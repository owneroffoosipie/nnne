/**
 * Admin trade history — each executed trade log enriched with position entry data.
 */

import { getCryptoLtp } from '../cryptoTickEngine.js';

const TRADE_LOG_TYPES = [
  'stock_buy',
  'stock_sell',
  'option_buy',
  'option_sell',
  'option_close',
  'option_gtt_exec',
  'portfolio_square_off',
  'intraday_square_off',
  'crypto_buy',
  'crypto_sell',
  'crypto_close',
  'intl_buy',
  'intl_sell',
  'intl_close',
  'us_stock_buy',
  'us_stock_sell',
];

const ENTRY_LOG_TYPES = [
  'stock_buy',
  'option_buy',
  'option_sell',
  'option_gtt_exec',
  'crypto_buy',
  'crypto_sell',
  'intl_buy',
  'intl_sell',
  'us_stock_buy',
];

const POSITION_REF_TYPES = new Set([
  'option_position',
  'stock_position',
  'crypto_position',
  'international_position',
  'us_stock_position',
]);

function parsePrice(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const m = desc.match(/@\s*[₹$]?\s*(\d+\.?\d*)/);
  if (m) return Number(m[1]);
  // Square-off labels: "ABCAPITAL (MTM ₹-3000.00)" — not an exit price, skip.
  return null;
}

function parseMtmFromSquareOff(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const m = desc.match(/MTM\s*[₹$]?\s*(-?\d+\.?\d*)/i);
  return m ? Number(m[1]) : null;
}

function parseQty(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const lot = desc.match(/(\d+\.?\d*)\s+lot\(s\)/i);
  if (lot) return Number(lot[1]);
  const share = desc.match(/(\d+)\s+share(s)?/i);
  if (share) return Number(share[1]);
  return null;
}

function parseMargin(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const m = desc.match(/margin\s*[₹$]?\s*(\d+\.?\d*)/i);
  return m ? Number(m[1]) : null;
}

function parseMarginReleased(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const m = desc.match(/margin released:\s*[₹$]?\s*(\d+\.?\d*)/i);
  return m ? Number(m[1]) : null;
}

/** Exit types where transaction_log.amount is the wallet P&L (not net of charges). */
const WALLET_PNL_EXIT_TYPES = new Set(['stock_sell', 'us_stock_sell']);

function parseLeverage(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const m = desc.match(/(\d+)x(?:\s+leverage)?/i);
  return m ? Number(m[1]) : null;
}

function parseInstrumentFromDesc(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const m = desc.match(/of\s+(.+?)\s+@/i);
  if (m) return m[1].trim();
  const mSq =
    desc.match(/(?:Closed positions|Squared off):\s*([^(]+?)(?:\s*\(|$)/i) ||
    desc.match(/Closed:\s*([^(]+?)(?:\s*\(|\.|$)/i);
  if (mSq) return mSq[1].trim();
  const m3 = desc.match(/lot\(s\)\s+(?:BUY|SELL)\s+(.+?)\s+@/i);
  if (m3) return m3[1].trim();
  return null;
}

function parseRealizedPnl(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const m = desc.match(/Realized P&L\s*[₹$]?\s*(-?\d+\.?\d*)/i);
  return m ? Number(m[1]) : null;
}

/** Booked P&L from close / square-off log text (e.g. "P&L: $-2295.31" or "P&L ₹-2295.31"). */
function parseBookedPnl(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const m =
    desc.match(/P&L\s*:\s*[₹$]?\s*(-?\d+\.?\d*)/i)
    || desc.match(/P&L\s+[₹$]?\s*(-?\d+\.?\d*)/i);
  return m ? Number(m[1]) : null;
}

function isBulkSquareOffRow(trade) {
  if (!trade || trade.status !== 'closed') return false;
  if (trade.exitType !== 'portfolio_square_off' && trade.exitType !== 'intraday_square_off') return false;
  const text = `${trade.exitTitle || ''} ${trade.exitDescription || ''} ${trade.instrumentName || ''}`.toLowerCase();
  return /intraday positions squared off|carry positions squared off|squared off:/i.test(text)
    || trade.refType === 'user';
}

/** Infer exit mark from entry + realized P&L when log has no @ price (square-offs). */
function deriveExitFromPnl(entryPrice, pnl, units, side) {
  if (
    entryPrice == null
    || pnl == null
    || !(units > 0)
    || !Number.isFinite(entryPrice)
    || !Number.isFinite(pnl)
    || !Number.isFinite(units)
  ) {
    return null;
  }
  const perUnit = pnl / units;
  const exit = side === 'SELL' ? entryPrice - perUnit : entryPrice + perUnit;
  if (!Number.isFinite(exit) || exit < 0) return null;
  return Math.round(exit * 10000) / 10000;
}

/** Infer weighted entry from exit + booked P&L (position rows are reused after close). */
function deriveEntryFromPnl(exitPrice, pnl, units, side) {
  if (
    exitPrice == null
    || pnl == null
    || !(units > 0)
    || !Number.isFinite(exitPrice)
    || !Number.isFinite(pnl)
    || !Number.isFinite(units)
  ) {
    return null;
  }
  const perUnit = pnl / units;
  const entry = side === 'SELL' ? exitPrice + perUnit : exitPrice - perUnit;
  if (!Number.isFinite(entry) || entry < 0) return null;
  return Math.round(entry * 100) / 100;
}

/** Recover contract lot size when square-off rows lack position joins. */
async function resolveLotSizeFromEntryRef(queryFn, entryLog, userId, instrumentHint) {
  const refType = entryLog?.refType || entryLog?.ref_type;
  const refId = entryLog?.refId ?? entryLog?.ref_id;
  if (refType && refId != null) {
    const tableByRef = {
      option_position: 'option_positions',
      crypto_position: 'crypto_positions',
      international_position: 'international_positions',
    };
    const table = tableByRef[refType];
    if (table) {
      const rows = await queryFn(
        `SELECT lot_size AS lotSize FROM ${table} WHERE id = ? LIMIT 1`,
        [refId]
      ).catch(() => []);
      const ls = rows?.[0]?.lotSize;
      if (ls != null && Number(ls) > 0) return Number(ls);
    }
  }
  if (userId && instrumentHint) {
    const like = `%${String(instrumentHint).trim()}%`;
    const rows = await queryFn(
      `SELECT lot_size AS lotSize FROM option_positions
       WHERE user_id = ? AND display_name LIKE ?
       ORDER BY id DESC LIMIT 1`,
      [userId, like]
    ).catch(() => []);
    const ls = rows?.[0]?.lotSize;
    if (ls != null && Number(ls) > 0) return Number(ls);
  }
  return null;
}

/** Infer how a closed position was exited (TP, SL, manual, admin, liquidation). */
export function inferCloseReason(row, { isExit = false } = {}) {
  if (!isExit && row && !isExitLog(row)) return null;

  const title = String(row?.title ?? row?.exitTitle ?? '');
  const desc = String(row?.description ?? row?.exitDescription ?? '');
  const combined = `${title} ${desc}`.toLowerCase();
  const type = row?.type ?? row?.exitType ?? '';

  if (/stop\s*loss\s*executed/i.test(combined)) {
    return { code: 'sl', label: 'Stop Loss' };
  }
  if (/take\s*profit\s*executed/i.test(combined)) {
    return { code: 'tp', label: 'Take Profit' };
  }
  if (/option close \(admin\)|\(admin close\)|admin close/i.test(combined)) {
    return { code: 'admin', label: 'Admin close' };
  }
  if (
    type === 'portfolio_square_off'
    || type === 'intraday_square_off'
    || /balance-loss liquidation|liquidated|portfolio monitor|margin liquidation|auto square|squared off|open loss \d/i.test(combined)
  ) {
    return { code: 'liquidation', label: 'Auto liquidation' };
  }

  if (
    type === 'option_close'
    || type === 'crypto_close'
    || type === 'intl_close'
    || type === 'stock_sell'
    || type === 'us_stock_sell'
    || (type === 'stock_buy' && title.toLowerCase().includes('cover'))
    || (type === 'option_gtt_exec' && (title.toLowerCase().includes('profit') || title.toLowerCase().includes('loss')))
  ) {
    return { code: 'manual', label: 'Manual close' };
  }

  return null;
}

function isExitLog(row) {
  const type = row.type;
  const title = String(row.title || '').toLowerCase();
  if (type === 'option_close' || type === 'portfolio_square_off' || type === 'intraday_square_off') return true;
  if (type === 'crypto_close' || type === 'intl_close') return true;
  if (type === 'us_stock_sell') return true;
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
  if (type === 'option_gtt_exec') return true;
  return false;
}

function formatDuration(ms) {
  if (ms == null || ms < 0 || !Number.isFinite(ms)) return '—';
  const totalSeconds = Math.floor(ms / 1000);
  if (totalSeconds < 60) return '< 1 min';
  const totalMinutes = Math.floor(totalSeconds / 60);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  // Prefer compact human labels for short holds (avoid "0d …").
  if (days <= 0 && hours <= 0) return `${minutes}m`;
  if (days <= 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  const parts = [`${days}d`];
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0 && days < 2) parts.push(`${minutes}m`);
  return parts.join(' ');
}

function isValidIsoDate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

function segmentFromRow(row) {
  if (row.refType === 'crypto_position' || row.type === 'crypto_close' || row.type === 'crypto_buy' || row.type === 'crypto_sell') return 'crypto';
  if (row.refType === 'us_stock_position' || row.type === 'us_stock_buy' || row.type === 'us_stock_sell') {
    return 'us_stock';
  }
  if (row.refType === 'international_position' || row.type === 'intl_close' || row.type === 'intl_buy' || row.type === 'intl_sell') {
    const m = String(row.intlMarket || '').toLowerCase();
    if (m === 'forex' || m === 'comex' || m === 'indices') return m;
    return 'forex';
  }
  if (row.refType === 'stock_position' || row.stockName) return 'stock';
  if (row.isMcx) return 'mcx';
  if (row.isFuture) return 'future';
  return 'option';
}

function sideFromRow(row) {
  if (row.positionSide) return row.positionSide;
  if (row.stockSide) return row.stockSide;
  if (row.cryptoSide) return row.cryptoSide;
  if (row.intlSide) return row.intlSide;
  if (row.usStockSide) return row.usStockSide;
  const title = String(row.title || '').toLowerCase();
  const desc = String(row.description || '').toLowerCase();
  if (row.type === 'option_sell' || title.includes('short') || desc.includes('short')) return 'SELL';
  if (row.type === 'stock_sell' && title.includes('short')) return 'SELL';
  if (desc.includes(' sell ') || /\bsell\b/.test(desc)) return 'SELL';
  return 'BUY';
}

function buildTradeFromLog(row, entryLogBundle) {
  const entryLog = entryLogBundle?.latest ?? entryLogBundle ?? null;
  const firstEntryLog = entryLogBundle?.first ?? entryLog ?? null;
  const isExit = isExitLog(row);
  const isEntry = isEntryLog(row);
  // Entry rows are the open itself — use this log's time (not an older reopen sibling).
  // Exit rows prefer the first buy in the cycle; avoid stale position.created_at after reopen.
  const entryTime = isEntry
    ? row.createdAt
    : (firstEntryLog?.createdAt || entryLog?.createdAt || row.positionEntryTime || null);
  const exitTime = isExit ? row.createdAt : null;
  const entryMs = entryTime ? new Date(entryTime).getTime() : null;
  const exitMs = exitTime ? new Date(exitTime).getTime() : null;
  let holdingMs = null;
  if (entryMs != null && Number.isFinite(entryMs)) {
    if (exitMs != null && Number.isFinite(exitMs) && exitMs >= entryMs) {
      holdingMs = exitMs - entryMs;
    } else if (!exitMs && (isEntry || row.positionStatus === 'open')) {
      holdingMs = Math.max(0, Date.now() - entryMs);
    }
  }

  const entryPriceFromLog = parsePrice(entryLog?.description || (isEntry ? row.description : null));
  let exitPrice = isExit
    ? (parsePrice(row.description) || parsePrice(row.title) || row.exitPriceHint || null)
    : null;
  if (exitPrice != null) exitPrice = Number(exitPrice);

  const qty = parseQty(row.description) || parseQty(entryLog?.description);
  const lotSize = row.lotSize ? Number(row.lotSize) : null;
  const leverage = parseLeverage(entryLog?.description || row.description);
  const side = sideFromRow(row);

  const instrumentName =
    row.displayName ||
    row.stockName ||
    row.cryptoName ||
    row.intlName ||
    row.usStockName ||
    parseInstrumentFromDesc(row.description) ||
    parseInstrumentFromDesc(entryLog?.description) ||
    parseInstrumentFromDesc(row.title) ||
    row.title ||
    '—';

  const seg = segmentFromRow(row);
  const shareSegments = new Set(['stock', 'us_stock']);
  const units =
    qty != null
      ? qty * (lotSize && !shareSegments.has(seg) ? lotSize : 1)
      : null;
  const turnover =
    exitPrice != null && units != null
      ? exitPrice * units
      : entryPriceFromLog != null && units != null
      ? entryPriceFromLog * units
      : null;

  // Closed exits on reused position rows must not use live sp.avg_price (stale after reopen).
  let entryPrice = null;
  if (!isExit && row.positionEntryPrice != null) {
    entryPrice = Number(row.positionEntryPrice);
  } else if (entryPriceFromLog != null) {
    entryPrice = entryPriceFromLog;
  } else if (!isExit && row.positionEntryPrice != null) {
    entryPrice = Number(row.positionEntryPrice);
  }

  if (
    isExit
    && exitPrice != null
    && entryPrice != null
    && Number.isFinite(exitPrice)
    && Number.isFinite(entryPrice)
    && entryPrice > 0
    && (
      (entryPrice < 5000 && exitPrice > Math.max(entryPrice * 25, 10000))
      || (exitPrice > entryPrice * 50 && exitPrice > 5000)
    )
  ) {
    exitPrice = null;
  }

  // Prefer wallet-booked / description P&L for exits.
  // Price×qty using last add price is wrong for multi-lot averaged positions
  // (e.g. buy@695 + add@640 closed@615.55 → booked -31170, not last-entry math).
  let pnl = null;
  const bookedPnl =
    parseBookedPnl(row.description || row.title || '')
    ?? parseRealizedPnl(row.description || '');

  const applyBookedPnl = (value) => {
    pnl = Number(value);
    if (exitPrice != null && units != null) {
      const weightedEntry = deriveEntryFromPnl(exitPrice, pnl, units, side);
      if (weightedEntry != null) entryPrice = weightedEntry;
    }
  };

  if (isExit && bookedPnl != null && Number.isFinite(bookedPnl)) {
    applyBookedPnl(bookedPnl);
  } else if (isExit && WALLET_PNL_EXIT_TYPES.has(row.type) && row.amount != null && Number.isFinite(Number(row.amount))) {
    applyBookedPnl(row.amount);
  } else if (
    isExit
    && (row.type === 'option_close' || row.type === 'crypto_close' || row.type === 'intl_close'
      || row.type === 'portfolio_square_off' || row.type === 'intraday_square_off')
    && row.amount != null
    && Number.isFinite(Number(row.amount))
  ) {
    applyBookedPnl(row.amount);
  } else if (isExit && (row.type === 'portfolio_square_off' || row.type === 'intraday_square_off')) {
    const mtm =
      bookedPnl
      ?? parseMtmFromSquareOff(row.description || row.title || '')
      ?? (row.amount != null ? Number(row.amount) : null);
    if (mtm != null && Number.isFinite(mtm)) pnl = mtm;
  } else if (
    isExit
    && entryPrice != null
    && exitPrice != null
    && units != null
    && Number.isFinite(entryPrice)
    && Number.isFinite(exitPrice)
    && Number.isFinite(units)
  ) {
    pnl = side === 'SELL'
      ? (entryPrice - exitPrice) * units
      : (exitPrice - entryPrice) * units;
    pnl = Math.round(pnl * 100) / 100;
  } else if (
    isExit
    && entryPrice != null
    && units != null
    && Number.isFinite(entryPrice)
    && Number.isFinite(units)
    && /expired|was removed|no mark price/i.test(String(row.description || row.title || ''))
  ) {
    // Expiry/removal with no reliable premium → treat exit as 0 for display.
    pnl = side === 'SELL'
      ? Math.round(entryPrice * units * 100) / 100
      : Math.round(-entryPrice * units * 100) / 100;
    exitPrice = 0;
  } else if (isExit && row.amount != null && Number.isFinite(Number(row.amount))) {
    pnl = Number(row.amount);
  }

  // Square-off / liquidation rows often omit "@ price" — recover exit mark.
  if (isExit && (exitPrice == null || !Number.isFinite(exitPrice)) && pnl != null) {
    const derived = deriveExitFromPnl(entryPrice, pnl, units, side);
    if (derived != null) exitPrice = derived;
  }

  // Recompute turnover once exit is known.
  const turnoverFinal =
    exitPrice != null && units != null
      ? exitPrice * units
      : turnover;

  let marginUsed = Number(row.positionMarginUsed);
  if (!(marginUsed > 0)) {
    marginUsed = parseMarginReleased(row.description) ?? parseMargin(entryLog?.description || row.description);
  }
  if (!(marginUsed > 0) && entryLog?.amount != null) {
    const entryAmt = Number(entryLog.amount);
    if (Number.isFinite(entryAmt) && entryAmt < 0) {
      marginUsed = Math.abs(entryAmt);
    }
  }

  // One row per trade: open = still-open entry log; closed = exit log.
  // Closed entry duplicates (status "entry") confuse admins — skip them.
  if (isEntry && !isExit) {
    if (row.positionStatus !== 'open') return null;
  } else if (!isExit) {
    // Unknown log type — skip rather than show empty exit/status noise.
    return null;
  }

  const status = isExit ? 'closed' : 'open';

  let holdingLabel = formatDuration(holdingMs);
  if (holdingLabel !== '—' && status === 'open') {
    holdingLabel = `${holdingLabel} (open)`;
  }

  const closeReasonInfo = status === 'closed'
    ? inferCloseReason(row, { isExit: true })
    : null;

  return {
    id: `log-${row.id}`,
    status,
    closeReason: closeReasonInfo?.code ?? null,
    closeReasonLabel: closeReasonInfo?.label ?? null,
    exitLogId: isExit ? row.id : null,
    entryLogId: entryLog?.id ?? (isEntry ? row.id : null),
    positionId: POSITION_REF_TYPES.has(row.refType) ? row.refId : null,
    refType: row.refType,
    userId: row.userId,
    userName: row.userName,
    userEmail: row.userEmail,
    clientId: row.clientId,
    segment: seg,
    instrumentName,
    side,
    productType: row.productType || row.stockProductType || 'intraday',
    quantity: qty,
    lotSize,
    entryPrice,
    exitPrice,
    liveMark: false,
    entryTime,
    exitTime,
    pnl,
    marginUsed,
    leverage,
    turnover: turnoverFinal,
    amountUsed: marginUsed ?? turnoverFinal,
    holdingMs,
    holdingLabel,
    entryType: entryLog?.type ?? (isEntry ? row.type : null),
    exitType: isExit ? row.type : null,
    entryTitle: entryLog?.title ?? (isEntry ? row.title : null),
    exitTitle: isExit ? row.title : null,
    entryDescription: entryLog?.description ?? (isEntry ? row.description : null),
    exitDescription: isExit ? row.description : null,
    logTime: row.createdAt,
  };
}

/** Normalize instrument name for dedupe matching. */
function normInstrumentName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

/** True when a closed trade row is a liquidation leg (not a manual close). */
function isLiquidationLeg(trade) {
  if (!trade || trade.status !== 'closed') return false;
  if (trade.closeReason === 'liquidation') return true;
  const text = `${trade.exitTitle || ''} ${trade.exitDescription || ''}`.toLowerCase();
  return /portfolio monitor|balance-loss|open loss \d|carry forward monitor|margin liquidation|auto square|squared off/i.test(text);
}

/** Drop duplicate closed-trade rows (square-off summary + per-position exits, etc.). */
export function dedupeAdminTrades(trades) {
  if (!Array.isArray(trades) || trades.length === 0) return trades;

  const closed = trades.filter((t) => t.status === 'closed');
  const closedMs = (t) => {
    const raw = t.exitTime || t.logTime;
    const ms = raw ? new Date(raw).getTime() : NaN;
    return Number.isFinite(ms) ? ms : null;
  };

  const granularClosed = closed.filter((t) => t.exitType !== 'portfolio_square_off' && t.exitType !== 'intraday_square_off');

  const keep = [];
  for (const t of trades) {
    if (t.status !== 'closed' || (t.exitType !== 'portfolio_square_off' && t.exitType !== 'intraday_square_off')) {
      keep.push(t);
      continue;
    }

    const tMs = closedMs(t);
    const hint = normInstrumentName(t.instrumentName);
    const isBulk = isBulkSquareOffRow(t);

    const hasGranularNearby = granularClosed.some((other) => {
      if (other.userId !== t.userId) return false;
      if (!isLiquidationLeg(other)) return false;
      const oMs = closedMs(other);
      if (tMs == null || oMs == null) return false;
      if (Math.abs(oMs - tMs) > 15 * 60 * 1000) return false;
      if (isBulk) return true;
      const otherName = normInstrumentName(other.instrumentName);
      if (!hint || !otherName) return true;
      return hint.includes(otherName) || otherName.includes(hint)
        || hint.split(/[,;]/).some((part) => part.trim() && otherName.includes(part.trim()));
    });

    if (!hasGranularNearby) keep.push(t);
  }

  const seenExit = new Set();
  const out = [];
  for (const t of keep) {
    if (t.status === 'closed' && t.positionId && t.exitLogId) {
      const bucket = Math.floor((closedMs(t) || 0) / 2000);
      const key = `${t.userId}:${t.positionId}:${bucket}`;
      if (seenExit.has(key)) continue;
      seenExit.add(key);
    }
    out.push(t);
  }
  return out;
}

/** Attach live mark to open positions for admin exit column. */
function attachLiveMarks(trades, cryptoSymbolByPositionId = new Map()) {
  if (!Array.isArray(trades) || trades.length === 0) return trades;
  for (const t of trades) {
    if (t.status !== 'open') continue;
    if (t.segment === 'crypto' && t.positionId) {
      const sym = cryptoSymbolByPositionId.get(Number(t.positionId));
      const ltp = sym ? getCryptoLtp(sym) : null;
      if (ltp != null && Number.isFinite(Number(ltp)) && Number(ltp) > 0) {
        t.exitPrice = Math.round(Number(ltp) * 100) / 100;
        t.liveMark = true;
      }
    }
  }
  return trades;
}

/**
 * @param {import('../db/index.js').query} queryFn
 */
export async function fetchAdminTradeHistory(queryFn, filters = {}) {
  const {
    userId = null,
    distributorCode = null,
    search = '',
    status = 'all',
    segment = 'all',
    dateFrom = null,
    dateTo = null,
    page = 1,
    limit = 25,
  } = filters;

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(100, Math.max(1, Number(limit) || 25));
  const offset = (pageNum - 1) * limitNum;

  const placeholders = TRADE_LOG_TYPES.map(() => '?').join(', ');
  let where = `tl.type IN (${placeholders})`;
  const params = [...TRADE_LOG_TYPES];

  if (userId) {
    where += ' AND tl.user_id = ?';
    params.push(userId);
  }

  if (distributorCode) {
    where += ' AND u.distributor_code = ?';
    params.push(String(distributorCode).trim().toUpperCase());
  }

  const fromDate = isValidIsoDate(dateFrom) ? dateFrom : null;
  const toDate = isValidIsoDate(dateTo) ? dateTo : fromDate;
  if (fromDate) {
    // IST calendar day → UTC range
    where += ` AND tl.created_at >= CONVERT_TZ(CONCAT(?, ' 00:00:00'), '+05:30', '+00:00')`;
    params.push(fromDate);
  }
  if (toDate) {
    where += ` AND tl.created_at < CONVERT_TZ(CONCAT(?, ' 00:00:00'), '+05:30', '+00:00') + INTERVAL 1 DAY`;
    params.push(toDate);
  }

  const term = String(search || '').trim();
  if (term) {
    const like = `%${term}%`;
    where += ` AND (tl.title LIKE ? OR tl.description LIKE ? OR u.name LIKE ? OR u.email LIKE ?
      OR u.client_id LIKE ? OR CAST(u.id AS CHAR) LIKE ?
      OR op.display_name LIKE ? OR i.name LIKE ?
      OR cp.display_name LIKE ? OR ip.display_name LIKE ? OR usi.name LIKE ?)`;
    params.push(like, like, like, like, like, like, like, like, like, like, like);
  }

  const exitSql = `(
      tl.type IN ('option_close', 'portfolio_square_off', 'intraday_square_off', 'crypto_close', 'intl_close', 'us_stock_sell')
      OR (tl.type = 'stock_sell' AND (tl.title LIKE '%Profit%' OR tl.title LIKE '%Loss%' OR tl.title LIKE '%cover%'))
      OR (tl.type = 'stock_buy' AND tl.title LIKE '%cover%')
      OR (tl.type = 'option_gtt_exec' AND (tl.title LIKE '%Profit%' OR tl.title LIKE '%Loss%' OR tl.title LIKE '%Stop%'))
    )`;
  const openEntrySql = `(
      (
        tl.type IN ('stock_buy', 'option_buy', 'option_sell', 'us_stock_buy', 'crypto_buy', 'crypto_sell', 'intl_buy', 'intl_sell')
        OR (tl.type = 'stock_sell' AND tl.title LIKE '%short%')
        OR (tl.type = 'option_gtt_exec' AND tl.title NOT LIKE '%Profit%' AND tl.title NOT LIKE '%Loss%' AND tl.title NOT LIKE '%Stop%')
      )
      AND (tl.title NOT LIKE '%cover%')
      AND (
        (op.status = 'open') OR (sp.status = 'open') OR (usp.status = 'open')
        OR (cp.status = 'open') OR (ip.status = 'open')
      )
    )`;

  if (status === 'closed') {
    where += ` AND ${exitSql}`;
  } else if (status === 'open') {
    where += ` AND ${openEntrySql}`;
  } else {
    // Default "all": closed exits + currently open entries only (no stale "entry" rows).
    where += ` AND (${exitSql} OR ${openEntrySql})`;
  }

  if (segment === 'stock') {
    where += ` AND tl.ref_type = 'stock_position'`;
  } else if (segment === 'option') {
    where += ` AND tl.ref_type = 'option_position' AND (oi.is_mcx = 0 OR oi.is_mcx IS NULL) AND (oi.is_future = 0 OR oi.is_future IS NULL)`;
  } else if (segment === 'mcx') {
    where += ` AND tl.ref_type = 'option_position' AND oi.is_mcx = 1`;
  } else if (segment === 'future') {
    where += ` AND tl.ref_type = 'option_position' AND oi.is_future = 1`;
  } else if (segment === 'crypto') {
    where += ` AND tl.ref_type = 'crypto_position'`;
  } else if (segment === 'us_stock') {
    where += ` AND tl.ref_type = 'us_stock_position'`;
  } else if (segment === 'forex' || segment === 'comex' || segment === 'indices') {
    where += ` AND tl.ref_type = 'international_position' AND ip.market = ?`;
    params.push(segment);
  }

  const joins = `
       FROM transaction_log tl
       JOIN users u ON u.id = tl.user_id
       LEFT JOIN option_positions op ON tl.ref_type = 'option_position' AND tl.ref_id = op.id
       LEFT JOIN option_instruments oi ON op.option_instrument_id = oi.id
       LEFT JOIN stock_positions sp ON tl.ref_type = 'stock_position' AND tl.ref_id = sp.id
       LEFT JOIN instruments i ON sp.instrument_id = i.id
       LEFT JOIN crypto_positions cp ON tl.ref_type = 'crypto_position' AND tl.ref_id = cp.id
       LEFT JOIN international_positions ip ON tl.ref_type = 'international_position' AND tl.ref_id = ip.id
       LEFT JOIN us_stock_positions usp ON tl.ref_type = 'us_stock_position' AND tl.ref_id = usp.id
       LEFT JOIN us_stocks_instruments usi ON usp.us_stock_instrument_id = usi.id`;

  const [countRows, logRows] = await Promise.all([
    queryFn(
      `SELECT COUNT(*) AS total
       ${joins}
       WHERE ${where}`,
      params
    ),
    queryFn(
      `SELECT tl.id, tl.user_id AS userId, tl.type, tl.title, tl.description, tl.amount,
              tl.ref_type AS refType, tl.ref_id AS refId, tl.created_at AS createdAt,
              u.name AS userName, u.email AS userEmail, u.client_id AS clientId,
              op.display_name AS displayName, op.side AS positionSide, op.lot_size AS lotSize,
              op.avg_price AS positionEntryPrice, op.margin_used AS positionMarginUsed,
              op.product_type AS productType, op.created_at AS positionEntryTime, op.status AS positionStatus,
              sp.quantity AS stockQty, sp.avg_price AS stockEntryPrice, sp.margin_used AS stockMarginUsed,
              sp.side AS stockSide, sp.product_type AS stockProductType, sp.created_at AS stockEntryTime,
              sp.status AS stockStatus,
              i.name AS stockName,
              oi.is_mcx AS isMcx, oi.is_future AS isFuture,
              cp.display_name AS cryptoName, cp.symbol AS cryptoSymbol, cp.side AS cryptoSide, cp.lots AS cryptoLots,
              cp.lot_size AS cryptoLotSize, cp.avg_price AS cryptoEntryPrice,
              cp.margin_used AS cryptoMarginUsed, cp.product_type AS cryptoProductType,
              cp.created_at AS cryptoEntryTime, cp.status AS cryptoStatus,
              ip.display_name AS intlName, ip.side AS intlSide, ip.lots AS intlLots,
              ip.lot_size AS intlLotSize, ip.avg_price AS intlEntryPrice,
              ip.margin_used AS intlMarginUsed, ip.product_type AS intlProductType,
              ip.created_at AS intlEntryTime, ip.status AS intlStatus, ip.market AS intlMarket,
              usi.name AS usStockName, usp.side AS usStockSide, usp.quantity AS usStockQty,
              usp.avg_price AS usStockEntryPrice, usp.margin_used AS usStockMarginUsed,
              usp.product_type AS usStockProductType, usp.created_at AS usStockEntryTime,
              usp.status AS usStockStatus
       ${joins}
       WHERE ${where}
       ORDER BY tl.created_at DESC
       LIMIT ${limitNum} OFFSET ${offset}`,
      params
    ),
  ]);

  const total = Number(countRows?.[0]?.total) || 0;

  const positionEntryCache = new Map();
  const priorCloseSql = `(
       prev.type IN ('option_close', 'crypto_close', 'intl_close', 'portfolio_square_off', 'intraday_square_off')
       OR (prev.type = 'stock_sell' AND (prev.title LIKE '%Profit%' OR prev.title LIKE '%Loss%' OR prev.title LIKE '%cover%'))
       OR prev.type = 'us_stock_sell'
     )`;
  for (const row of logRows || []) {
    if (!POSITION_REF_TYPES.has(row.refType) || row.refId == null) continue;
    const key = `${row.refType}:${row.refId}:${row.id}`;
    const entryPlaceholders = ENTRY_LOG_TYPES.map(() => '?').join(', ');
    // Prefer the latest true entry log at/before this row (avoids reused ref_id history).
    const entryRows = await queryFn(
      `SELECT id, type, title, description, amount, created_at AS createdAt,
              ref_type AS refType, ref_id AS refId
       FROM transaction_log
       WHERE ref_type = ? AND ref_id = ?
         AND type IN (${entryPlaceholders})
         AND created_at <= ?
         AND id <> ?
       ORDER BY created_at DESC, id DESC
       LIMIT 1`,
      [row.refType, row.refId, ...ENTRY_LOG_TYPES, row.createdAt, row.id]
    );
    const firstEntryRows = await queryFn(
      `SELECT id, type, title, description, amount, created_at AS createdAt,
              ref_type AS refType, ref_id AS refId
       FROM transaction_log
       WHERE ref_type = ? AND ref_id = ?
         AND type IN (${entryPlaceholders})
         AND created_at <= ?
         AND id <> ?
         AND created_at > COALESCE(
           (SELECT MAX(prev.created_at) FROM transaction_log prev
            WHERE prev.ref_type = ? AND prev.ref_id = ?
              AND ${priorCloseSql}
              AND prev.created_at < ?),
           '1970-01-01')
       ORDER BY created_at ASC, id ASC
       LIMIT 1`,
      [
        row.refType, row.refId, ...ENTRY_LOG_TYPES, row.createdAt, row.id,
        row.refType, row.refId, row.createdAt,
      ]
    );
    positionEntryCache.set(key, {
      latest: entryRows?.[0] || null,
      first: firstEntryRows?.[0] || entryRows?.[0] || null,
    });
  }

  // Square-off / carry-forward liquidation logs use ref_type=user — recover entry + close @ price from nearby logs.
  const squareExitPriceCache = new Map();
  const squareLotSizeCache = new Map();
  for (const row of logRows || []) {
    if (row.type !== 'portfolio_square_off' && row.type !== 'intraday_square_off') continue;
    const key = `square:${row.id}`;
    const nameMatch =
      String(row.description || '').match(/Closed positions:\s*([^(]+)\s*\(/i) ||
      String(row.title || '').match(/Squared off:\s*([^(]+)\s*\(/i) ||
      String(row.description || '').match(/Closed:\s*([^(]+)\s*\(/i);
    const instrumentHint = nameMatch?.[1]?.trim();
    if (!instrumentHint) {
      positionEntryCache.set(key, null);
      squareExitPriceCache.set(key, null);
      squareLotSizeCache.set(key, null);
      continue;
    }
    const like = `%${instrumentHint}%`;
    const entryRows = await queryFn(
      `SELECT id, type, title, description, amount, created_at AS createdAt,
              ref_type AS refType, ref_id AS refId
       FROM transaction_log
       WHERE user_id = ?
         AND type IN ('stock_buy', 'option_buy', 'option_sell', 'crypto_buy', 'crypto_sell', 'intl_buy', 'intl_sell', 'us_stock_buy')
         AND title NOT LIKE '%cover%'
         AND description LIKE ?
         AND created_at <= ?
       ORDER BY created_at DESC, id DESC
       LIMIT 1`,
      [row.userId, like, row.createdAt]
    ).catch(() => []);
    const entryLog = entryRows?.[0] || null;
    positionEntryCache.set(key, entryLog);
    squareLotSizeCache.set(
      key,
      await resolveLotSizeFromEntryRef(queryFn, entryLog, row.userId, instrumentHint)
    );

    const closeRows = await queryFn(
      `SELECT description
       FROM transaction_log
       WHERE user_id = ?
         AND type IN ('stock_sell', 'stock_buy', 'option_close', 'crypto_close', 'intl_close', 'us_stock_sell', 'option_gtt_exec')
         AND description LIKE ?
         AND description LIKE '%@%'
         AND created_at BETWEEN DATE_SUB(?, INTERVAL 5 MINUTE) AND DATE_ADD(?, INTERVAL 2 MINUTE)
       ORDER BY ABS(TIMESTAMPDIFF(SECOND, created_at, ?)) ASC, id DESC
       LIMIT 1`,
      [row.userId, like, row.createdAt, row.createdAt, row.createdAt]
    ).catch(() => []);
    squareExitPriceCache.set(key, parsePrice(closeRows?.[0]?.description) || null);
  }

  const trades = [];
  const cryptoSymbolByPositionId = new Map();

  for (const row of logRows || []) {
    let entryLog = null;
    if (POSITION_REF_TYPES.has(row.refType)) {
      const key = `${row.refType}:${row.refId}:${row.id}`;
      entryLog = positionEntryCache.get(key) || null;
    } else if (row.type === 'portfolio_square_off' || row.type === 'intraday_square_off') {
      const key = `square:${row.id}`;
      entryLog = positionEntryCache.get(key) || null;
      const hint = squareExitPriceCache.get(key);
      if (hint != null) row.exitPriceHint = hint;
      if (!row.lotSize) {
        const lotHint = squareLotSizeCache.get(key);
        if (lotHint != null) row.lotSize = lotHint;
      }
    }

    if (row.refType === 'stock_position') {
      if (!isExitLog(row)) {
        row.positionEntryPrice = row.stockEntryPrice;
        row.positionMarginUsed = row.stockMarginUsed;
        row.positionEntryTime = row.stockEntryTime;
        row.positionStatus = row.stockStatus;
        row.positionSide = row.stockSide;
        row.productType = row.stockProductType;
      } else {
        // Closed exit — live position row may belong to a later reopen on the same ref_id.
        row.positionSide = row.stockSide;
        row.productType = row.stockProductType;
        const released = parseMarginReleased(row.description);
        if (released != null) row.positionMarginUsed = released;
      }
    } else if (row.refType === 'crypto_position') {
      if (!isExitLog(row)) {
        row.displayName = row.cryptoName;
        row.positionEntryPrice = row.cryptoEntryPrice;
        row.positionMarginUsed = row.cryptoMarginUsed;
        row.positionEntryTime = row.cryptoEntryTime;
        row.positionStatus = row.cryptoStatus;
        row.positionSide = row.cryptoSide;
        row.productType = row.cryptoProductType;
        row.lotSize = row.cryptoLotSize;
      } else {
        row.displayName = row.cryptoName;
        row.positionSide = row.cryptoSide;
        row.productType = row.cryptoProductType;
        row.lotSize = row.cryptoLotSize;
      }
    } else if (row.refType === 'international_position') {
      if (!isExitLog(row)) {
        row.displayName = row.intlName;
        row.positionEntryPrice = row.intlEntryPrice;
        row.positionMarginUsed = row.intlMarginUsed;
        row.positionEntryTime = row.intlEntryTime;
        row.positionStatus = row.intlStatus;
        row.positionSide = row.intlSide;
        row.productType = row.intlProductType;
        row.lotSize = row.intlLotSize;
      } else {
        row.displayName = row.intlName;
        row.positionSide = row.intlSide;
        row.productType = row.intlProductType;
        row.lotSize = row.intlLotSize;
      }
    } else if (row.refType === 'us_stock_position') {
      if (!isExitLog(row)) {
        row.displayName = row.usStockName;
        row.positionEntryPrice = row.usStockEntryPrice;
        row.positionMarginUsed = row.usStockMarginUsed;
        row.positionEntryTime = row.usStockEntryTime;
        row.positionStatus = row.usStockStatus;
        row.positionSide = row.usStockSide;
        row.productType = row.usStockProductType;
      } else {
        row.displayName = row.usStockName;
        row.positionSide = row.usStockSide;
        row.productType = row.usStockProductType;
        const released = parseMarginReleased(row.description);
        if (released != null) row.positionMarginUsed = released;
      }
    }

    const trade = buildTradeFromLog(row, entryLog);
    if (trade) {
      if (trade.segment === 'crypto' && trade.positionId && row.cryptoSymbol) {
        cryptoSymbolByPositionId.set(Number(trade.positionId), row.cryptoSymbol);
      }
      trades.push(trade);
    }
  }

  attachLiveMarks(trades, cryptoSymbolByPositionId);
  const dedupedTrades = dedupeAdminTrades(trades);
  const summaryTrades = userId ? dedupedTrades : trades;

  let usersWhere = `tl.type IN (${placeholders})`;
  const usersParams = [...TRADE_LOG_TYPES];
  if (distributorCode) {
    usersWhere += ' AND u.distributor_code = ?';
    usersParams.push(String(distributorCode).trim().toUpperCase());
  }
  if (fromDate) {
    usersWhere += ` AND tl.created_at >= CONVERT_TZ(CONCAT(?, ' 00:00:00'), '+05:30', '+00:00')`;
    usersParams.push(fromDate);
  }
  if (toDate) {
    usersWhere += ` AND tl.created_at < CONVERT_TZ(CONCAT(?, ' 00:00:00'), '+05:30', '+00:00') + INTERVAL 1 DAY`;
    usersParams.push(toDate);
  }

  const usersWithTrades = await queryFn(
    `SELECT DISTINCT tl.user_id AS userId, u.name AS userName, u.email AS userEmail, u.client_id AS clientId
     FROM transaction_log tl
     JOIN users u ON u.id = tl.user_id
     WHERE ${usersWhere}
     ORDER BY u.name`,
    usersParams
  );

  const summary = {
    totalTrades: total,
    closedCount: summaryTrades.filter((t) => t.status === 'closed').length,
    openCount: summaryTrades.filter((t) => t.status === 'open').length,
    totalPnl: Math.round(
      summaryTrades.filter((t) => t.pnl != null).reduce((s, t) => s + Number(t.pnl), 0) * 100
    ) / 100,
  };

  return {
    trades: dedupedTrades,
    usersWithTrades: usersWithTrades || [],
    summary,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
    },
  };
}

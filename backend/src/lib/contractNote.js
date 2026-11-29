import { query } from '../db/index.js';
import {
  calculateOptionTransactionCharges,
  calculateOptionExitCharges,
  calculateStockTransactionCharges,
} from './tradingTaxes.js';

const CONTRACT_NOTE_TYPES = [
  'stock_buy',
  'stock_sell',
  'option_buy',
  'option_sell',
  'option_close',
  'option_gtt_exec',
  'portfolio_square_off',
];

function parsePrice(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const m = desc.match(/@ ₹(\d+\.?\d*)/);
  return m ? Number(m[1]) : null;
}

function parseQty(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const lot = desc.match(/(\d+)\s+lot\(s\)/i);
  if (lot) return Number(lot[1]);
  const share = desc.match(/(\d+)\s+share\(s\)/i);
  if (share) return Number(share[1]);
  return null;
}

function isOptionExitType(type, title, description) {
  if (type === 'option_close' || type === 'portfolio_square_off') return true;
  if (type === 'option_gtt_exec') {
    const t = String(title || '').toLowerCase();
    return t.includes('profit') || t.includes('loss') || t.includes('stop');
  }
  if (type === 'stock_sell') return true;
  return false;
}

function optionEntrySide(type, description) {
  if (type === 'option_sell' || /short/i.test(description || '')) return 'sell';
  return 'buy';
}

async function computeLineCharges(row, userId) {
  const type = row.type;
  const desc = row.description || '';
  const qty = parseQty(desc) || 1;
  const price = parsePrice(desc) || 0;

  if (type === 'stock_buy' || type === 'stock_sell') {
    const turnover = price * qty;
    const side = type === 'stock_buy' ? 'buy' : 'sell';
    const charges = await calculateStockTransactionCharges(turnover, side, { userId, segment: 'stocks' });
    return {
      brokerage: charges.brokerage,
      taxes: charges.otherTaxes,
      turnover,
    };
  }

  const lotSize = Number(row.lotSize) || 1;
  const turnover = price * qty * lotSize;
  const segment = row.isMcx ? 'mcx' : row.isFuture ? 'futures' : 'options';

  if (isOptionExitType(type, row.title, desc)) {
    const positionSide = row.positionSide === 'SELL' ? 'SELL' : 'BUY';
    const charges = await calculateOptionExitCharges(turnover, positionSide, { userId, segment });
    return {
      brokerage: charges.brokerage,
      taxes: charges.otherTaxes,
      turnover,
    };
  }

  const charges = await calculateOptionTransactionCharges(
    turnover,
    optionEntrySide(type, desc),
    { userId, segment }
  );
  return {
    brokerage: charges.brokerage,
    taxes: charges.otherTaxes,
    turnover,
  };
}

function normalizeDateInput(raw, fallback) {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return fallback;
}

export async function buildContractNote(userId, fromDate, toDate) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const from = normalizeDateInput(fromDate, today);
  const to = normalizeDateInput(toDate, today);
  const fromFinal = from <= to ? from : to;
  const toFinal = from <= to ? to : from;

  const placeholders = CONTRACT_NOTE_TYPES.map(() => '?').join(', ');
  const rows = await query(
    `SELECT tl.id, tl.type, tl.title, tl.description, tl.amount, tl.created_at AS createdAt,
            op.lot_size AS lotSize, op.side AS positionSide, op.display_name AS displayName,
            oi.is_mcx AS isMcx, oi.is_future AS isFuture
     FROM transaction_log tl
     LEFT JOIN option_positions op ON tl.ref_type = 'option_position' AND tl.ref_id = op.id
     LEFT JOIN option_instruments oi ON op.option_instrument_id = oi.id
     WHERE tl.user_id = ?
       AND tl.type IN (${placeholders})
       AND DATE(tl.created_at) BETWEEN ? AND ?
     ORDER BY tl.created_at DESC`,
    [userId, ...CONTRACT_NOTE_TYPES, fromFinal, toFinal]
  );

  let totalBrokerage = 0;
  let totalTaxes = 0;
  const lines = [];

  for (const r of rows || []) {
    const charges = await computeLineCharges(r, userId);
    totalBrokerage += charges.brokerage;
    totalTaxes += charges.taxes;
    lines.push({
      id: r.id,
      type: r.type,
      title: r.title,
      description: r.description,
      amount: r.amount != null ? Number(r.amount) : null,
      createdAt: r.createdAt,
      displayName: r.displayName || null,
      brokerage: charges.brokerage,
      taxes: charges.taxes,
      turnover: charges.turnover,
    });
  }

  return {
    from: fromFinal,
    to: toFinal,
    totalBrokerage: Math.round(totalBrokerage * 100) / 100,
    totalTaxes: Math.round(totalTaxes * 100) / 100,
    totalCharges: Math.round((totalBrokerage + totalTaxes) * 100) / 100,
    count: lines.length,
    lines,
  };
}

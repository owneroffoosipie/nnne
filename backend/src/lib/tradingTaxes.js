import { query } from '../db/index.js';
import { computeBrokerageAmount } from './brokerage.js';
import {
  applyDistributorBrokerage,
  getDistributorForUser,
} from './distributorEarnings.js';
import { accrueDistributorBrokerageShare } from './distributorPayout.js';

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

/** Long close = sell; short close = buy */
export function exitSideForPosition(positionSide) {
  return positionSide === 'BUY' ? 'sell' : 'buy';
}

async function getBrokerageAmount(userId = null, segment = 'options', turnover = 0) {
  try {
    return await computeBrokerageAmount(userId, segment, turnover);
  } catch (err) {
    // Crypto / forex / etc. are not brokerage segments — use stocks flat/override.
    if (err?.status === 400) {
      return computeBrokerageAmount(userId, 'stocks', turnover);
    }
    throw err;
  }
}

export async function listTradingTaxes() {
  let rows;
  try {
    rows = await query(
      `SELECT id, code, name, rate_percent AS ratePercent, basis, side, enabled, sort_order AS sortOrder
       FROM trading_taxes
       ORDER BY sort_order ASC, id ASC`
    );
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE') return [];
    throw err;
  }
  return (rows || []).map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    ratePercent: Number(r.ratePercent) || 0,
    basis: r.basis,
    side: r.side,
    enabled: !!r.enabled,
    sortOrder: Number(r.sortOrder) || 0,
  }));
}

/**
 * Order/exit charges: brokerage only (incl. per-user override + distributor extra/share).
 * Statutory taxes (STT, stamp, exchange, SEBI, GST) are not charged.
 * transactionSide: 'buy' | 'sell' (order side or exit side) — kept for API compatibility.
 */
export async function calculateOptionTransactionCharges(turnover, transactionSide, opts = {}) {
  const userId = opts.userId ?? null;
  const segment = opts.segment ?? 'options';
  const baseBrokerage = await getBrokerageAmount(userId, segment, turnover);

  let distributorEarning = 0;
  let distributorId = null;
  let brokerageMode = 'none';
  let brokerage = baseBrokerage;

  if (userId) {
    try {
      const distributor = await getDistributorForUser(userId, query);
      const applied = applyDistributorBrokerage(baseBrokerage, distributor);
      brokerage = applied.brokerage;
      distributorEarning = applied.distributorEarning;
      distributorId = applied.distributorId;
      brokerageMode = applied.brokerageMode;
    } catch (err) {
      if (err?.code !== 'ER_NO_SUCH_TABLE' && err?.code !== 'ER_BAD_FIELD_ERROR') throw err;
    }
  }

  return {
    total: round2(brokerage),
    brokerage: round2(brokerage),
    otherTaxes: 0,
    distributorEarning: round2(distributorEarning),
    distributorId,
    brokerageMode,
    segment,
    breakdown: {
      brokerage: round2(brokerage),
      baseBrokerage: round2(baseBrokerage),
      distributorEarning: round2(distributorEarning),
      segment,
      turnoverLevies: 0,
      exchange: 0,
      sebi: 0,
      gst: 0,
    },
  };
}

export async function calculateOptionExitCharges(turnover, positionSide, opts = {}) {
  return calculateOptionTransactionCharges(turnover, exitSideForPosition(positionSide), opts);
}

/** Stock order/exit charges (brokerage only). */
export async function calculateStockTransactionCharges(turnover, transactionSide, opts = {}) {
  const segment = opts.segment ?? 'stocks';
  return calculateOptionTransactionCharges(turnover, transactionSide, { ...opts, segment });
}

function chargeAmount(charges) {
  const raw = charges != null && typeof charges === 'object' ? charges.total : charges;
  return round2(Number(raw) || 0);
}

/** Accrue brokerage share to distributor locked balance (no instant wallet credit). */
export async function creditDistributorFromCharges(conn, userId, charges, { paper = false } = {}) {
  if (paper || !charges || typeof charges !== 'object') return null;
  const baseBrokerage = Number(charges.breakdown?.baseBrokerage ?? charges.brokerage) || 0;
  if (baseBrokerage <= 0) return null;
  const segment = charges.segment ?? charges.breakdown?.segment ?? null;
  try {
    return await accrueDistributorBrokerageShare(conn, userId, baseBrokerage, { segment });
  } catch (err) {
    if (err?.code !== 'ER_NO_SUCH_TABLE' && err?.code !== 'ER_BAD_FIELD_ERROR') throw err;
    return null;
  }
}

/** Deduct order/exit charges from the user's trading wallet; credit distributor if applicable. */
export async function deductTradeCharges(conn, userId, charges, { paper = false, wallet = 'main' } = {}) {
  const amt = chargeAmount(charges);
  if (amt > 0) {
    const col = wallet === 'options' && !paper ? 'options_balance' : 'main_wallet_balance';
    await conn.execute(`UPDATE users SET ${col} = ${col} - ? WHERE id = ?`, [amt, userId]);
  }
  await creditDistributorFromCharges(conn, userId, charges, { paper });
}

export async function deductOptionExitCharges(conn, userId, charges, { paper = false } = {}) {
  return deductTradeCharges(conn, userId, charges, { paper, wallet: 'options' });
}

export async function replaceTradingTaxes(taxesInput) {
  const list = Array.isArray(taxesInput) ? taxesInput : [];
  await query('DELETE FROM trading_taxes');
  let order = 0;
  for (const raw of list) {
    const name = String(raw.name || '').trim();
    const code = String(raw.code || '').trim().toLowerCase().replace(/\s+/g, '_') || `tax_${order + 1}`;
    if (!name) continue;
    const ratePercent = Number(raw.ratePercent ?? raw.rate_percent);
    if (!Number.isFinite(ratePercent) || ratePercent < 0) continue;
    const basis = raw.basis === 'taxable_charges' ? 'taxable_charges' : 'turnover';
    const side = ['sell', 'buy', 'both'].includes(raw.side) ? raw.side : 'both';
    const enabled = raw.enabled === false || raw.enabled === 0 ? 0 : 1;
    order += 1;
    await query(
      `INSERT INTO trading_taxes (code, name, rate_percent, basis, side, enabled, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [code, name, ratePercent, basis, side, enabled, order]
    );
  }
  return listTradingTaxes();
}

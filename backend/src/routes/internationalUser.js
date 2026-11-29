import { Router } from 'express';
import { getConnection } from '../db/index.js';
import {
  closeInternationalPosition,
  executeMarketBuy,
  executeMarketSell,
  getMarketInstrument,
  getInternationalSpreadPrice,
  segmentForMarket,
} from '../lib/internationalPosition.js';
import { getCryptoSpreadPrice } from '../cryptoTickEngine.js';
import { computeBuyMarginRequirement } from '../lib/leverage.js';
import { enrichMarginPreview } from '../lib/bonusWallet.js';
import { resolveMarketLotSize } from '../lib/marketLotSize.js';
import { calculateOptionTransactionCharges } from '../lib/tradingTaxes.js';
import { toLtpToken } from '../lib/internationalSymbol.js';
import { closeOrderSide } from '../lib/spreadQuote.js';
import { scheduleUserIpTrack } from '../lib/userIp.js';
import { assertInstrumentAllowed } from '../lib/instrumentAccess.js';
import {
  placeMarketBuyGtt,
  placeMarketSellGtt,
  placeMarketOpenSellGtt,
  assertGttExitMarketOpen,
  isSupportedMarketGtt,
  normalizeMarketGtt,
} from '../lib/marketGtt.js';
import { requireLimitGttEnabled } from '../lib/limitGttAccess.js';
import { verifyAuthToken } from '../lib/authSessions.js';
import { normalizeMarketKey, checkMarketAccess } from '../lib/marketStatus.js';
import { checkMarketAccessForInstrument } from '../lib/instrumentMarketHours.js';

async function assertMarketGttOpenAllowed(market, instrumentId, action = 'open') {
  const m = normalizeMarketGtt(market);
  if (m === 'stocks') {
    const r = await checkMarketAccess('equity', action);
    return action === 'close'
      ? { ok: r.canClose, message: r.message }
      : { ok: r.canOpen, message: r.message };
  }
  if (m === 'crypto') {
    const r = await checkMarketAccess('crypto', action);
    return action === 'close'
      ? { ok: r.canClose, message: r.message }
      : { ok: r.canOpen, message: r.message };
  }
  const inst = await getMarketInstrument(m, Number(instrumentId));
  if (!inst) return { ok: false, message: 'Invalid instrument' };
  const r = await checkMarketAccessForInstrument(normalizeMarketKey(m), inst, action);
  return action === 'close'
    ? { ok: r.canClose, message: r.message }
    : { ok: r.canOpen, message: r.message };
}

const router = Router();

function requireAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No token provided' });
  verifyAuthToken(token)
    .then((payload) => {
      req.userId = payload.id ?? payload.userId;
      req.impersonation = !!payload.impersonation;
      scheduleUserIpTrack(req);
      next();
    })
    .catch((err) => {
      if (err?.code === 'ACCOUNT_BLOCKED') {
        return res.status(403).json({
          error: err.message || 'Your account has been blocked. Please contact support.',
          code: 'ACCOUNT_BLOCKED',
        });
      }
      if (err?.code === 'SESSION_REVOKED') {
        return res.status(401).json({
          error: 'Logged out because this account signed in on another device',
          code: 'SESSION_REVOKED',
        });
      }
      return res.status(401).json({ error: 'Invalid or expired token' });
    });
}

router.use(requireAuth);

function spreadPrice(market, inst, side) {
  const m = String(market || 'crypto').toLowerCase();
  if (m === 'crypto') {
    return inst?.symbol ? getCryptoSpreadPrice(inst.symbol, inst.spreadDeviation ?? 0, side) : null;
  }
  const token = toLtpToken(m, inst.symbol);
  return getInternationalSpreadPrice(token, inst.spreadDeviation ?? 0, side);
}

router.get('/buy-margin', async (req, res) => {
  try {
    const market = String(req.query.market || 'crypto').toLowerCase();
    const instrumentId = Number(req.query.instrumentId);
    const lots = Number(req.query.lots);
    const price = Number(req.query.price);
    if (!instrumentId || !lots || !price) {
      return res.status(400).json({ error: 'market, instrumentId, lots, price required' });
    }
    const inst = await getMarketInstrument(market, instrumentId);
    if (!inst) return res.status(400).json({ error: 'Invalid instrument' });
    const lotSize = resolveMarketLotSize(market, inst);
    const turnover = lots * lotSize * price;
    const segment = market === 'crypto' ? 'crypto' : segmentForMarket(market);
    const tradeSide = String(req.query.side || 'buy').toLowerCase() === 'sell' ? 'sell' : 'buy';
    const charges = await calculateOptionTransactionCharges(turnover, tradeSide, { userId: req.userId, segment });
    const { marginPortion, leverage, totalRequired } = await computeBuyMarginRequirement({
      grossExposure: turnover,
      segment,
      userId: req.userId,
      charges: charges.total,
      instrument: inst,
    });
    res.json(await enrichMarginPreview(req.userId, {
      turnover,
      lotSize,
      quantity: lots * lotSize,
      leverage,
      marginRequired: marginPortion,
      brokerage: charges.brokerage,
      otherTaxes: charges.otherTaxes ?? 0,
      charges: charges.total,
      totalRequired,
    }));
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to compute margin' });
  }
});

router.post('/buy', async (req, res) => {
  const conn = await getConnection();
  try {
    const { market, instrumentId, lots, price } = req.body || {};
    const m = String(market || 'crypto').toLowerCase();
    const marketKey = normalizeMarketKey(m);
    const inst = await getMarketInstrument(m, Number(instrumentId));
    if (!inst) return res.status(400).json({ error: 'Invalid instrument' });
    const marketCheck = await checkMarketAccessForInstrument(marketKey, inst, 'open');
    if (!marketCheck.canOpen) {
      return res.status(400).json({ error: marketCheck.message || 'Market is closed for new trades.' });
    }
    try {
      await assertInstrumentAllowed(req.userId, m, Number(instrumentId));
    } catch (e) {
      return res.status(e.status || 403).json({ error: e.message, code: e.code });
    }
    const execPrice = spreadPrice(m, inst, 'BUY');
    if (!execPrice) return res.status(400).json({ error: 'Ask price unavailable — wait for live quote' });

    await conn.beginTransaction();
    const result = await executeMarketBuy(conn, {
      userId: req.userId, market: m, instrumentId: Number(instrumentId), lots: Number(lots), price: Number(execPrice),
    });
    await conn.commit();
    res.json({ ok: true, ...result });
  } catch (err) {
    await conn.rollback();
    res.status(err.status || 500).json({ error: err.message || 'Buy failed' });
  } finally {
    conn.release();
  }
});

router.post('/sell', async (req, res) => {
  const conn = await getConnection();
  try {
    const { market, instrumentId, lots, price } = req.body || {};
    const m = String(market || 'crypto').toLowerCase();
    const marketKey = normalizeMarketKey(m);
    const inst = await getMarketInstrument(m, Number(instrumentId));
    if (!inst) return res.status(400).json({ error: 'Invalid instrument' });
    const marketCheck = await checkMarketAccessForInstrument(marketKey, inst, 'open');
    if (!marketCheck.canOpen) {
      return res.status(400).json({ error: marketCheck.message || 'Market is closed for new trades.' });
    }
    try {
      await assertInstrumentAllowed(req.userId, m, Number(instrumentId));
    } catch (e) {
      return res.status(e.status || 403).json({ error: e.message, code: e.code });
    }
    const execPrice = spreadPrice(m, inst, 'SELL');
    if (!execPrice) return res.status(400).json({ error: 'Bid price unavailable — wait for live quote' });

    await conn.beginTransaction();
    const result = await executeMarketSell(conn, {
      userId: req.userId, market: m, instrumentId: Number(instrumentId), lots: Number(lots), price: Number(execPrice),
    });
    await conn.commit();
    res.json({ ok: true, ...result });
  } catch (err) {
    await conn.rollback();
    res.status(err.status || 500).json({ error: err.message || 'Sell failed' });
  } finally {
    conn.release();
  }
});

router.post('/close', async (req, res) => {
  const conn = await getConnection();
  try {
    const { positionId, lots } = req.body || {};
    const [posRows] = await conn.execute(
      `SELECT ip.instrument_token, ip.side, ip.market, ip.instrument_id AS instrumentId
       FROM international_positions ip
       WHERE ip.id = ? AND ip.user_id = ? AND ip.status = 'open'`,
      [positionId, req.userId]
    );
    if (!posRows?.length) {
      return res.status(404).json({ error: 'Position not found or already closed' });
    }
    const pos = posRows[0];
    const marketKey = normalizeMarketKey(pos.market);
    const inst = await getMarketInstrument(pos.market, pos.instrumentId);
    const marketCheck = await checkMarketAccessForInstrument(marketKey, inst, 'close');
    if (!marketCheck.canClose) {
      return res.status(400).json({ error: marketCheck.message || 'Market is closed.' });
    }
    const closeSide = closeOrderSide(pos.side);
    const execPrice = spreadPrice(pos.market, inst, closeSide);
    if (!execPrice) return res.status(400).json({ error: 'Bid/ask price unavailable — wait for live quote' });

    const segment = segmentForMarket(pos.market);
    await conn.beginTransaction();
    const result = await closeInternationalPosition(conn, {
      positionId: Number(positionId),
      userId: req.userId,
      lots: Number(lots),
      price: Number(execPrice),
      segment,
    });
    await conn.commit();
    res.json({ ok: true, ...result });
  } catch (err) {
    await conn.rollback();
    res.status(err.status || 500).json({ error: err.message || 'Close failed' });
  } finally {
    conn.release();
  }
});

/**
 * POST /api/user/market/gtt
 * Limit buy for crypto / forex / comex / indices / stocks / us_stocks.
 */
router.post('/gtt', requireLimitGttEnabled, async (req, res) => {
  try {
    const { market, instrumentId, lots, triggerPrice } = req.body || {};
    const m = normalizeMarketGtt(market || 'crypto');
    if (!isSupportedMarketGtt(m)) {
      return res.status(400).json({ error: 'Unsupported market for limit orders' });
    }
    const marketCheck = await assertMarketGttOpenAllowed(m, Number(instrumentId), 'open');
    if (!marketCheck.ok) {
      return res.status(400).json({ error: marketCheck.message || 'Market is closed for new trades.' });
    }
    try {
      await assertInstrumentAllowed(req.userId, m === 'us_stocks' ? 'us_stocks' : m, Number(instrumentId));
    } catch (e) {
      return res.status(e.status || 403).json({ error: e.message, code: e.code });
    }
    const gttOrder = await placeMarketBuyGtt({
      userId: req.userId,
      market: m,
      instrumentId: Number(instrumentId),
      lots,
      triggerPrice,
    });
    res.status(201).json({ ok: true, gttOrder });
  } catch (err) {
    res.status(err.status || 500).json({
      error: err.message || 'Failed to place limit order',
      code: err.code,
      ask: err.ask,
      available_balance: err.available_balance ?? err.available,
      margin_available: err.margin_available ?? err.available,
      required: err.required,
    });
  }
});

/**
 * POST /api/user/market/gtt/sell-open
 * Limit sell to OPEN a short on crypto / forex / comex / indices / stocks / us_stocks.
 */
router.post('/gtt/sell-open', requireLimitGttEnabled, async (req, res) => {
  try {
    const { market, instrumentId, lots, triggerPrice } = req.body || {};
    const m = normalizeMarketGtt(market || 'crypto');
    if (!isSupportedMarketGtt(m)) {
      return res.status(400).json({ error: 'Unsupported market for limit orders' });
    }
    const marketCheck = await assertMarketGttOpenAllowed(m, Number(instrumentId), 'open');
    if (!marketCheck.ok) {
      return res.status(400).json({ error: marketCheck.message || 'Market is closed for new trades.' });
    }
    try {
      await assertInstrumentAllowed(req.userId, m === 'us_stocks' ? 'us_stocks' : m, Number(instrumentId));
    } catch (e) {
      return res.status(e.status || 403).json({ error: e.message, code: e.code });
    }
    const gttOrder = await placeMarketOpenSellGtt({
      userId: req.userId,
      market: m,
      instrumentId: Number(instrumentId),
      lots,
      triggerPrice,
    });
    res.status(201).json({ ok: true, gttOrder });
  } catch (err) {
    res.status(err.status || 500).json({
      error: err.message || 'Failed to place limit sell',
      code: err.code,
      bid: err.bid,
      available_balance: err.available_balance ?? err.available,
      required: err.required,
    });
  }
});

/**
 * POST /api/user/market/gtt/sell
 * SL / TP exit for long OR short positions.
 */
router.post('/gtt/sell', requireLimitGttEnabled, async (req, res) => {
  try {
    const { market, positionId, lots, triggerPrice, stopLossPrice } = req.body || {};
    const m = normalizeMarketGtt(market || 'crypto');
    if (!isSupportedMarketGtt(m)) {
      return res.status(400).json({ error: 'Unsupported market for SL/TP orders' });
    }
    await assertGttExitMarketOpen(m, req.userId, Number(positionId));
    const gttOrder = await placeMarketSellGtt({
      userId: req.userId,
      market: m,
      positionId: Number(positionId),
      lots,
      triggerPrice,
      stopLossPrice,
    });
    res.status(201).json({ ok: true, gttOrder });
  } catch (err) {
    res.status(err.status || 500).json({
      error: err.message || 'Failed to create SL/TP order',
      bid: err.bid,
      ask: err.ask,
      code: err.code,
      waitSecondsRemaining: err.waitSecondsRemaining,
    });
  }
});

export default router;

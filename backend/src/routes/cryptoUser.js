import { Router } from 'express';
import { getConnection, query } from '../db/index.js';
import {
  executeCryptoBuy,
  executeCryptoSell,
  closeCryptoPosition,
  getCryptoInstrument,
  mapCryptoPositionRow,
} from '../lib/cryptoPosition.js';
import { getCryptoSpreadPrice, parseCryptoToken } from '../cryptoTickEngine.js';
import { closeOrderSide } from '../lib/spreadQuote.js';
import { computeBuyMarginRequirement } from '../lib/leverage.js';
import { enrichMarginPreview } from '../lib/bonusWallet.js';
import { calculateOptionTransactionCharges } from '../lib/tradingTaxes.js';
import { scheduleUserIpTrack } from '../lib/userIp.js';
import { assertInstrumentAllowed } from '../lib/instrumentAccess.js';
import { verifyAuthToken } from '../lib/authSessions.js';
import { checkMarketAccess } from '../lib/marketStatus.js';

const router = Router();

function requireAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No token provided' });
  verifyAuthToken(token)
    .then((payload) => {
      req.userId = payload.id ?? payload.userId;
      req.user = payload;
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

router.get('/positions', async (req, res) => {
  try {
    const rows = await query(
      `SELECT cp.*, ci.tradingview_symbol AS tradingviewSymbol, ci.spread_deviation AS spreadDeviation
       FROM crypto_positions cp
       JOIN crypto_instruments ci ON ci.id = cp.crypto_instrument_id
       WHERE cp.user_id = ? AND cp.status = 'open' AND cp.lots > 0
       ORDER BY cp.updated_at DESC`,
      [req.userId]
    );
    const positions = (rows || []).map((r) => {
      const sym = parseCryptoToken(r.instrument_token) || r.symbol;
      const spread = r.spreadDeviation ?? 0;
      const ltp = sym ? getCryptoSpreadPrice(sym, spread, r.side === 'SELL' ? 'BUY' : 'SELL') : null;
      return mapCryptoPositionRow(r, ltp);
    });
    const totalPnl = positions.reduce((s, p) => s + (p.pnl ?? 0), 0);
    res.json({ positions, totalPnl });
  } catch (err) {
    console.error('[crypto/positions]', err);
    res.status(500).json({ error: 'Failed to fetch crypto positions' });
  }
});

router.get('/buy-margin', async (req, res) => {
  try {
    const cryptoInstrumentId = Number(req.query.cryptoInstrumentId);
    const lots = Number(req.query.lots);
    const price = Number(req.query.price);
    if (!cryptoInstrumentId || !lots || !price) {
      return res.status(400).json({ error: 'cryptoInstrumentId, lots, price required' });
    }
    const inst = await getCryptoInstrument(cryptoInstrumentId);
    if (!inst) return res.status(400).json({ error: 'Invalid instrument' });
    const lotSize = Number(inst.lotSize) || 0.001;
    const turnover = lots * lotSize * price;
    const charges = await calculateOptionTransactionCharges(turnover, 'buy', { userId: req.userId, segment: 'crypto' });
    const { marginPortion, leverage, totalRequired } = await computeBuyMarginRequirement({
      grossExposure: turnover,
      segment: 'crypto',
      userId: req.userId,
      charges: charges.total,
    });
    res.json(await enrichMarginPreview(req.userId, {
      turnover,
      lotSize,
      quantity: lots * lotSize,
      leverage,
      marginRequired: marginPortion,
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
    const marketCheck = await checkMarketAccess('crypto', 'open');
    if (!marketCheck.canOpen) {
      return res.status(400).json({ error: marketCheck.message || 'Crypto trading is unavailable.' });
    }
    const { cryptoInstrumentId, lots, price } = req.body || {};
    const inst = await getCryptoInstrument(Number(cryptoInstrumentId));
    try {
      await assertInstrumentAllowed(req.userId, 'crypto', Number(cryptoInstrumentId));
    } catch (e) {
      return res.status(e.status || 403).json({ error: e.message, code: e.code });
    }
    const sym = inst?.symbol;
    const execPrice = sym ? getCryptoSpreadPrice(sym, inst.spreadDeviation ?? 0, 'BUY') : null;
    if (!execPrice) return res.status(400).json({ error: 'Ask price unavailable — wait for live quote' });

    await conn.beginTransaction();
    const result = await executeCryptoBuy(conn, {
      userId: req.userId,
      cryptoInstrumentId: Number(cryptoInstrumentId),
      lots: Number(lots),
      price: Number(execPrice),
    });
    await conn.commit();
    res.json({ ok: true, ...result });
  } catch (err) {
    await conn.rollback();
    res.status(err.status || 500).json({ error: err.message || 'Buy failed', ...err });
  } finally {
    conn.release();
  }
});

router.post('/sell', async (req, res) => {
  const conn = await getConnection();
  try {
    const marketCheck = await checkMarketAccess('crypto', 'open');
    if (!marketCheck.canOpen) {
      return res.status(400).json({ error: marketCheck.message || 'Crypto trading is unavailable.' });
    }
    const { cryptoInstrumentId, lots, price } = req.body || {};
    const inst = await getCryptoInstrument(Number(cryptoInstrumentId));
    try {
      await assertInstrumentAllowed(req.userId, 'crypto', Number(cryptoInstrumentId));
    } catch (e) {
      return res.status(e.status || 403).json({ error: e.message, code: e.code });
    }
    const sym = inst?.symbol;
    const execPrice = sym ? getCryptoSpreadPrice(sym, inst.spreadDeviation ?? 0, 'SELL') : null;
    if (!execPrice) return res.status(400).json({ error: 'Bid price unavailable — wait for live quote' });

    await conn.beginTransaction();
    const result = await executeCryptoSell(conn, {
      userId: req.userId,
      cryptoInstrumentId: Number(cryptoInstrumentId),
      lots: Number(lots),
      price: Number(execPrice),
    });
    await conn.commit();
    res.json({ ok: true, ...result });
  } catch (err) {
    await conn.rollback();
    res.status(err.status || 500).json({ error: err.message || 'Sell failed', ...err });
  } finally {
    conn.release();
  }
});

router.post('/close', async (req, res) => {
  const conn = await getConnection();
  try {
    const marketCheck = await checkMarketAccess('crypto', 'close');
    if (!marketCheck.canClose) {
      return res.status(400).json({ error: marketCheck.message || 'Crypto trading is unavailable.' });
    }
    const { positionId, lots, price } = req.body || {};
    const [posRows] = await conn.execute(
      `SELECT cp.instrument_token, cp.symbol, cp.side, ci.spread_deviation AS spreadDeviation
       FROM crypto_positions cp
       JOIN crypto_instruments ci ON ci.id = cp.crypto_instrument_id
       WHERE cp.id = ? AND cp.user_id = ? AND cp.status = ?`,
      [positionId, req.userId, 'open']
    );
    if (!posRows?.length) return res.status(404).json({ error: 'Position not found' });
    const sym = parseCryptoToken(posRows[0].instrument_token) || posRows[0].symbol;
    const closeSide = closeOrderSide(posRows[0].side);
    const execPrice = getCryptoSpreadPrice(sym, posRows[0].spreadDeviation ?? 0, closeSide);
    if (!execPrice) return res.status(400).json({ error: 'Bid/ask price unavailable' });

    await conn.beginTransaction();
    const result = await closeCryptoPosition(conn, {
      positionId: Number(positionId),
      userId: req.userId,
      lots: Number(lots),
      price: Number(execPrice),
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

export default router;

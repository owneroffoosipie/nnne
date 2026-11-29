import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { searchMarketInstruments } from '../lib/marketSearch.js';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'change-me-in-production';

function optionalAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return next();
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.userId = payload.userId;
  } catch {
    /* ignore invalid token — search remains unfiltered */
  }
  next();
}

/** GET /api/market/search?q=nifty+24500+pe — unified watchlist search (filtered when logged in) */
router.get('/search', optionalAuth, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) {
      return res.json({ results: [] });
    }
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 150);
    const results = await searchMarketInstruments(q, { limit, userId: req.userId || null });
    res.json({ results });
  } catch (err) {
    console.error('[market/search]', err);
    res.status(500).json({ error: 'Failed to search instruments' });
  }
});

export default router;

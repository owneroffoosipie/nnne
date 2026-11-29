import { Router } from 'express';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { query } from '../db/index.js';
import { requirePermission } from '../lib/adminAuth.js';
import {
  normalizeBinanceSymbol,
  defaultTradingViewSymbol,
  mapCryptoRow,
} from '../lib/binanceSymbol.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, '../../../uploads/crypto');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const JWT_SECRET = process.env.JWT_SECRET || 'change-me-in-production';

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.png';
    cb(null, `crypto-${Date.now()}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Only images allowed'));
    cb(null, true);
  },
});

const router = Router();

const requireAdmin = requirePermission('instruments');

async function getBinanceRestBase() {
  const rows = await query(
    "SELECT `value` FROM app_settings WHERE `key` = 'binance_rest_base_url' LIMIT 1"
  ).catch(() => []);
  const raw = (rows[0]?.value || 'https://api.binance.com').trim().replace(/\/$/, '');
  if (!raw || !/^https?:\/\//i.test(raw)) return 'https://api.binance.com';
  return raw;
}

async function fetchBinanceSymbolInfo(symbol) {
  const base = await getBinanceRestBase();
  const url = `${base}/api/v3/exchangeInfo?symbol=${encodeURIComponent(symbol)}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.msg || `Binance rejected symbol ${symbol}`);
  }
  const info = data?.symbols?.[0];
  if (!info || info.status !== 'TRADING') {
    throw new Error(`Symbol ${symbol} is not trading on Binance`);
  }
  return info;
}

async function isBinanceEnabled() {
  const rows = await query(
    "SELECT `value` FROM app_settings WHERE `key` = 'binance_enabled' LIMIT 1"
  ).catch(() => []);
  return rows[0]?.value === '1' || rows[0]?.value === 1 || rows[0]?.value === true;
}

const SELECT_FIELDS = `
  id, name, symbol, tradingview_symbol AS tradingviewSymbol, logo_url AS logoUrl,
  base_asset AS baseAsset, quote_asset AS quoteAsset,
  price_precision AS pricePrecision, qty_precision AS qtyPrecision,
  min_qty AS minQty, spread_deviation AS spreadDeviation, lot_size AS lotSize, sort_order AS sortOrder, is_active AS isActive,
  created_at AS createdAt, updated_at AS updatedAt
`;

/* ─── GET /api/crypto-instruments — public active list ─────── */
router.get('/', async (req, res) => {
  try {
    const enabled = await isBinanceEnabled();
    if (!enabled) {
      return res.json({ instruments: [], binanceEnabled: false });
    }
    const rows = await query(
      `SELECT ${SELECT_FIELDS} FROM crypto_instruments WHERE is_active = 1 ORDER BY sort_order ASC, name ASC`
    );
    res.json({ instruments: rows.map(mapCryptoRow), binanceEnabled: true });
  } catch (err) {
    console.error('[crypto-instruments] list', err);
    res.status(500).json({ error: 'Failed to fetch crypto instruments' });
  }
});

/* ─── GET /api/crypto-instruments/all — admin full list ──── */
router.get('/all', requireAdmin, async (_req, res) => {
  try {
    const rows = await query(
      `SELECT ${SELECT_FIELDS} FROM crypto_instruments ORDER BY sort_order ASC, name ASC`
    );
    res.json({ instruments: rows.map(mapCryptoRow) });
  } catch (err) {
    console.error('[crypto-instruments] admin list', err);
    res.status(500).json({ error: 'Failed to fetch crypto instruments' });
  }
});

/* ─── GET /api/crypto-instruments/binance-lookup?symbol=BTCUSDT */
router.get('/binance-lookup', requireAdmin, async (req, res) => {
  try {
    const symbol = normalizeBinanceSymbol(req.query.symbol);
    if (!symbol) return res.status(400).json({ error: 'symbol is required' });

    const info = await fetchBinanceSymbolInfo(symbol);

    const lotFilter = (info.filters || []).find((f) => f.filterType === 'LOT_SIZE');
    const priceFilter = (info.filters || []).find((f) => f.filterType === 'PRICE_FILTER');

    res.json({
      symbol: info.symbol,
      baseAsset: info.baseAsset,
      quoteAsset: info.quoteAsset,
      pricePrecision: info.quotePrecision ?? info.baseAssetPrecision ?? 8,
      qtyPrecision: info.baseAssetPrecision ?? 8,
      minQty: lotFilter?.minQty ? Number(lotFilter.minQty) : null,
      tradingviewSymbol: defaultTradingViewSymbol(info.symbol),
      tickSize: priceFilter?.tickSize ?? null,
      stepSize: lotFilter?.stepSize ?? null,
    });
  } catch (err) {
    console.error('[crypto-instruments] binance-lookup', err);
    res.status(400).json({ error: err.message || 'Binance lookup failed' });
  }
});

/* ─── POST /api/crypto-instruments — create (admin) ────────── */
router.post('/', requireAdmin, (req, res) => {
  upload.single('logo')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    try {
      const symbol = normalizeBinanceSymbol(req.body.symbol);
      const name = String(req.body.name || '').trim();
      if (!name) return res.status(400).json({ error: 'Name is required' });
      if (!symbol) return res.status(400).json({ error: 'Binance symbol is required (e.g. BTCUSDT)' });

      const tradingviewSymbol = String(req.body.tradingview_symbol || req.body.tradingviewSymbol || '').trim()
        || defaultTradingViewSymbol(symbol);
      const baseAsset = req.body.base_asset || req.body.baseAsset || null;
      const quoteAsset = req.body.quote_asset || req.body.quoteAsset || null;
      const pricePrecision = req.body.price_precision != null ? parseInt(req.body.price_precision, 10) : null;
      const qtyPrecision = req.body.qty_precision != null ? parseInt(req.body.qty_precision, 10) : null;
      const minQty = req.body.min_qty != null && req.body.min_qty !== '' ? Number(req.body.min_qty) : null;
      const spreadDeviation = req.body.spread_deviation != null || req.body.spreadDeviation != null
        ? Math.max(0, Number(req.body.spread_deviation ?? req.body.spreadDeviation) || 0)
        : 0;
      const sortOrder = parseInt(req.body.sort_order ?? req.body.sortOrder ?? '0', 10) || 0;
      const lotSize = req.body.lot_size != null || req.body.lotSize != null
        ? Number(req.body.lot_size ?? req.body.lotSize)
        : 0.001;

      let logoUrl = req.body.logo_url || null;
      if (req.file) logoUrl = `/uploads/crypto/${req.file.filename}`;

      const result = await query(
        `INSERT INTO crypto_instruments
          (name, symbol, tradingview_symbol, logo_url, base_asset, quote_asset,
           price_precision, qty_precision, min_qty, spread_deviation, lot_size, sort_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          name,
          symbol,
          tradingviewSymbol,
          logoUrl,
          baseAsset,
          quoteAsset,
          Number.isFinite(pricePrecision) ? pricePrecision : 8,
          Number.isFinite(qtyPrecision) ? qtyPrecision : 8,
          Number.isFinite(minQty) ? minQty : null,
          spreadDeviation,
          Number.isFinite(lotSize) && lotSize > 0 ? lotSize : 0.001,
          sortOrder,
        ]
      );
      const rows = await query(`SELECT ${SELECT_FIELDS} FROM crypto_instruments WHERE id = ?`, [result.insertId]);
      res.status(201).json({ instrument: mapCryptoRow(rows[0]) });
    } catch (e) {
      if (e?.code === 'ER_DUP_ENTRY') {
        return res.status(400).json({ error: 'This Binance symbol already exists' });
      }
      console.error('[crypto-instruments] create', e);
      res.status(500).json({ error: e.message || 'Failed to create crypto instrument' });
    }
  });
});

/* ─── PATCH /api/crypto-instruments/:id/toggle ─────────────── */
router.patch('/:id/toggle', requireAdmin, async (req, res) => {
  try {
    await query('UPDATE crypto_instruments SET is_active = NOT is_active WHERE id = ?', [req.params.id]);
    const rows = await query(`SELECT ${SELECT_FIELDS} FROM crypto_instruments WHERE id = ?`, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json({ instrument: mapCryptoRow(rows[0]) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to toggle' });
  }
});

/* ─── PATCH /api/crypto-instruments/:id — update (admin) ─── */
router.patch('/:id', requireAdmin, (req, res) => {
  upload.single('logo')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    try {
      const updates = [];
      const params = [];

      if (req.body.name?.trim()) {
        updates.push('name = ?');
        params.push(req.body.name.trim());
      }
      if (req.body.symbol) {
        const sym = normalizeBinanceSymbol(req.body.symbol);
        if (!sym) return res.status(400).json({ error: 'Invalid symbol' });
        updates.push('symbol = ?');
        params.push(sym);
      }
      if (req.body.tradingview_symbol !== undefined || req.body.tradingviewSymbol !== undefined) {
        const tv = String(req.body.tradingview_symbol ?? req.body.tradingviewSymbol ?? '').trim();
        updates.push('tradingview_symbol = ?');
        params.push(tv || null);
      }
      if (req.body.base_asset !== undefined || req.body.baseAsset !== undefined) {
        updates.push('base_asset = ?');
        params.push(req.body.base_asset ?? req.body.baseAsset ?? null);
      }
      if (req.body.quote_asset !== undefined || req.body.quoteAsset !== undefined) {
        updates.push('quote_asset = ?');
        params.push(req.body.quote_asset ?? req.body.quoteAsset ?? null);
      }
      if (req.body.price_precision !== undefined || req.body.pricePrecision !== undefined) {
        updates.push('price_precision = ?');
        params.push(parseInt(req.body.price_precision ?? req.body.pricePrecision, 10) || 8);
      }
      if (req.body.qty_precision !== undefined || req.body.qtyPrecision !== undefined) {
        updates.push('qty_precision = ?');
        params.push(parseInt(req.body.qty_precision ?? req.body.qtyPrecision, 10) || 8);
      }
      if (req.body.min_qty !== undefined || req.body.minQty !== undefined) {
        const mq = req.body.min_qty ?? req.body.minQty;
        updates.push('min_qty = ?');
        params.push(mq === '' || mq == null ? null : Number(mq));
      }
      if (req.body.spread_deviation !== undefined || req.body.spreadDeviation !== undefined) {
        updates.push('spread_deviation = ?');
        params.push(Math.max(0, Number(req.body.spread_deviation ?? req.body.spreadDeviation) || 0));
      }
      if (req.body.sort_order !== undefined || req.body.sortOrder !== undefined) {
        updates.push('sort_order = ?');
        params.push(parseInt(req.body.sort_order ?? req.body.sortOrder, 10) || 0);
      }
      if (req.body.lot_size !== undefined || req.body.lotSize !== undefined) {
        const ls = Number(req.body.lot_size ?? req.body.lotSize);
        if (Number.isFinite(ls) && ls > 0) {
          updates.push('lot_size = ?');
          params.push(ls);
        }
      }

      if (updates.length === 0) return res.status(400).json({ error: 'Nothing to update' });

      params.push(req.params.id);
      await query(`UPDATE crypto_instruments SET ${updates.join(', ')} WHERE id = ?`, params);
      const rows = await query(`SELECT ${SELECT_FIELDS} FROM crypto_instruments WHERE id = ?`, [req.params.id]);
      if (!rows[0]) return res.status(404).json({ error: 'Not found' });
      res.json({ instrument: mapCryptoRow(rows[0]) });
    } catch (e) {
      if (e?.code === 'ER_DUP_ENTRY') {
        return res.status(400).json({ error: 'This Binance symbol already exists' });
      }
      res.status(500).json({ error: e.message || 'Failed to update' });
    }
  });
});

/* ─── DELETE /api/crypto-instruments/:id ───────────────────── */
router.delete('/:id', requireAdmin, async (req, res) => {
  try {
    await query('DELETE FROM crypto_instruments WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete' });
  }
});

export default router;

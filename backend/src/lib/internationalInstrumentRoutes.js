import { Router } from 'express';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { query } from '../db/index.js';
import { requirePermission } from './adminAuth.js';
import {
  normalizeInternationalSymbol,
  mapInternationalRow,
  defaultTradingViewSymbol,
} from './internationalSymbol.js';
import { parseInstrumentHoursBody } from './instrumentMarketHours.js';

const JWT_SECRET = process.env.JWT_SECRET || 'change-me-in-production';

const requireAdmin = requirePermission('instruments');

export function createInternationalInstrumentRouter({
  market,
  table,
  uploadSubdir,
  isEnabled,
  enabledFlagKey,
}) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const UPLOADS_DIR = path.resolve(__dirname, `../../../uploads/${uploadSubdir}`);
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.png';
      cb(null, `${market}-${Date.now()}${ext}`);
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
  const SELECT_FIELDS = `
    id, name, symbol, tradingview_symbol AS tradingviewSymbol, logo_url AS logoUrl,
    lot_size AS lotSize, price_precision AS pricePrecision,
    min_lots AS minLots, spread_deviation AS spreadDeviation,
    use_custom_hours AS useCustomHours, market_start AS marketStart,
    market_end AS marketEnd, new_trade_cutoff AS newTradeCutoff,
    sort_order AS sortOrder, is_active AS isActive,
    created_at AS createdAt, updated_at AS updatedAt
  `;

  function appendHoursUpdates(body, updates, params) {
    const hours = parseInstrumentHoursBody(body);
    if (hours == null) return;
    updates.push('use_custom_hours = ?');
    params.push(hours.useCustomHours ? 1 : 0);
    updates.push('market_start = ?');
    params.push(hours.useCustomHours ? hours.marketStart : null);
    updates.push('market_end = ?');
    params.push(hours.useCustomHours ? hours.marketEnd : null);
    updates.push('new_trade_cutoff = ?');
    params.push(hours.useCustomHours ? hours.newTradeCutoff : null);
  }

  router.get('/', async (_req, res) => {
    try {
      const enabled = await isEnabled();
      if (!enabled) {
        return res.json({ instruments: [], [enabledFlagKey]: false });
      }
      const rows = await query(
        `SELECT ${SELECT_FIELDS} FROM ${table} WHERE is_active = 1 ORDER BY sort_order ASC, name ASC`
      );
      res.json({
        instruments: rows.map((r) => mapInternationalRow(r, market)),
        [enabledFlagKey]: true,
      });
    } catch (err) {
      console.error(`[${market}-instruments] list`, err);
      res.status(500).json({ error: `Failed to fetch ${market} instruments` });
    }
  });

  router.get('/all', requireAdmin, async (_req, res) => {
    try {
      const rows = await query(
        `SELECT ${SELECT_FIELDS} FROM ${table} ORDER BY sort_order ASC, name ASC`
      );
      res.json({ instruments: rows.map((r) => mapInternationalRow(r, market)) });
    } catch (err) {
      console.error(`[${market}-instruments] admin list`, err);
      res.status(500).json({ error: `Failed to fetch ${market} instruments` });
    }
  });

  router.post('/', requireAdmin, (req, res) => {
    upload.single('logo')(req, res, async (err) => {
      if (err) return res.status(400).json({ error: err.message });
      try {
        const symbol = normalizeInternationalSymbol(req.body.symbol);
        const name = String(req.body.name || '').trim();
        if (!name) return res.status(400).json({ error: 'Name is required' });
        if (!symbol) return res.status(400).json({ error: 'Symbol is required (e.g. EUR/USD)' });

        const tradingviewSymbol = String(req.body.tradingview_symbol || req.body.tradingviewSymbol || '').trim()
          || defaultTradingViewSymbol(market, symbol);
        const sortOrder = parseInt(req.body.sort_order ?? req.body.sortOrder ?? '0', 10) || 0;
        const lotSize = Number(req.body.lot_size ?? req.body.lotSize ?? (market === 'forex' ? 1000 : 1));
        const pricePrecision = parseInt(req.body.price_precision ?? req.body.pricePrecision ?? (market === 'forex' ? 5 : 2), 10) || 5;
        const minLots = Number(req.body.min_lots ?? req.body.minLots ?? 1);
        const defaultSpread = market === 'stocks' ? 0.5 : 0;
        const spreadDeviation = Math.max(0, Number(req.body.spread_deviation ?? req.body.spreadDeviation ?? defaultSpread) || 0);
        const hours = parseInstrumentHoursBody(req.body);

        let logoUrl = req.body.logo_url || null;
        if (req.file) logoUrl = `/uploads/${uploadSubdir}/${req.file.filename}`;

        const result = await query(
          `INSERT INTO ${table}
            (name, symbol, tradingview_symbol, logo_url, lot_size, price_precision, min_lots, spread_deviation,
             use_custom_hours, market_start, market_end, new_trade_cutoff, sort_order, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
          [
            name, symbol, tradingviewSymbol, logoUrl, lotSize, pricePrecision,
            minLots > 0 ? minLots : 1, spreadDeviation,
            hours?.useCustomHours ? 1 : 0,
            hours?.useCustomHours ? hours.marketStart : null,
            hours?.useCustomHours ? hours.marketEnd : null,
            hours?.useCustomHours ? hours.newTradeCutoff : null,
            sortOrder,
          ]
        );
        const rows = await query(`SELECT ${SELECT_FIELDS} FROM ${table} WHERE id = ?`, [result.insertId]);
        res.status(201).json({ instrument: mapInternationalRow(rows[0], market) });
      } catch (e) {
        if (e?.code === 'ER_DUP_ENTRY') {
          return res.status(400).json({ error: 'This symbol already exists' });
        }
        console.error(`[${market}-instruments] create`, e);
        res.status(500).json({ error: e.message || 'Failed to create instrument' });
      }
    });
  });

  router.patch('/:id/toggle', requireAdmin, async (req, res) => {
    try {
      await query(`UPDATE ${table} SET is_active = NOT is_active WHERE id = ?`, [req.params.id]);
      const rows = await query(`SELECT ${SELECT_FIELDS} FROM ${table} WHERE id = ?`, [req.params.id]);
      if (!rows[0]) return res.status(404).json({ error: 'Not found' });
      res.json({ instrument: mapInternationalRow(rows[0], market) });
    } catch (err) {
      res.status(500).json({ error: 'Failed to toggle' });
    }
  });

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
          const sym = normalizeInternationalSymbol(req.body.symbol);
          if (!sym) return res.status(400).json({ error: 'Invalid symbol' });
          updates.push('symbol = ?');
          params.push(sym);
        }
        if (req.body.tradingview_symbol !== undefined || req.body.tradingviewSymbol !== undefined) {
          updates.push('tradingview_symbol = ?');
          params.push(String(req.body.tradingview_symbol ?? req.body.tradingviewSymbol ?? '').trim() || null);
        }
        if (req.body.lot_size !== undefined || req.body.lotSize !== undefined) {
          const ls = Number(req.body.lot_size ?? req.body.lotSize);
          if (Number.isFinite(ls) && ls > 0) {
            updates.push('lot_size = ?');
            params.push(ls);
          }
        }
        if (req.body.price_precision !== undefined || req.body.pricePrecision !== undefined) {
          updates.push('price_precision = ?');
          params.push(parseInt(req.body.price_precision ?? req.body.pricePrecision, 10) || 5);
        }
        if (req.body.sort_order !== undefined || req.body.sortOrder !== undefined) {
          updates.push('sort_order = ?');
          params.push(parseInt(req.body.sort_order ?? req.body.sortOrder, 10) || 0);
        }
        if (req.body.min_lots !== undefined || req.body.minLots !== undefined) {
          const ml = Number(req.body.min_lots ?? req.body.minLots);
          if (Number.isFinite(ml) && ml > 0) {
            updates.push('min_lots = ?');
            params.push(ml);
          }
        }
        if (req.body.spread_deviation !== undefined || req.body.spreadDeviation !== undefined) {
          updates.push('spread_deviation = ?');
          params.push(Math.max(0, Number(req.body.spread_deviation ?? req.body.spreadDeviation) || 0));
        }
        appendHoursUpdates(req.body, updates, params);
        if (req.file) {
          updates.push('logo_url = ?');
          params.push(`/uploads/${uploadSubdir}/${req.file.filename}`);
        }

        if (updates.length === 0) return res.status(400).json({ error: 'Nothing to update' });

        params.push(req.params.id);
        await query(`UPDATE ${table} SET ${updates.join(', ')} WHERE id = ?`, params);
        const rows = await query(`SELECT ${SELECT_FIELDS} FROM ${table} WHERE id = ?`, [req.params.id]);
        if (!rows[0]) return res.status(404).json({ error: 'Not found' });
        res.json({ instrument: mapInternationalRow(rows[0], market) });
      } catch (e) {
        if (e?.code === 'ER_DUP_ENTRY') {
          return res.status(400).json({ error: 'This symbol already exists' });
        }
        res.status(500).json({ error: e.message || 'Failed to update' });
      }
    });
  });

  router.delete('/:id', requireAdmin, async (req, res) => {
    try {
      await query(`DELETE FROM ${table} WHERE id = ?`, [req.params.id]);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: 'Failed to delete' });
    }
  });

  return router;
}

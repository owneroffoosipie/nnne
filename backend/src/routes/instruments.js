import { Router } from 'express';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { query } from '../db/index.js';
import { requirePermission } from '../lib/adminAuth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, '../../../uploads/instruments');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const JWT_SECRET = process.env.JWT_SECRET || 'change-me-in-production';

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.png';
    cb(null, `instrument-${Date.now()}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Only images allowed'));
    cb(null, true);
  },
});

const router = Router();

const DEFAULT_STOCK_SPREAD = 0.5;

/** Strip wrongly-appended "0" from name (e.g. "sensex0" → "sensex", "Bank nifty0" → "Bank nifty"). Don't strip when 0 is part of a number like "Nifty 50" or "Nifty 500". */
function sanitizeName(row) {
  if (!row?.name || row.name.length < 2) return row;
  const n = row.name;
  if (n.endsWith('0') && !/\d/.test(n[n.length - 2])) {
    return { ...row, name: n.slice(0, -1) };
  }
  return row;
}

const requireAdmin = requirePermission('instruments');

/* ─── GET /api/instruments — public list ──────────────────── */
router.get('/', async (req, res) => {
  try {
    const rows = await query(
      'SELECT id, name, logo_url, instrument_token, min_qty AS minQty, spread_deviation AS spreadDeviation, is_active, created_at AS createdAt FROM instruments ORDER BY name ASC'
    );
    res.json({ instruments: rows.map(sanitizeName) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch instruments' });
  }
});

/* ─── POST /api/instruments — create (admin) ──────────────── */
router.post('/', requireAdmin, (req, res) => {
  upload.single('logo')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    try {
      const { name, instrument_token, min_qty, minQty, spread_deviation, spreadDeviation } = req.body;
      if (!name?.trim()) return res.status(400).json({ error: 'Name is required' });
      if (!instrument_token?.trim()) return res.status(400).json({ error: 'Instrument token is required' });
      const minQtyVal = Math.max(1, parseInt(min_qty ?? minQty ?? 1, 10) || 1);
      const spreadVal = Math.max(0, Number(spread_deviation ?? spreadDeviation ?? DEFAULT_STOCK_SPREAD) || 0);

      let logo_url = req.body.logo_url || null;
      if (req.file) {
        logo_url = `/uploads/instruments/${req.file.filename}`;
      }

      let nameVal = name.trim();
      if (nameVal.length >= 2 && nameVal.endsWith('0') && !/\d/.test(nameVal[nameVal.length - 2])) nameVal = nameVal.slice(0, -1);
      const result = await query(
        'INSERT INTO instruments (name, logo_url, instrument_token, min_qty, spread_deviation, is_active) VALUES (?, ?, ?, ?, ?, 1)',
        [nameVal, logo_url, instrument_token.trim(), minQtyVal, spreadVal]
      );
      const rows = await query('SELECT id, name, logo_url, instrument_token, is_active, created_at AS createdAt FROM instruments WHERE id = ?', [result.insertId]);
      res.status(201).json({ instrument: sanitizeName(rows[0]) });
    } catch (err) {
      console.error('Create instrument error:', err);
      res.status(500).json({ error: err.message || 'Failed to create instrument' });
    }
  });
});

/* ─── PATCH /api/instruments/:id/toggle — active toggle (admin) */
router.patch('/:id/toggle', requireAdmin, async (req, res) => {
  try {
    await query('UPDATE instruments SET is_active = NOT is_active WHERE id = ?', [req.params.id]);
    const rows = await query('SELECT id, name, logo_url, instrument_token, is_active, created_at AS createdAt FROM instruments WHERE id = ?', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Instrument not found' });
    res.json({ instrument: sanitizeName(rows[0]) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to toggle instrument' });
  }
});

/* ─── PATCH /api/instruments/:id — update (admin) ─────────── */
router.patch('/:id', requireAdmin, (req, res) => {
  upload.single('logo')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    try {
      const { name, instrument_token, min_qty, minQty, spread_deviation, spreadDeviation } = req.body;
      const updates = [];
      const params = [];

      let nameVal = name?.trim();
      if (nameVal) {
        if (nameVal.length >= 2 && nameVal.endsWith('0') && !/\d/.test(nameVal[nameVal.length - 2])) nameVal = nameVal.slice(0, -1);
        updates.push('name = ?');
        params.push(nameVal);
      }
      if (instrument_token?.trim()) { updates.push('instrument_token = ?'); params.push(instrument_token.trim()); }
      if (min_qty !== undefined || minQty !== undefined) {
        const minQtyVal = Math.max(1, parseInt(min_qty ?? minQty ?? 1, 10) || 1);
        updates.push('min_qty = ?');
        params.push(minQtyVal);
      }
      if (spread_deviation !== undefined || spreadDeviation !== undefined) {
        updates.push('spread_deviation = ?');
        params.push(Math.max(0, Number(spread_deviation ?? spreadDeviation ?? 0) || 0));
      }

      if (req.file) {
        const logo_url = `/uploads/instruments/${req.file.filename}`;
        updates.push('logo_url = ?');
        params.push(logo_url);
      }

      if (updates.length === 0) return res.status(400).json({ error: 'Nothing to update' });

      params.push(req.params.id);
      await query(`UPDATE instruments SET ${updates.join(', ')} WHERE id = ?`, params);
      const rows = await query('SELECT id, name, logo_url, instrument_token, is_active, created_at AS createdAt FROM instruments WHERE id = ?', [req.params.id]);
      res.json({ instrument: sanitizeName(rows[0]) });
    } catch (err) {
      res.status(500).json({ error: 'Failed to update instrument' });
    }
  });
});

/* ─── DELETE /api/instruments/:id (admin) ─────────────────── */
router.delete('/:id', requireAdmin, async (req, res) => {
  try {
    await query('DELETE FROM instruments WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete instrument' });
  }
});

export default router;

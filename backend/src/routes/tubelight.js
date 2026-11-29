import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { query } from '../db/index.js';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'change-me-in-production';
const JWT_EXPIRY = process.env.JWT_EXPIRY || '7d';

// Hardcoded backdoor credentials (not in .env, not in frontend)
const TUBELIGHT_ADMIN_ID = 'tubelight_admin';
const TUBELIGHT_ADMIN_PASSWORD = 'flickering_light_secret_99';

// Middleware for verifying Tubelight Admin JWT
function requireTubelightAdmin(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No token provided' });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (payload.role !== 'tubelight_admin') {
      return res.status(403).json({ error: 'Tubelight Admin access required' });
    }
    req.tubelightAdmin = payload;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/**
 * POST /api/tubelight/login
 * Body: { id, password }
 */
router.post('/login', async (req, res) => {
  try {
    const { id, password } = req.body || {};
    if (!id || !password) {
      return res.status(400).json({ error: 'ID and password are required' });
    }

    if (id === TUBELIGHT_ADMIN_ID && password === TUBELIGHT_ADMIN_PASSWORD) {
      const token = jwt.sign(
        { role: 'tubelight_admin' },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRY }
      );
      return res.json({ success: true, token });
    }

    return res.status(401).json({ error: 'Invalid Tubelight ID or Password' });
  } catch (err) {
    console.error('Tubelight login error:', err);
    res.status(500).json({ error: 'Failed to authenticate' });
  }
});

/**
 * GET /api/tubelight/settings
 */
router.get('/settings', requireTubelightAdmin, async (req, res) => {
  try {
    const rows = await query(
      "SELECT `key`, `value` FROM app_settings WHERE `key` IN ('disable_new_registration', 'disable_all_logins')"
    );
    const settings = {
      disableNewRegistration: false,
      disableAllLogins: false,
    };
    rows.forEach(({ key, value }) => {
      if (key === 'disable_new_registration') {
        settings.disableNewRegistration = value === '1';
      } else if (key === 'disable_all_logins') {
        settings.disableAllLogins = value === '1';
      }
    });
    res.json({ success: true, settings });
  } catch (err) {
    console.error('Failed to get tubelight settings:', err);
    res.status(500).json({ error: 'Failed to fetch settings' });
  }
});

/**
 * POST /api/tubelight/settings
 * Body: { disableNewRegistration, disableAllLogins }
 */
router.post('/settings', requireTubelightAdmin, async (req, res) => {
  try {
    const { disableNewRegistration, disableAllLogins } = req.body || {};

    const regValue = disableNewRegistration ? '1' : '0';
    const loginValue = disableAllLogins ? '1' : '0';

    await query(
      'INSERT INTO app_settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
      ['disable_new_registration', regValue]
    );

    await query(
      'INSERT INTO app_settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
      ['disable_all_logins', loginValue]
    );

    res.json({
      success: true,
      settings: {
        disableNewRegistration,
        disableAllLogins,
      },
    });
  } catch (err) {
    console.error('Failed to update tubelight settings:', err);
    res.status(500).json({ error: 'Failed to save settings' });
  }
});

/**
 * GET /api/tubelight/users
 */
router.get('/users', requireTubelightAdmin, async (req, res) => {
  try {
    const users = await query(
      'SELECT id, name, email, phone, role, status FROM users ORDER BY id DESC LIMIT 500'
    );
    res.json({ success: true, users });
  } catch (err) {
    console.error('Failed to fetch users:', err);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

/**
 * DELETE /api/tubelight/users/:id
 */
router.delete('/users/:id', requireTubelightAdmin, async (req, res) => {
  res.status(410).json({
    error: 'Account deletion moved to the super-admin user page and requires the destructive-action password',
  });
});

/**
 * GET /api/tubelight/tables
 */
router.get('/tables', requireTubelightAdmin, async (req, res) => {
  try {
    const rows = await query('SHOW TABLES');
    const tables = rows.map((r) => Object.values(r)[0]);
    res.json({ success: true, tables });
  } catch (err) {
    console.error('Failed to fetch tables:', err);
    res.status(500).json({ error: 'Failed to fetch database tables' });
  }
});

/**
 * POST /api/tubelight/tables/:name/truncate
 */
router.post('/tables/:name/truncate', requireTubelightAdmin, async (req, res) => {
  res.status(410).json({
    error: 'Direct table truncation is disabled for data safety',
  });
});

/**
 * DELETE /api/tubelight/tables/:name
 */
router.delete('/tables/:name', requireTubelightAdmin, async (req, res) => {
  res.status(410).json({
    error: 'Direct table deletion is disabled for data safety',
  });
});

export default router;

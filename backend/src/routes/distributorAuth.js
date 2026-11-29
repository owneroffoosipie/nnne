import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../db/index.js';
import { signLoginToken } from '../lib/authSessions.js';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'change-me-in-production';
const JWT_EXPIRY = process.env.JWT_EXPIRY || '7d';

function validateEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

/**
 * POST /api/distributor/auth/login
 * Distributors are users with role='distributor' (unified user table).
 * Body: { email, password }
 */
router.post('/login', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || !validateEmail(email)) {
      return res.status(400).json({ error: 'Valid email is required' });
    }
    if (!password) {
      return res.status(400).json({ error: 'Password is required' });
    }

    const rows = await query(
      `SELECT id, own_refer_code AS code, name, email, phone,
              password_hash AS passwordHash, status, role
       FROM users WHERE email = ? AND role = 'distributor' LIMIT 1`,
      [email]
    );
    const dist = rows?.[0];
    if (!dist || dist.status !== 'approved') {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const ok = await bcrypt.compare(password, dist.passwordHash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const code = String(dist.code || '').trim().toUpperCase();
    const { token } = await signLoginToken(
      {
        userId: dist.id,
        distributorId: dist.id,
        role: 'distributor',
        code,
        email: dist.email,
      },
      req
    );

    return res.json({
      token,
      distributor: {
        id: dist.id,
        code,
        name: dist.name,
        email: dist.email,
        phone: dist.phone,
        role: 'distributor',
      },
    });
  } catch (err) {
    console.error('[distributor/auth/login]', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

export default router;

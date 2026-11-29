import { Router } from 'express';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { fileURLToPath } from 'url';
import { query, getConnection } from '../db/index.js';
import * as tickEngine from '../tickEngine.js';
import { fetchAdminTradeHistory } from '../lib/tradeHistory.js';
import { listDistributorEarnings, mapDistributorEarningsRow, getDistributorEarningSummary, getDistributorEarningsByUserIds } from '../lib/distributorEarnings.js';
import { attachPresenceToUsers, isUserOnline } from '../lib/presence.js';
import { verifyAuthToken } from '../lib/authSessions.js';

const router = Router();
const SALT_ROUNDS = 10;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, '../../../uploads');
fs.mkdirSync(path.join(UPLOADS_DIR, 'broker_qr'), { recursive: true });

const brokerQrUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(UPLOADS_DIR, 'broker_qr')),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.png';
      cb(null, `broker-qr-${req.distributorId || 'x'}-${Date.now()}${ext}`);
    },
  }),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Only image files allowed'));
    cb(null, true);
  },
});

const DIST_QR_SELECT = `
  id, own_refer_code AS code, name, email, phone,
  CASE WHEN status = 'approved' THEN 'active' ELSE 'inactive' END AS status,
  broker_qr_permission_enabled AS brokerQrPermissionEnabled,
  broker_qr_force_admin AS brokerQrForceAdmin,
  broker_qr_enabled AS brokerQrEnabled,
  broker_upi_id AS brokerUpiId,
  broker_qr_url AS brokerQrUrl,
  broker_qr_label AS brokerQrLabel,
  created_at AS createdAt
`;

function requireDistributor(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No token provided' });

  (async () => {
    try {
      const payload = await verifyAuthToken(token);
      if (payload.role !== 'distributor') {
        return res.status(403).json({ error: 'Distributor access required' });
      }

      const distributorId = Number(payload.distributorId || payload.userId);
      if (!distributorId) {
        return res.status(403).json({ error: 'Distributor access required' });
      }

      let code = payload.code ? String(payload.code).trim().toUpperCase() : '';
      if (!code) {
        const rows = await query(
          `SELECT own_refer_code AS code FROM users WHERE id = ? AND role = 'distributor' LIMIT 1`,
          [distributorId]
        );
        code = String(rows?.[0]?.code || '').trim().toUpperCase();
      }
      if (!code) {
        return res.status(403).json({ error: 'Distributor access required' });
      }

      req.distributorId = distributorId;
      req.distributorCode = code;
      next();
    } catch (err) {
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
    }
  })();
}

async function assertUserBelongsToDistributor(userId, distributorCode) {
  const rows = await query(
    `SELECT id, name, email, phone, status, kyc_status AS kycStatus,
            client_id AS clientId,
            distributor_code AS distributorCode, main_wallet_balance AS mainWalletBalance,
            referred_by_code AS referredByCode, created_at AS createdAt
     FROM users WHERE id = ? AND distributor_code = ? LIMIT 1`,
    [userId, distributorCode]
  );
  return rows?.[0] || null;
}

router.get('/me', requireDistributor, async (req, res) => {
  try {
    let rows;
    try {
      rows = await query(
        `SELECT id, own_refer_code AS code, name, email, phone,
                CASE WHEN status = 'approved' THEN 'active' ELSE 'inactive' END AS status,
                distributor_wallet_balance AS walletBalance,
                distributor_locked_brokerage_balance AS lockedBrokerageBalance,
                brokerage_mode AS brokerageMode,
                brokerage_value AS brokerageValue,
                deposit_commission_percent AS depositCommissionPercent,
                deposit_commission_cap AS depositCommissionCap,
                broker_qr_permission_enabled AS brokerQrPermissionEnabled,
                broker_qr_force_admin AS brokerQrForceAdmin,
                broker_qr_enabled AS brokerQrEnabled,
                broker_upi_id AS brokerUpiId,
                broker_qr_url AS brokerQrUrl,
                broker_qr_label AS brokerQrLabel,
                created_at AS createdAt
         FROM users WHERE id = ? AND role = 'distributor' LIMIT 1`,
        [req.distributorId]
      );
    } catch (dbErr) {
      if (dbErr?.code !== 'ER_BAD_FIELD_ERROR') throw dbErr;
      rows = await query(
        `SELECT id, own_refer_code AS code, name, email, phone,
                CASE WHEN status = 'approved' THEN 'active' ELSE 'inactive' END AS status,
                distributor_wallet_balance AS walletBalance,
                distributor_locked_brokerage_balance AS lockedBrokerageBalance,
                brokerage_mode AS brokerageMode,
                brokerage_value AS brokerageValue,
                deposit_commission_percent AS depositCommissionPercent,
                deposit_commission_cap AS depositCommissionCap,
                created_at AS createdAt
         FROM users WHERE id = ? AND role = 'distributor' LIMIT 1`,
        [req.distributorId]
      );
    }
    const dist = rows?.[0];
    if (!dist) return res.status(404).json({ error: 'Distributor not found' });

    const [userStats] = await query(
      `SELECT COUNT(*) AS userCount,
              COALESCE(SUM(main_wallet_balance), 0) AS totalWallet
       FROM users WHERE distributor_code = ?`,
      [req.distributorCode]
    );

    const [openOpt] = await query(
      `SELECT COUNT(*) AS cnt FROM option_positions op
       JOIN users u ON u.id = op.user_id
       WHERE op.status = 'open' AND u.distributor_code = ?`,
      [req.distributorCode]
    );
    const [openStock] = await query(
      `SELECT COUNT(*) AS cnt FROM stock_positions sp
       JOIN users u ON u.id = sp.user_id
       WHERE sp.status = 'open' AND u.distributor_code = ?`,
      [req.distributorCode]
    );

    let earnStats = emptyLike();
    try {
      earnStats = await getDistributorEarningSummary(req.distributorId);
    } catch {
      earnStats = emptyLike();
    }
    res.json({
      distributor: { ...mapDistributorEarningsRow(dist), role: 'distributor' },
      stats: {
        userCount: Number(userStats?.userCount) || 0,
        totalWallet: Number(userStats?.totalWallet) || 0,
        openPositions: (Number(openOpt?.cnt) || 0) + (Number(openStock?.cnt) || 0),
        walletBalance: Number(dist.walletBalance) || 0,
        lockedBrokerageBalance: Number(dist.lockedBrokerageBalance) || 0,
        brokerageEarned: earnStats.brokerageEarned,
        lossShareEarned: earnStats.lossShareEarned,
        earnedToday: earnStats.today,
        earnedLast3Months: earnStats.last3Months,
        earnedTotal: earnStats.total,
        todayBrokerage: earnStats.todayBrokerage,
        todayLossShare: earnStats.todayLossShare,
        last3MonthsBrokerage: earnStats.last3MonthsBrokerage,
        last3MonthsLossShare: earnStats.last3MonthsLossShare,
      },
    });
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({ error: 'Run migration 069: node backend/scripts/run-migration-069.js' });
    }
    console.error('[distributor/me]', err);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

function emptyLike() {
  return {
    today: 0,
    last3Months: 0,
    total: 0,
    todayBrokerage: 0,
    todayLossShare: 0,
    last3MonthsBrokerage: 0,
    last3MonthsLossShare: 0,
    brokerageEarned: 0,
    lossShareEarned: 0,
  };
}
router.get('/earnings', requireDistributor, async (req, res) => {
  try {
    const userId = req.query.user_id || null;
    if (userId) {
      const user = await assertUserBelongsToDistributor(userId, req.distributorCode);
      if (!user) return res.status(404).json({ error: 'User not found' });
    }

    const [summary, earnings] = await Promise.all([
      getDistributorEarningSummary(req.distributorId, { userId }),
      listDistributorEarnings(req.distributorId, {
        limit: Number(req.query.limit) || 50,
        userId,
        period: req.query.period || null,
        from: req.query.from || null,
        to: req.query.to || null,
        category: req.query.category || null,
      }),
    ]);

    res.json({ summary, earnings });
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({ error: 'Run migration 069' });
    }
    console.error('[distributor/earnings]', err);
    res.status(500).json({ error: 'Failed to fetch earnings' });
  }
});

/**
 * POST /api/distributor/withdrawal-request
 * Body: { amount, upiId, accountName }
 * Debits distributor_wallet immediately; admin approves payout.
 */
router.post('/withdrawal-request', requireDistributor, async (req, res) => {
  try {
    const { amount, upiId, accountName } = req.body || {};
    const amountNum = Number(amount);
    const upi = String(upiId || '').trim().slice(0, 120);
    const name = String(accountName || '').trim().slice(0, 120);

    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      return res.status(400).json({ error: 'Valid amount is required' });
    }
    if (amountNum > 9999999) {
      return res.status(400).json({ error: 'Amount exceeds maximum limit' });
    }
    if (!upi) return res.status(400).json({ error: 'UPI ID is required' });
    if (!name) return res.status(400).json({ error: 'Account name is required' });

    let id;
    const conn = await getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.execute(
        `SELECT id, distributor_wallet_balance FROM users
         WHERE id = ? AND role = 'distributor' FOR UPDATE`,
        [req.distributorId]
      );
      const dist = rows?.[0];
      if (!dist) {
        await conn.rollback();
        return res.status(404).json({ error: 'Distributor not found' });
      }
      const balance = Number(dist.distributor_wallet_balance) || 0;
      if (balance < amountNum) {
        await conn.rollback();
        return res.status(400).json({
          error: 'Insufficient distributor wallet balance',
          balance,
          required: amountNum,
        });
      }

      await conn.execute(
        'UPDATE users SET distributor_wallet_balance = distributor_wallet_balance - ? WHERE id = ?',
        [amountNum, req.distributorId]
      );
      const [result] = await conn.execute(
        `INSERT INTO distributor_withdrawal_requests (user_id, amount, upi_id, account_name, status)
         VALUES (?, ?, ?, ?, 'pending')`,
        [req.distributorId, amountNum, upi, name]
      );
      id = result.insertId;

      await conn.execute(
        `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id, metadata)
         VALUES (?, 'distributor_withdraw_hold', 'Distributor withdraw hold', ?, ?, 'distributor_withdrawal_request', ?, ?)`,
        [
          req.distributorId,
          `[Distributor] ₹${amountNum.toFixed(2)} held for payout to ${upi}`,
          -amountNum,
          id,
          JSON.stringify({ wallet: 'distributor', label: 'Distributor withdraw (hold)' }),
        ]
      );

      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    res.status(201).json({
      ok: true,
      withdrawalRequest: {
        id,
        reference: `DWR${String(id).padStart(6, '0')}`,
        amount: amountNum,
        status: 'pending',
      },
    });
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({ error: 'Run migration 084: node backend/scripts/run-migration-084.js' });
    }
    console.error('[distributor/withdrawal-request]', err);
    res.status(500).json({ error: err.message || 'Failed to create withdrawal request' });
  }
});

router.get('/withdrawal-requests', requireDistributor, async (req, res) => {
  try {
    const rows = await query(
      `SELECT id, amount, upi_id AS upiId, account_name AS accountName, status,
              rejection_note AS rejectionNote, created_at AS createdAt, completed_at AS completedAt
       FROM distributor_withdrawal_requests
       WHERE user_id = ?
       ORDER BY created_at DESC LIMIT 50`,
      [req.distributorId]
    );
    res.json({
      withdrawalRequests: (rows || []).map((r) => ({
        ...r,
        amount: Number(r.amount) || 0,
        reference: `DWR${String(r.id).padStart(6, '0')}`,
      })),
    });
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.json({ withdrawalRequests: [] });
    }
    res.status(500).json({ error: 'Failed to fetch withdrawal requests' });
  }
});

router.patch('/me', requireDistributor, async (req, res) => {
  try {
    const { name, phone, currentPassword, newPassword } = req.body || {};
    const updates = [];
    const params = [];

    if (name != null) {
      const n = String(name).trim();
      if (!n) return res.status(400).json({ error: 'Name is required' });
      updates.push('name = ?');
      params.push(n);
    }
    if (phone != null) {
      updates.push('phone = ?');
      params.push(String(phone).trim() || null);
    }

    if (newPassword) {
      if (!currentPassword) {
        return res.status(400).json({ error: 'Current password is required' });
      }
      if (String(newPassword).length < 6) {
        return res.status(400).json({ error: 'New password must be at least 6 characters' });
      }
      const rows = await query('SELECT password_hash AS passwordHash FROM users WHERE id = ? AND role = ?', [
        req.distributorId,
        'distributor',
      ]);
      const ok = await bcrypt.compare(String(currentPassword), rows?.[0]?.passwordHash || '');
      if (!ok) return res.status(400).json({ error: 'Current password is incorrect' });
      updates.push('password_hash = ?');
      params.push(await bcrypt.hash(String(newPassword), SALT_ROUNDS));
    }

    if (!updates.length) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    params.push(req.distributorId);
    await query(
      `UPDATE users SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND role = 'distributor'`,
      params
    );

    const rows = await query(
      `SELECT ${DIST_QR_SELECT} FROM users WHERE id = ? AND role = 'distributor'`,
      [req.distributorId]
    );
    res.json({ distributor: { ...mapDistributorEarningsRow(rows[0]), role: 'distributor' } });
  } catch (err) {
    console.error('[distributor/me PATCH]', err);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

async function loadDistributorQrProfile(distributorId) {
  const rows = await query(
    `SELECT ${DIST_QR_SELECT},
            distributor_wallet_balance AS walletBalance,
            distributor_locked_brokerage_balance AS lockedBrokerageBalance,
            brokerage_mode AS brokerageMode,
            brokerage_value AS brokerageValue
     FROM users WHERE id = ? AND role = 'distributor' LIMIT 1`,
    [distributorId]
  );
  return rows?.[0] ? { ...mapDistributorEarningsRow(rows[0]), role: 'distributor' } : null;
}

router.get('/payment-qr', requireDistributor, async (req, res) => {
  try {
    const distributor = await loadDistributorQrProfile(req.distributorId);
    if (!distributor) return res.status(404).json({ error: 'Distributor not found' });
    res.json({
      distributor,
      paymentQr: {
        permissionEnabled: !!distributor.brokerQrPermissionEnabled,
        forceAdmin: !!distributor.brokerQrForceAdmin,
        enabled: !!distributor.brokerQrEnabled,
        upiId: distributor.brokerUpiId || '',
        qrUrl: distributor.brokerQrUrl || '',
        label: distributor.brokerQrLabel || '',
        configured: !!distributor.brokerQrConfigured,
        active: !!distributor.brokerQrActive,
      },
      referralLink: distributor.code
        ? `/signup?ref=${encodeURIComponent(String(distributor.code).trim().toUpperCase())}`
        : null,
    });
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({
        error: 'Run migrations 142/144: node backend/scripts/run-migration-142.js && node backend/scripts/run-migration-144.js',
      });
    }
    console.error('[distributor/payment-qr GET]', err);
    res.status(500).json({ error: 'Failed to load payment QR' });
  }
});

router.patch('/payment-qr', requireDistributor, async (req, res) => {
  try {
    const current = await loadDistributorQrProfile(req.distributorId);
    if (!current) return res.status(404).json({ error: 'Distributor not found' });
    if (!current.brokerQrPermissionEnabled) {
      return res.status(403).json({
        error: 'Admin has not enabled payment QR for your account. Contact support.',
      });
    }

    const updates = [];
    const params = [];
    // Admin force-override: broker may still edit stored QR, but cannot go live for users.
    if (current.brokerQrForceAdmin && (req.body?.enabled === true || req.body?.brokerQrEnabled === true
      || req.body?.enabled === 1 || req.body?.enabled === '1' || req.body?.enabled === 'true')) {
      return res.status(403).json({
        error: 'Admin is forcing the default Admin QR for your referred users. You cannot enable your QR until Admin turns that off.',
      });
    }
    if (req.body?.upiId !== undefined || req.body?.brokerUpiId !== undefined) {
      const upiId = String(req.body.upiId ?? req.body.brokerUpiId ?? '').trim().slice(0, 120);
      updates.push('broker_upi_id = ?');
      params.push(upiId || null);
    }
    if (req.body?.label !== undefined || req.body?.brokerQrLabel !== undefined) {
      const label = String(req.body.label ?? req.body.brokerQrLabel ?? '').trim().slice(0, 120);
      updates.push('broker_qr_label = ?');
      params.push(label || null);
    }
    if (req.body?.qrUrl !== undefined || req.body?.brokerQrUrl !== undefined) {
      const qrUrl = String(req.body.qrUrl ?? req.body.brokerQrUrl ?? '').trim().slice(0, 255);
      updates.push('broker_qr_url = ?');
      params.push(qrUrl || null);
    }
    if (req.body?.enabled !== undefined || req.body?.brokerQrEnabled !== undefined) {
      const raw = req.body.enabled ?? req.body.brokerQrEnabled;
      const enabled = raw === true || raw === 1 || raw === '1' || raw === 'true';
      const nextUpi = req.body?.upiId !== undefined || req.body?.brokerUpiId !== undefined
        ? String(req.body.upiId ?? req.body.brokerUpiId ?? '').trim()
        : current.brokerUpiId;
      const nextQr = req.body?.qrUrl !== undefined || req.body?.brokerQrUrl !== undefined
        ? String(req.body.qrUrl ?? req.body.brokerQrUrl ?? '').trim()
        : current.brokerQrUrl;
      if (enabled && (!nextUpi || !nextQr)) {
        return res.status(400).json({ error: 'Upload a QR and set UPI ID before enabling.' });
      }
      updates.push('broker_qr_enabled = ?');
      params.push(enabled ? 1 : 0);
    }

    if (!updates.length) {
      return res.status(400).json({ error: 'No payment QR fields to update' });
    }

    params.push(req.distributorId);
    await query(
      `UPDATE users SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND role = 'distributor'`,
      params
    );

    const distributor = await loadDistributorQrProfile(req.distributorId);
    res.json({
      distributor,
      paymentQr: {
        permissionEnabled: !!distributor.brokerQrPermissionEnabled,
        forceAdmin: !!distributor.brokerQrForceAdmin,
        enabled: !!distributor.brokerQrEnabled,
        upiId: distributor.brokerUpiId || '',
        qrUrl: distributor.brokerQrUrl || '',
        label: distributor.brokerQrLabel || '',
        configured: !!distributor.brokerQrConfigured,
        active: !!distributor.brokerQrActive,
      },
    });
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({
        error: 'Run migrations 142/144: node backend/scripts/run-migration-142.js && node backend/scripts/run-migration-144.js',
      });
    }
    console.error('[distributor/payment-qr PATCH]', err);
    res.status(500).json({ error: 'Failed to update payment QR' });
  }
});

router.post('/upload/payment-qr', requireDistributor, (req, res) => {
  brokerQrUpload.single('file')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Upload failed' });
    if (!req.file) return res.status(400).json({ error: 'No file provided' });
    try {
      const current = await loadDistributorQrProfile(req.distributorId);
      if (!current) return res.status(404).json({ error: 'Distributor not found' });
      if (!current.brokerQrPermissionEnabled) {
        return res.status(403).json({
          error: 'Admin has not enabled payment QR for your account. Contact support.',
        });
      }
      const url = `/uploads/broker_qr/${req.file.filename}`;
      await query(
        `UPDATE users SET broker_qr_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND role = 'distributor'`,
        [url, req.distributorId]
      );
      const distributor = await loadDistributorQrProfile(req.distributorId);
      res.json({
        url,
        distributor,
        paymentQr: {
          permissionEnabled: !!distributor.brokerQrPermissionEnabled,
          forceAdmin: !!distributor.brokerQrForceAdmin,
          enabled: !!distributor.brokerQrEnabled,
          upiId: distributor.brokerUpiId || '',
          qrUrl: distributor.brokerQrUrl || '',
          label: distributor.brokerQrLabel || '',
          configured: !!distributor.brokerQrConfigured,
          active: !!distributor.brokerQrActive,
        },
      });
    } catch (e) {
      if (e?.code === 'ER_BAD_FIELD_ERROR') {
        return res.status(503).json({
          error: 'Run migrations 142/144: node backend/scripts/run-migration-142.js && node backend/scripts/run-migration-144.js',
        });
      }
      console.error('[distributor/upload/payment-qr]', e);
      res.status(500).json({ error: 'Failed to upload payment QR' });
    }
  });
});

router.get('/analytics', requireDistributor, async (req, res) => {
  try {
    const { attachPresenceToUsers } = await import('../lib/presence.js');

    const userRows = await query(
      `SELECT u.id, u.name, u.email, u.phone, u.status, u.kyc_status AS kycStatus,
              u.main_wallet_balance AS mainWalletBalance, u.created_at AS createdAt,
              u.last_seen_at AS lastSeenAt
       FROM users u WHERE u.distributor_code = ?
       ORDER BY u.created_at DESC`,
      [req.distributorCode]
    );

    const users = attachPresenceToUsers(userRows || []);
    const userIds = users.map((u) => Number(u.id));

    let earnByUser = new Map();
    if (userIds.length) {
      try {
        earnByUser = await getDistributorEarningsByUserIds(req.distributorId, userIds);
      } catch {
        earnByUser = new Map();
      }
    }

    const now = Date.now();
    const d7 = now - 7 * 86400000;
    const d30 = now - 30 * 86400000;

    let onlineCount = 0;
    let kycPending = 0;
    let newUsers7d = 0;
    let newUsers30d = 0;

    const enriched = users.map((u) => {
      const e = earnByUser.get(Number(u.id)) || {
        total: 0,
        today: 0,
        last3Months: 0,
        brokerageEarned: 0,
        lossShareEarned: 0,
      };
      if (u.isOnline) onlineCount += 1;
      if (String(u.kycStatus || '').toLowerCase() === 'pending') kycPending += 1;
      const created = new Date(u.createdAt).getTime();
      if (Number.isFinite(created)) {
        if (created >= d7) newUsers7d += 1;
        if (created >= d30) newUsers30d += 1;
      }
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        status: u.status,
        kycStatus: u.kycStatus,
        mainWalletBalance: Number(u.mainWalletBalance) || 0,
        createdAt: u.createdAt,
        isOnline: !!u.isOnline,
        lastSeenAt: u.lastSeenAt,
        earnedTotal: e.total,
        earnedToday: e.today,
        earnedLast3Months: e.last3Months,
        brokerageEarned: e.brokerageEarned,
        lossShareEarned: e.lossShareEarned,
      };
    });

    const topEarners = [...enriched].sort((a, b) => b.earnedTotal - a.earnedTotal).slice(0, 8);
    const onlineUsers = enriched
      .filter((u) => u.isOnline)
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));

    let topPendingContributors = [];
    try {
      const pendingRows = await query(
        `SELECT l.user_id AS userId, u.name, u.email,
                COALESCE(SUM(l.share_amount), 0) AS pendingShare
         FROM distributor_trade_brokerage_log l
         JOIN users u ON u.id = l.user_id
         WHERE l.distributor_user_id = ? AND l.released = 0
         GROUP BY l.user_id, u.name, u.email
         HAVING pendingShare > 0
         ORDER BY pendingShare DESC
         LIMIT 8`,
        [req.distributorId]
      );
      const byId = new Map(enriched.map((u) => [Number(u.id), u]));
      topPendingContributors = (pendingRows || []).map((r) => ({
        userId: Number(r.userId),
        name: r.name,
        email: r.email,
        pendingShare: Number(r.pendingShare) || 0,
        isOnline: !!byId.get(Number(r.userId))?.isOnline,
      }));
    } catch {
      topPendingContributors = [];
    }

    const [distRow, openOpt, openStock] = await Promise.all([
      query(
        `SELECT brokerage_mode AS brokerageMode, brokerage_value AS brokerageValue,
                distributor_wallet_balance AS walletBalance,
                distributor_locked_brokerage_balance AS lockedBrokerageBalance
         FROM users WHERE id = ? LIMIT 1`,
        [req.distributorId]
      ),
      query(
        `SELECT COUNT(*) AS cnt FROM option_positions op
         JOIN users u ON u.id = op.user_id
         WHERE op.status = 'open' AND u.distributor_code = ?`,
        [req.distributorCode]
      ),
      query(
        `SELECT COUNT(*) AS cnt FROM stock_positions sp
         JOIN users u ON u.id = sp.user_id
         WHERE sp.status = 'open' AND u.distributor_code = ?`,
        [req.distributorCode]
      ),
    ]);
    const dist = distRow?.[0] || {};

    res.json({
      summary: {
        totalUsers: enriched.length,
        onlineCount,
        offlineCount: Math.max(0, enriched.length - onlineCount),
        newUsers7d,
        newUsers30d,
        kycPending,
        openPositions: (Number(openOpt?.[0]?.cnt) || 0) + (Number(openStock?.[0]?.cnt) || 0),
        lockedBrokerageBalance: Number(dist.lockedBrokerageBalance) || 0,
        walletBalance: Number(dist.walletBalance) || 0,
        brokerageMode: dist.brokerageMode,
        brokerageValue: Number(dist.brokerageValue) || 0,
      },
      onlineUsers,
      topEarners,
      topPendingContributors,
      recentSignups: enriched.slice(0, 6),
    });
  } catch (err) {
    console.error('[distributor/analytics]', err);
    res.status(500).json({ error: 'Failed to load analytics' });
  }
});

router.get('/users', requireDistributor, async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const offset = (page - 1) * limit;

    let where = '(u.distributor_code = ? OR u.distributor_user_id = ?)';
    const params = [req.distributorCode, req.distributorId];

    if (search) {
      where += ' AND (u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR u.client_id LIKE ? OR CAST(u.id AS CHAR) = ?)';
      const like = `%${search}%`;
      params.push(like, like, like, like, search);
    }

    const [countRows, rows] = await Promise.all([
      query(`SELECT COUNT(*) AS total FROM users u WHERE ${where}`, params),
      query(
        `SELECT u.id, u.name, u.email, u.phone, u.status, u.kyc_status AS kycStatus,
                u.client_id AS clientId,
                u.main_wallet_balance AS mainWalletBalance, u.referred_by_code AS referredByCode,
                u.last_seen_at AS lastSeenAt, u.created_at AS createdAt
         FROM users u WHERE ${where}
         ORDER BY u.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
        params
      ),
    ]);

    const { attachPresenceToUsers } = await import('../lib/presence.js');
    const withPresence = attachPresenceToUsers(rows || []);

    let earnByUser = new Map();
    try {
      earnByUser = await getDistributorEarningsByUserIds(
        req.distributorId,
        withPresence.map((u) => u.id)
      );
    } catch {
      earnByUser = new Map();
    }

    const users = withPresence.map((u) => {
      const e = earnByUser.get(Number(u.id)) || {
        today: 0,
        last3Months: 0,
        total: 0,
        brokerageEarned: 0,
        lossShareEarned: 0,
      };
      return {
        ...u,
        mainWalletBalance: Number(u.mainWalletBalance) || 0,
        isOnline: !!u.isOnline,
        earnedToday: e.today,
        earnedLast3Months: e.last3Months,
        earnedTotal: e.total,
        brokerageEarned: e.brokerageEarned,
        lossShareEarned: e.lossShareEarned,
      };
    });

    res.json({
      users,
      pagination: {
        page,
        limit,
        total: Number(countRows?.[0]?.total) || 0,
        totalPages: Math.ceil((Number(countRows?.[0]?.total) || 0) / limit) || 1,
      },
    });
  } catch (err) {
    console.error('[distributor/users]', err);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

router.get('/users/:id', requireDistributor, async (req, res) => {
  try {
    const user = await assertUserBelongsToDistributor(req.params.id, req.distributorCode);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const [openOpt, openStock, earningsSummary, recentEarnings] = await Promise.all([
      query(
        `SELECT COUNT(*) AS cnt FROM option_positions WHERE user_id = ? AND status = 'open'`,
        [user.id]
      ),
      query(
        `SELECT COUNT(*) AS cnt FROM stock_positions WHERE user_id = ? AND status = 'open'`,
        [user.id]
      ),
      getDistributorEarningSummary(req.distributorId, { userId: user.id }).catch(() => emptyLike()),
      listDistributorEarnings(req.distributorId, { userId: user.id, limit: 25, period: '3m' }).catch(() => []),
    ]);

    res.json({
      user: {
        ...user,
        mainWalletBalance: Number(user.mainWalletBalance) || 0,
      },
      stats: {
        openOptionPositions: Number(openOpt?.[0]?.cnt) || 0,
        openStockPositions: Number(openStock?.[0]?.cnt) || 0,
        earnedToday: earningsSummary.today,
        earnedLast3Months: earningsSummary.last3Months,
        earnedTotal: earningsSummary.total,
        brokerageEarned: earningsSummary.brokerageEarned,
        lossShareEarned: earningsSummary.lossShareEarned,
      },
      earnings: recentEarnings,
    });
  } catch (err) {
    console.error('[distributor/users/:id]', err);
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

router.get('/positions', requireDistributor, async (req, res) => {
  try {
    const userId = req.query.user_id || null;
    const scope = 'u.distributor_code = ?';
    const scopeParams = [req.distributorCode];

    if (userId) {
      const user = await assertUserBelongsToDistributor(userId, req.distributorCode);
      if (!user) return res.status(404).json({ error: 'User not found' });
    }

    let optWhere = `op.status = 'open' AND ${scope}`;
    let stockWhere = `sp.status = 'open' AND ${scope}`;
    const optParams = [...scopeParams];
    const stockParams = [...scopeParams];

    if (userId) {
      optWhere += ' AND op.user_id = ?';
      stockWhere += ' AND sp.user_id = ?';
      optParams.push(userId);
      stockParams.push(userId);
    }

    const [optionRows, stockRows, userRows] = await Promise.all([
      query(
        `SELECT op.id, op.user_id AS userId, op.instrument_token AS instrumentToken,
                op.display_name AS displayName, op.option_type AS optionType, op.strike_id AS strikeId,
                op.side, op.lots, op.lot_size AS lotSize, op.avg_price AS avgPrice, op.margin_used AS marginUsed,
                op.created_at AS createdAt,
                oi.spread_deviation AS spreadDeviation,
                u.name AS userName, u.email AS userEmail, u.last_seen_at AS lastSeenAt
         FROM option_positions op
         JOIN users u ON u.id = op.user_id
         LEFT JOIN option_instruments oi ON oi.id = op.option_instrument_id
         WHERE ${optWhere}
         ORDER BY u.name, op.display_name`,
        optParams
      ),
      query(
        `SELECT sp.id, sp.user_id AS userId, sp.quantity, sp.avg_price AS avgPrice,
                sp.side, sp.margin_used AS marginUsed, sp.created_at AS createdAt,
                i.name AS displayName,
                i.instrument_token AS instrumentToken, i.spread_deviation AS spreadDeviation,
                u.name AS userName, u.email AS userEmail, u.last_seen_at AS lastSeenAt
         FROM stock_positions sp
         JOIN users u ON u.id = sp.user_id
         JOIN instruments i ON i.id = sp.instrument_id
         WHERE ${stockWhere}
         ORDER BY u.name, i.name`,
        stockParams
      ),
      query(
        `SELECT DISTINCT u.id AS userId, u.name AS userName, u.email AS userEmail,
                u.last_seen_at AS lastSeenAt
         FROM users u
         WHERE u.distributor_code = ?
           AND (EXISTS (SELECT 1 FROM option_positions op WHERE op.user_id = u.id AND op.status = 'open')
             OR EXISTS (SELECT 1 FROM stock_positions sp WHERE sp.user_id = u.id AND sp.status = 'open'))
         ORDER BY u.name`,
        [req.distributorCode]
      ),
    ]);

    const optionPositions = (optionRows || []).map((r) => {
      const lots = Number(r.lots) || 0;
      const lotSize = Number(r.lotSize) || 1;
      const avgPrice = Number(r.avgPrice) || 0;
      const qty = lots * lotSize;
      return {
        id: r.id,
        kind: 'option',
        userId: r.userId,
        userName: r.userName,
        userEmail: r.userEmail,
        displayName: r.displayName,
        instrumentToken: r.instrumentToken,
        optionType: r.optionType,
        strikeId: r.strikeId,
        side: r.side,
        lots,
        lotSize,
        quantity: r.side === 'SELL' ? -qty : qty,
        avgPrice,
        marginUsed: Number(r.marginUsed) || 0,
        spreadDeviation: Number(r.spreadDeviation) || 0,
        createdAt: r.createdAt || null,
        userIsOnline: isUserOnline(r.userId, r.lastSeenAt),
        userLastSeenAt: r.lastSeenAt || null,
        ltp: null,
        pnl: null,
      };
    });

    const stockPositions = (stockRows || []).map((r) => {
      const qty = Number(r.quantity) || 0;
      const avgPrice = Number(r.avgPrice) || 0;
      return {
        id: r.id,
        kind: 'stock',
        userId: r.userId,
        userName: r.userName,
        userEmail: r.userEmail,
        displayName: r.displayName,
        instrumentToken: r.instrumentToken,
        side: r.side,
        quantity: qty,
        avgPrice,
        marginUsed: Number(r.marginUsed) || 0,
        spreadDeviation: Number(r.spreadDeviation) || 0,
        createdAt: r.createdAt || null,
        userIsOnline: isUserOnline(r.userId, r.lastSeenAt),
        userLastSeenAt: r.lastSeenAt || null,
        ltp: null,
        pnl: null,
      };
    });

    res.json({
      optionPositions,
      stockPositions,
      positions: [...optionPositions, ...stockPositions],
      usersWithPositions: attachPresenceToUsers(userRows || []),
    });
  } catch (err) {
    console.error('[distributor/positions]', err);
    res.status(500).json({ error: 'Failed to fetch positions' });
  }
});

router.get('/trade-history', requireDistributor, async (req, res) => {
  try {
    const userId = req.query.user_id || null;
    if (userId) {
      const user = await assertUserBelongsToDistributor(userId, req.distributorCode);
      if (!user) return res.status(404).json({ error: 'User not found' });
    }

    const result = await fetchAdminTradeHistory(query, {
      userId,
      distributorCode: req.distributorCode,
      search: req.query.search || '',
      status: req.query.status || 'all',
      segment: req.query.segment || 'all',
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json(result);
  } catch (err) {
    console.error('[distributor/trade-history]', err);
    res.status(500).json({ error: 'Failed to fetch trade history' });
  }
});

export default router;

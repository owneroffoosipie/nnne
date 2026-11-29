import { Router } from 'express';
import fs from 'fs';
import { query, getConnection } from '../db/index.js';
import { fetchAdminTradeHistory } from '../lib/tradeHistory.js';
import { attachPresenceToUsers } from '../lib/presence.js';
import { verifyAuthToken } from '../lib/authSessions.js';
import {
  createMessage,
  listMessages,
  countUnreadForIdentity,
  getThreadById,
  getOrCreateThread,
  unhideThread,
} from '../lib/chat.js';
import { chatImageUpload } from './chat.js';
import { notifyChatParticipantPush } from '../lib/chatPush.js';
import { maskPhone, withMaskedPhone } from '../lib/maskPhone.js';

const router = Router();

async function requireStaff(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No token provided' });
  try {
    const payload = await verifyAuthToken(token);
    const rows = await query(
      `SELECT id, role, status FROM users WHERE id = ? LIMIT 1`,
      [payload.userId]
    );
    const staff = rows?.[0];
    if (!staff || staff.status !== 'approved') {
      return res.status(403).json({ error: 'Staff account is inactive' });
    }
    if (staff.role !== 'sales' && staff.role !== 'rm') {
      return res.status(403).json({ error: 'Staff access required' });
    }
    req.staff = { ...payload, userId: staff.id, role: staff.role };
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
        error: 'This session was logged out because the device limit was reached.',
        code: 'SESSION_REVOKED',
      });
    }
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

router.use(requireStaff);

async function checkUserVisibility(userId, staffRole, staffId) {
  const users = await query(
    `SELECT visible_to_sales, visible_to_rm, assigned_rm_id, role
     FROM users WHERE id = ? LIMIT 1`,
    [userId]
  );
  if (!users.length) return false;
  const user = users[0];
  if (user.role !== 'user') return false;
  if (staffRole === 'sales') {
    return Number(user.visible_to_sales) === 1;
  }
  if (staffRole === 'rm') {
    return user.assigned_rm_id != null && Number(user.assigned_rm_id) === Number(staffId);
  }
  return false;
}

/** SQL fragment + params so staff only sees clients they are allowed to view. */
function visibilityWhere(role, staffId, alias = null) {
  const c = (col) => (alias ? `${alias}.${col}` : col);
  if (role === 'sales') {
    return {
      sql: `${c('role')} = 'user' AND ${c('visible_to_sales')} = 1`,
      params: [],
    };
  }
  return {
    sql: `${c('assigned_rm_id')} = ? AND ${c('role')} = 'user'`,
    params: [staffId],
  };
}

function periodStartSql(period) {
  const p = String(period || '7d').toLowerCase();
  if (p === 'today') return 'CURDATE()';
  if (p === '30d') return 'DATE_SUB(NOW(), INTERVAL 30 DAY)';
  if (p === '90d') return 'DATE_SUB(NOW(), INTERVAL 90 DAY)';
  if (p === 'all') return null;
  return 'DATE_SUB(NOW(), INTERVAL 7 DAY)'; // 7d default
}

/* ─── GET /api/staff/stats ───────────────────────────────────── */
router.get('/stats', async (req, res) => {
  try {
    const role = req.staff.role;
    const staffId = req.staff.userId;
    const vis = visibilityWhere(role, staffId);
    const period = String(req.query.period || '7d').toLowerCase();
    const periodStart = periodStartSql(period);

    const usersCountRows = await query(
      `SELECT COUNT(*) AS count FROM users WHERE ${vis.sql}`,
      vis.params
    );
    const totalUsers = Number(usersCountRows[0]?.count) || 0;

    let newRegistrations = 0;
    if (periodStart) {
      const regRows = await query(
        `SELECT COUNT(*) AS count FROM users
         WHERE ${vis.sql} AND created_at >= ${periodStart}`,
        vis.params
      );
      newRegistrations = Number(regRows[0]?.count) || 0;
    } else {
      newRegistrations = totalUsers;
    }

    const presenceRows = await query(
      `SELECT id, last_seen_at AS lastSeenAt
       FROM users WHERE ${vis.sql}`,
      vis.params
    );
    const visibleWithPresence = attachPresenceToUsers(presenceRows || []);
    const onlineUsers = visibleWithPresence.filter((u) => u.isOnline).length;
    const offlineUsers = Math.max(0, totalUsers - onlineUsers);

    const visU = visibilityWhere(role, staffId, 'u');
    const neverDepositedRows = await query(
      `SELECT COUNT(*) AS count FROM users u
       WHERE ${visU.sql}
         AND NOT EXISTS (
           SELECT 1 FROM deposit_requests dr
           WHERE dr.user_id = u.id AND dr.status = 'completed'
         )`,
      visU.params
    );
    const neverDeposited = Number(neverDepositedRows[0]?.count) || 0;

    const hasDepositedRows = await query(
      `SELECT COUNT(DISTINCT u.id) AS count FROM users u
       JOIN deposit_requests dr ON dr.user_id = u.id AND dr.status = 'completed'
       WHERE ${visU.sql}`,
      visU.params
    );
    const hasDeposited = Number(hasDepositedRows[0]?.count) || 0;

    res.json({
      stats: {
        totalUsers,
        onlineUsers,
        offlineUsers,
        newRegistrations,
        period,
        neverDeposited,
        hasDeposited,
      },
    });
  } catch (err) {
    console.error('[staff/stats] error:', err);
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({ error: 'Run migration 113: node backend/scripts/run-migration-113.js' });
    }
    res.status(500).json({ error: 'Failed to fetch staff statistics' });
  }
});

/* ─── GET /api/staff/users ───────────────────────────────────── */
router.get('/users', async (req, res) => {
  try {
    const role = req.staff.role;
    const staffId = req.staff.userId;
    const vis = visibilityWhere(role, staffId, 'u');
    const { search = '', filter = '', period = '', status = '', online = '' } = req.query;
    const periodStart = period ? periodStartSql(period) : null;

    let sql = `
      SELECT u.id, u.name, u.email, u.phone, u.role, u.status,
             u.client_id AS clientId,
             u.kyc_status AS kycStatus,
             u.created_at AS createdAt,
             u.last_seen_at AS lastSeenAt,
             u.main_wallet_balance AS mainWalletBalance,
             EXISTS (
               SELECT 1 FROM deposit_requests dr
               WHERE dr.user_id = u.id AND dr.status = 'completed'
             ) AS hasDeposited,
             (
               SELECT COUNT(*) FROM deposit_requests dr
               WHERE dr.user_id = u.id AND dr.status = 'completed'
             ) AS depositCount,
             (
               SELECT MAX(dr.completed_at) FROM deposit_requests dr
               WHERE dr.user_id = u.id AND dr.status = 'completed'
             ) AS lastDepositAt
      FROM users u
      WHERE ${vis.sql}`;
    const params = [...vis.params];

    if (search.trim()) {
      const q = `%${search.trim()}%`;
      sql += ` AND (u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR u.client_id LIKE ? OR CAST(u.id AS CHAR) = ?)`;
      params.push(q, q, q, q, search.trim());
    }

    if (status && ['pending', 'approved', 'rejected'].includes(String(status))) {
      sql += ` AND u.status = ?`;
      params.push(String(status));
    }

    if (periodStart) {
      sql += ` AND u.created_at >= ${periodStart}`;
    }

    const f = String(filter || '').toLowerCase();
    if (f === 'never_deposited') {
      sql += ` AND NOT EXISTS (
        SELECT 1 FROM deposit_requests dr
        WHERE dr.user_id = u.id AND dr.status = 'completed'
      )`;
    } else if (f === 'has_deposited') {
      sql += ` AND EXISTS (
        SELECT 1 FROM deposit_requests dr
        WHERE dr.user_id = u.id AND dr.status = 'completed'
      )`;
    } else if (f === 'pending_kyc') {
      sql += ` AND (u.kyc_status IS NULL OR u.kyc_status = 0)`;
    } else if (f === 'zero_balance') {
      sql += ` AND COALESCE(u.main_wallet_balance, 0) <= 0`;
    }

    sql += ' ORDER BY u.created_at DESC LIMIT 500';
    const users = attachPresenceToUsers(await query(sql, params));
    const onlineCount = users.filter((u) => u.isOnline).length;
    const offlineCount = Math.max(0, users.length - onlineCount);
    const filteredUsers =
      String(online) === '1'
        ? users.filter((u) => u.isOnline)
        : String(online) === '0'
          ? users.filter((u) => !u.isOnline)
          : users;
    res.json({
      users: (filteredUsers || []).map((u) => ({
        ...withMaskedPhone(u, ['phone']),
        hasDeposited: !!Number(u.hasDeposited),
        depositCount: Number(u.depositCount) || 0,
        mainWalletBalance: Number(u.mainWalletBalance) || 0,
      })),
      totalCount: users.length,
      onlineCount,
      offlineCount,
    });
  } catch (err) {
    console.error('[staff/users] error:', err);
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({ error: 'Run migration 113: node backend/scripts/run-migration-113.js' });
    }
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

/* ─── GET /api/staff/users/:id ──────────────────────────────── */
router.get('/users/:id', async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const hasAccess = await checkUserVisibility(userId, req.staff.role, req.staff.userId);
    if (!hasAccess) return res.status(403).json({ error: 'Access denied' });

    const rows = await query(
      `SELECT id, name, email, phone, role, status, kyc_status AS kycStatus,
              client_id AS clientId,
              main_wallet_balance AS mainWalletBalance, options_balance AS optionsBalance, stocks_balance AS stocksBalance,
              enable_withdrawals AS enableWithdrawals,
              enable_deposits AS enableDeposits,
              created_at AS createdAt
       FROM users WHERE id = ?`,
      [userId]
    );

    if (!rows.length) return res.status(404).json({ error: 'User not found' });
    res.json({ user: withMaskedPhone(rows[0], ['phone']) });
  } catch (err) {
    console.error('[staff/user-detail] error:', err);
    res.status(500).json({ error: 'Failed to fetch user details' });
  }
});

/* ─── GET /api/staff/users/:id/comments ──────────────────────── */
router.get('/users/:id/comments', async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const hasAccess = await checkUserVisibility(userId, req.staff.role, req.staff.userId);
    if (!hasAccess) return res.status(403).json({ error: 'Access denied' });

    const comments = await query(
      `SELECT uc.id, uc.comment, uc.created_at AS createdAt, uc.author_id AS authorId, u.name AS authorName, u.role AS authorRole 
       FROM user_comments uc 
       JOIN users u ON u.id = uc.author_id 
       WHERE uc.user_id = ? 
       ORDER BY uc.created_at DESC`,
      [userId]
    );
    res.json({ comments });
  } catch (err) {
    console.error('[staff/comments/get] error:', err);
    res.status(500).json({ error: 'Failed to fetch user comments' });
  }
});

/* ─── POST /api/staff/users/:id/comments ─────────────────────── */
router.post('/users/:id/comments', async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const hasAccess = await checkUserVisibility(userId, req.staff.role, req.staff.userId);
    if (!hasAccess) return res.status(403).json({ error: 'Access denied' });

    const { comment } = req.body;
    if (!comment || !comment.trim()) {
      return res.status(400).json({ error: 'Comment content cannot be empty' });
    }

    await query(
      `INSERT INTO user_comments (user_id, author_id, comment) VALUES (?, ?, ?)`,
      [userId, req.staff.userId, comment.trim()]
    );

    res.json({ success: true });
  } catch (err) {
    console.error('[staff/comments/post] error:', err);
    res.status(500).json({ error: 'Failed to add comment' });
  }
});

/* ─── GET /api/staff/users/:id/deposit-history ──────────────── */
router.get('/users/:id/deposit-history', async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const hasAccess = await checkUserVisibility(userId, req.staff.role, req.staff.userId);
    if (!hasAccess) return res.status(403).json({ error: 'Access denied' });

    const depositRequests = await query(
      `SELECT id, amount, status, payment_reference AS paymentReference, screenshot_url AS screenshotUrl, rejection_note AS rejectionNote,
              created_at AS createdAt, completed_at AS completedAt
       FROM deposit_requests 
       WHERE user_id = ? 
       ORDER BY created_at DESC`,
      [userId]
    );
    res.json({ depositRequests });
  } catch (err) {
    console.error('[staff/deposit-history] error:', err);
    res.status(500).json({ error: 'Failed to fetch deposit history' });
  }
});

/* ─── GET /api/staff/users/:id/withdrawal-history ────────────── */
router.get('/users/:id/withdrawal-history', async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const hasAccess = await checkUserVisibility(userId, req.staff.role, req.staff.userId);
    if (!hasAccess) return res.status(403).json({ error: 'Access denied' });

    const withdrawalRequests = await query(
      `SELECT id, amount, status, upi_id AS upiId, rejection_note AS rejectionNote,
              created_at AS createdAt, completed_at AS completedAt
       FROM withdrawal_requests 
       WHERE user_id = ? 
       ORDER BY created_at DESC`,
      [userId]
    );
    res.json({ withdrawalRequests });
  } catch (err) {
    console.error('[staff/withdrawal-history] error:', err);
    res.status(500).json({ error: 'Failed to fetch withdrawal history' });
  }
});

/* ─── GET /api/staff/users/:id/trade-history ─────────────────── */
router.get('/users/:id/trade-history', async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const hasAccess = await checkUserVisibility(userId, req.staff.role, req.staff.userId);
    if (!hasAccess) return res.status(403).json({ error: 'Access denied' });

    const result = await fetchAdminTradeHistory(query, {
      userId,
      search: req.query.search || '',
      status: req.query.status || 'all',
      segment: req.query.segment || 'all',
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json(result);
  } catch (err) {
    console.error('[staff/trade-history] error:', err);
    res.status(500).json({ error: 'Failed to fetch trade history' });
  }
});

function validDate(value) {
  const v = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v;
}

function validTime(value) {
  if (value == null || value === '') return null;
  const v = String(value).trim();
  return /^\d{2}:\d{2}$/.test(v) && v <= '23:59' ? `${v}:00` : null;
}

function followUpSelect(visSql) {
  return `
    SELECT f.id, f.user_id AS userId, f.creator_id AS creatorId,
           DATE_FORMAT(f.scheduled_date, '%Y-%m-%d') AS scheduledDate,
           TIME_FORMAT(f.scheduled_time, '%H:%i') AS scheduledTime,
           f.summary, f.status, f.completed_at AS completedAt,
           f.created_at AS createdAt, f.updated_at AS updatedAt,
           u.name AS userName, u.email AS userEmail, u.phone AS userPhone,
           CASE
             WHEN f.status = 'pending'
              AND f.scheduled_date < DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))
             THEN 1 ELSE 0
           END AS isOverdue,
           (
             SELECT a.note FROM staff_follow_up_activity a
             WHERE a.follow_up_id = f.id AND a.note IS NOT NULL AND TRIM(a.note) <> ''
             ORDER BY a.created_at DESC, a.id DESC LIMIT 1
           ) AS latestNote
    FROM staff_follow_ups f
    JOIN users u ON u.id = f.user_id
    WHERE f.creator_id = ? AND ${visSql}`;
}

async function loadOwnedFollowUp(id, staff, executor = query, { lock = false } = {}) {
  const vis = visibilityWhere(staff.role, staff.userId, 'u');
  const rows = await executor(
    `${followUpSelect(vis.sql)} AND f.id = ? ${lock ? 'FOR UPDATE' : ''}`,
    [staff.userId, ...vis.params, id]
  );
  const row = rows?.[0] || null;
  return row ? withMaskedPhone(row, ['userPhone']) : null;
}

/* ─── Staff follow-up calendar ───────────────────────────────── */
router.post('/users/:id/follow-ups', async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!(await checkUserVisibility(userId, req.staff.role, req.staff.userId))) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const scheduledDate = validDate(req.body?.scheduledDate);
    const rawTime = req.body?.scheduledTime;
    const scheduledTime = validTime(rawTime);
    const summary = String(req.body?.summary || req.body?.note || '').trim();
    if (!scheduledDate) return res.status(400).json({ error: 'Choose a valid follow-up date' });
    if (rawTime && !scheduledTime) return res.status(400).json({ error: 'Choose a valid time' });
    if (!summary) return res.status(400).json({ error: 'Follow-up note is required' });
    if (summary.length > 500) return res.status(400).json({ error: 'Note must be 500 characters or less' });

    const conn = await getConnection();
    try {
      await conn.beginTransaction();
      const [result] = await conn.execute(
        `INSERT INTO staff_follow_ups
          (user_id, creator_id, scheduled_date, scheduled_time, summary)
         VALUES (?, ?, ?, ?, ?)`,
        [userId, req.staff.userId, scheduledDate, scheduledTime, summary]
      );
      await conn.execute(
        `INSERT INTO staff_follow_up_activity
          (follow_up_id, actor_id, action, note, to_scheduled_date, to_scheduled_time)
         VALUES (?, ?, 'created', ?, ?, ?)`,
        [result.insertId, req.staff.userId, summary, scheduledDate, scheduledTime]
      );
      await conn.commit();
      const followUp = await loadOwnedFollowUp(result.insertId, req.staff);
      res.status(201).json({ followUp });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[staff/follow-ups/create]', err);
    res.status(500).json({ error: 'Failed to schedule follow-up' });
  }
});

router.get('/users/:id/follow-ups', async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!(await checkUserVisibility(userId, req.staff.role, req.staff.userId))) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const vis = visibilityWhere(req.staff.role, req.staff.userId, 'u');
    const rows = await query(
      `${followUpSelect(vis.sql)} AND f.user_id = ?
       ORDER BY
         CASE WHEN f.status = 'pending' THEN 0 ELSE 1 END,
         CASE WHEN f.status = 'pending' THEN f.scheduled_date END ASC,
         CASE WHEN f.status = 'pending' THEN f.scheduled_time END ASC,
         CASE WHEN f.status <> 'pending' THEN f.scheduled_date END DESC,
         f.id DESC
       LIMIT 100`,
      [req.staff.userId, ...vis.params, userId]
    );
    res.json({ followUps: (rows || []).map((r) => withMaskedPhone(r, ['userPhone'])) });
  } catch (err) {
    console.error('[staff/follow-ups/user-list]', err);
    res.status(500).json({ error: 'Failed to load follow-ups' });
  }
});

router.get('/follow-ups/counts', async (req, res) => {
  try {
    const from = validDate(req.query.from);
    const to = validDate(req.query.to);
    if (!from || !to || from > to) {
      return res.status(400).json({ error: 'Valid from and to dates are required' });
    }
    const vis = visibilityWhere(req.staff.role, req.staff.userId, 'u');
    const rows = await query(
      `SELECT DATE_FORMAT(f.scheduled_date, '%Y-%m-%d') AS date,
              COUNT(*) AS total,
              SUM(f.status = 'pending') AS pending,
              SUM(f.status = 'completed') AS completed
       FROM staff_follow_ups f
       JOIN users u ON u.id = f.user_id
       WHERE f.creator_id = ? AND ${vis.sql}
         AND f.scheduled_date BETWEEN ? AND ?
         AND f.status <> 'cancelled'
       GROUP BY f.scheduled_date
       ORDER BY f.scheduled_date`,
      [req.staff.userId, ...vis.params, from, to]
    );
    const overdueRows = await query(
      `SELECT COUNT(*) AS cnt
       FROM staff_follow_ups f
       JOIN users u ON u.id = f.user_id
       WHERE f.creator_id = ? AND ${vis.sql}
         AND f.status = 'pending'
         AND f.scheduled_date < DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))`,
      [req.staff.userId, ...vis.params]
    );
    res.json({
      counts: (rows || []).map((r) => ({
        date: r.date,
        total: Number(r.total) || 0,
        pending: Number(r.pending) || 0,
        completed: Number(r.completed) || 0,
      })),
      overdueCount: Number(overdueRows?.[0]?.cnt) || 0,
    });
  } catch (err) {
    console.error('[staff/follow-ups/counts]', err);
    res.status(500).json({ error: 'Failed to load follow-up counts' });
  }
});

router.get('/follow-ups', async (req, res) => {
  try {
    const date = validDate(req.query.date);
    const from = validDate(req.query.from);
    const to = validDate(req.query.to);
    const status = String(req.query.status || 'all');
    if (!date && (!from || !to)) {
      return res.status(400).json({ error: 'Provide a date or date range' });
    }
    const vis = visibilityWhere(req.staff.role, req.staff.userId, 'u');
    let sql = followUpSelect(vis.sql);
    const params = [req.staff.userId, ...vis.params];
    if (date) {
      sql += ' AND f.scheduled_date = ?';
      params.push(date);
    } else {
      sql += ' AND f.scheduled_date BETWEEN ? AND ?';
      params.push(from, to);
    }
    if (['pending', 'completed', 'cancelled'].includes(status)) {
      sql += ' AND f.status = ?';
      params.push(status);
    } else if (status !== 'all') {
      return res.status(400).json({ error: 'Invalid status' });
    }
    sql += ` ORDER BY
      CASE WHEN f.scheduled_time IS NULL THEN 1 ELSE 0 END,
      f.scheduled_time ASC, f.created_at ASC LIMIT 500`;
    const rows = await query(sql, params);
    res.json({ followUps: (rows || []).map((r) => withMaskedPhone(r, ['userPhone'])) });
  } catch (err) {
    console.error('[staff/follow-ups/list]', err);
    res.status(500).json({ error: 'Failed to load follow-ups' });
  }
});

router.get('/follow-ups/:id/activity', async (req, res) => {
  try {
    const followUp = await loadOwnedFollowUp(Number(req.params.id), req.staff);
    if (!followUp) return res.status(404).json({ error: 'Follow-up not found' });
    const activity = await query(
      `SELECT a.id, a.action, a.note,
              DATE_FORMAT(a.from_scheduled_date, '%Y-%m-%d') AS fromScheduledDate,
              TIME_FORMAT(a.from_scheduled_time, '%H:%i') AS fromScheduledTime,
              DATE_FORMAT(a.to_scheduled_date, '%Y-%m-%d') AS toScheduledDate,
              TIME_FORMAT(a.to_scheduled_time, '%H:%i') AS toScheduledTime,
              a.created_at AS createdAt, u.name AS actorName
       FROM staff_follow_up_activity a
       JOIN users u ON u.id = a.actor_id
       WHERE a.follow_up_id = ?
       ORDER BY a.created_at DESC, a.id DESC`,
      [followUp.id]
    );
    res.json({ followUp, activity: activity || [] });
  } catch (err) {
    console.error('[staff/follow-ups/activity]', err);
    res.status(500).json({ error: 'Failed to load follow-up activity' });
  }
});

router.post('/follow-ups/:id/notes', async (req, res) => {
  try {
    const followUp = await loadOwnedFollowUp(Number(req.params.id), req.staff);
    if (!followUp) return res.status(404).json({ error: 'Follow-up not found' });
    const note = String(req.body?.note || '').trim();
    if (!note) return res.status(400).json({ error: 'Note is required' });
    await query(
      `INSERT INTO staff_follow_up_activity (follow_up_id, actor_id, action, note)
       VALUES (?, ?, 'note', ?)`,
      [followUp.id, req.staff.userId, note]
    );
    res.status(201).json({ success: true });
  } catch (err) {
    console.error('[staff/follow-ups/note]', err);
    res.status(500).json({ error: 'Failed to add note' });
  }
});

router.patch('/follow-ups/:id', async (req, res) => {
  const action = String(req.body?.action || '').toLowerCase();
  if (!['complete', 'reschedule', 'reopen', 'cancel'].includes(action)) {
    return res.status(400).json({ error: 'Invalid follow-up action' });
  }
  const conn = await getConnection();
  try {
    await conn.beginTransaction();
    const execute = async (sql, params) => {
      const [rows] = await conn.execute(sql, params);
      return rows;
    };
    const followUp = await loadOwnedFollowUp(Number(req.params.id), req.staff, execute, { lock: true });
    if (!followUp) {
      await conn.rollback();
      return res.status(404).json({ error: 'Follow-up not found' });
    }
    const note = String(req.body?.note || '').trim() || null;
    let activityAction = action === 'complete' ? 'completed' : action === 'cancel' ? 'cancelled' : action;
    let nextDate = followUp.scheduledDate;
    let nextTime = followUp.scheduledTime ? `${followUp.scheduledTime}:00` : null;

    if (action === 'complete') {
      await conn.execute(
        `UPDATE staff_follow_ups SET status = 'completed', completed_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [followUp.id]
      );
    } else if (action === 'cancel') {
      await conn.execute(
        `UPDATE staff_follow_ups SET status = 'cancelled', completed_at = NULL WHERE id = ?`,
        [followUp.id]
      );
    } else if (action === 'reopen') {
      await conn.execute(
        `UPDATE staff_follow_ups SET status = 'pending', completed_at = NULL WHERE id = ?`,
        [followUp.id]
      );
    } else {
      nextDate = validDate(req.body?.scheduledDate);
      const rawTime = req.body?.scheduledTime;
      nextTime = validTime(rawTime);
      if (!nextDate || (rawTime && !nextTime)) {
        await conn.rollback();
        return res.status(400).json({ error: 'Choose a valid date and time' });
      }
      await conn.execute(
        `UPDATE staff_follow_ups
         SET scheduled_date = ?, scheduled_time = ?, status = 'pending', completed_at = NULL
         WHERE id = ?`,
        [nextDate, nextTime, followUp.id]
      );
    }

    await conn.execute(
      `INSERT INTO staff_follow_up_activity
        (follow_up_id, actor_id, action, note,
         from_scheduled_date, from_scheduled_time, to_scheduled_date, to_scheduled_time)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        followUp.id,
        req.staff.userId,
        activityAction,
        note,
        followUp.scheduledDate,
        followUp.scheduledTime ? `${followUp.scheduledTime}:00` : null,
        nextDate,
        nextTime,
      ]
    );
    await conn.commit();
    res.json({ followUp: await loadOwnedFollowUp(followUp.id, req.staff) });
  } catch (err) {
    await conn.rollback();
    console.error('[staff/follow-ups/update]', err);
    res.status(500).json({ error: 'Failed to update follow-up' });
  } finally {
    conn.release();
  }
});

async function checkThreadVisibility(threadId, staff) {
  const thread = await getThreadById(threadId);
  if (!thread) return null;
  if (thread.participantType !== 'user') return null;
  const isVisible = await checkUserVisibility(thread.participantId, staff.role, staff.userId);
  if (!isVisible) return null;
  return withMaskedPhone(thread, ['participantPhone', 'phone']);
}

/* ─── STAFF CHAT ────────────────────────────────────────────── */

/** Start (or reopen) a chat with an assigned client — staff can message first. */
router.post('/chat/threads', async (req, res) => {
  try {
    const userId = Number(req.body?.userId);
    if (!Number.isFinite(userId) || userId <= 0) {
      return res.status(400).json({ error: 'userId is required' });
    }
    const hasAccess = await checkUserVisibility(userId, req.staff.role, req.staff.userId);
    if (!hasAccess) {
      return res.status(403).json({ error: 'You can only chat with your assigned clients' });
    }

    const userRows = await query(
      `SELECT id, name, email, phone, client_id AS clientId, status, role
       FROM users WHERE id = ? LIMIT 1`,
      [userId]
    );
    const user = userRows?.[0];
    if (!user || user.role !== 'user') {
      return res.status(404).json({ error: 'Client not found' });
    }

    let thread = await getOrCreateThread('user', userId);
    if (thread?.id) {
      await unhideThread(thread.id).catch(() => {});
      thread = (await getThreadById(thread.id)) || thread;
    }

    res.json({
      thread: {
        ...thread,
        participantName: user.name,
        participantEmail: user.email,
        participantPhone: maskPhone(user.phone),
        clientId: user.clientId,
        lastMessage: thread?.lastMessage || null,
        unreadCount: 0,
      },
    });
  } catch (err) {
    console.error('[staff/chat/threads POST]', err);
    res.status(500).json({ error: err.message || 'Failed to start chat' });
  }
});

router.get('/chat/threads', async (req, res) => {
  try {
    const role = req.staff.role;
    const vis = visibilityWhere(role, req.staff.userId, 'u');
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const offset = (page - 1) * limit;
    const term = String(req.query.search || '').trim();

    let where = `t.hidden_at IS NULL AND t.participant_type = 'user' AND ${vis.sql}`;
    const params = [...vis.params];

    if (term) {
      const like = `%${term}%`;
      where += ` AND (u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR u.client_id LIKE ?)`;
      params.push(like, like, like, like);
    }

    const baseFrom = `
      FROM chat_threads t
      INNER JOIN users u ON t.participant_type = 'user' AND u.id = t.participant_id
      LEFT JOIN chat_messages lm ON lm.id = (
        SELECT m2.id FROM chat_messages m2 WHERE m2.thread_id = t.id ORDER BY m2.id DESC LIMIT 1
      )`;

    const [countRows, threadRows] = await Promise.all([
      query(`SELECT COUNT(*) AS total ${baseFrom} WHERE ${where}`, params),
      query(
        `SELECT t.id, t.participant_type AS participantType, t.participant_id AS participantId,
                t.last_message_at AS lastMessageAt, t.created_at AS createdAt,
                u.name AS participantName,
                u.email AS participantEmail,
                u.phone AS participantPhone,
                u.client_id AS clientId,
                lm.body AS lastMessage, lm.sender_role AS lastSenderRole,
                lm.attachment_url AS lastAttachmentUrl,
                (SELECT COUNT(*) FROM chat_messages m
                 WHERE m.thread_id = t.id AND m.sender_role = 'user' AND m.read_at IS NULL) AS unreadCount
         ${baseFrom}
         WHERE ${where}
         ORDER BY COALESCE(t.last_message_at, t.created_at) DESC
         LIMIT ${limit} OFFSET ${offset}`,
        params
      ),
    ]);

    const total = Number(countRows?.[0]?.total) || 0;
    const threads = (threadRows || []).map((r) => {
      if (r.lastAttachmentUrl && !r.lastMessage) {
        r.lastMessage = '[Image]';
      }
      return withMaskedPhone(r, ['participantPhone']);
    });

    res.json({ threads, total, page, limit });
  } catch (err) {
    console.error('[staff/chat/threads]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch threads' });
  }
});

router.get('/chat/threads/:id/messages', async (req, res) => {
  try {
    const thread = await checkThreadVisibility(req.params.id, req.staff);
    if (!thread) return res.status(404).json({ error: 'Thread not found or access denied' });

    const messages = await listMessages(thread.id, {
      limit: req.query.limit,
      beforeId: req.query.before,
      search: req.query.search,
    });
    res.json({ thread, messages });
  } catch (err) {
    console.error('[staff/chat/messages GET]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch messages' });
  }
});

router.post('/chat/threads/:id/messages', async (req, res) => {
  try {
    const thread = await checkThreadVisibility(req.params.id, req.staff);
    if (!thread) return res.status(404).json({ error: 'Thread not found or access denied' });

    const message = await createMessage({
      threadId: thread.id,
      senderRole: 'admin',
      senderId: req.staff.userId,
      body: req.body?.body,
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`chat:thread:${thread.id}`).emit('chat:message', { thread, message });
      io.to('chat:admin').emit('chat:thread_update', { thread, message });
      io.to(`chat:user:${thread.participantId}`).emit('chat:unread', {
        unread: await countUnreadForIdentity({ role: 'user', id: thread.participantId }),
      });
    }

    notifyChatParticipantPush({ thread, message }).catch(() => {});

    res.status(201).json({ message, thread });
  } catch (err) {
    console.error('[staff/chat/messages POST]', err);
    const status = /empty|too long/i.test(err.message) ? 400 : 500;
    res.status(status).json({ error: err.message || 'Failed to send message' });
  }
});

router.post('/chat/threads/:id/upload', async (req, res) => {
  chatImageUpload.single('image')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Upload failed' });
    if (!req.file) return res.status(400).json({ error: 'No image file provided' });

    try {
      const thread = await checkThreadVisibility(req.params.id, req.staff);
      if (!thread) {
        fs.unlink(req.file.path, () => {});
        return res.status(404).json({ error: 'Thread not found or access denied' });
      }

      const attachmentUrl = `/uploads/chat/${req.file.filename}`;
      const caption = String(req.body?.caption || req.body?.body || '').trim();

      const message = await createMessage({
        threadId: thread.id,
        senderRole: 'admin',
        senderId: req.staff.userId,
        body: caption || '',
        attachmentUrl,
        attachmentType: 'image',
      });

      const io = req.app.get('io');
      if (io) {
        io.to(`chat:thread:${thread.id}`).emit('chat:message', { thread, message });
        io.to('chat:admin').emit('chat:thread_update', { thread, message });
        io.to(`chat:user:${thread.participantId}`).emit('chat:unread', {
          unread: await countUnreadForIdentity({ role: 'user', id: thread.participantId }),
        });
      }

      notifyChatParticipantPush({ thread, message }).catch(() => {});

      res.status(201).json({ message, thread });
    } catch (uploadErr) {
      if (req.file?.path) fs.unlink(req.file.path, () => {});
      console.error('[staff/chat/upload]', uploadErr);
      res.status(500).json({ error: uploadErr.message || 'Upload failed' });
    }
  });
});

router.patch('/chat/threads/:id/read', async (req, res) => {
  try {
    const thread = await checkThreadVisibility(req.params.id, req.staff);
    if (!thread) return res.status(404).json({ error: 'Thread not found or access denied' });

    await query(
      `UPDATE chat_messages SET read_at = NOW()
       WHERE thread_id = ? AND sender_role = 'user' AND read_at IS NULL`,
      [thread.id]
    );

    res.json({ success: true });
  } catch (err) {
    console.error('[staff/chat/read]', err);
    res.status(500).json({ error: err.message || 'Failed to mark as read' });
  }
});

export default router;

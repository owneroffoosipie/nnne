/**
 * Admin / Super Admin auth + granular permissions.
 * super_admin: full access
 * admin: only permissions toggled on in admin_permissions (defaults applied if missing)
 */
import jwt from 'jsonwebtoken';
import { query } from '../db/index.js';
import { verifyAuthToken } from '../lib/authSessions.js';

const JWT_SECRET = process.env.JWT_SECRET || 'change-me-in-production';

/** All toggleable admin powers (super_admin always has every key). */
export const ADMIN_PERMISSION_DEFS = [
  { key: 'overview', label: 'Overview dashboard', group: 'Core', defaultOn: true },
  { key: 'users', label: 'Users — view, edit & delete accounts', group: 'Core', defaultOn: true },
  { key: 'deposits', label: 'Deposit requests', group: 'Core', defaultOn: true },
  { key: 'withdrawals', label: 'Withdrawal requests', group: 'Core', defaultOn: true },
  { key: 'kyc', label: 'KYC requests', group: 'Core', defaultOn: true },
  { key: 'chat', label: 'Live chat', group: 'Support', defaultOn: false },
  { key: 'distributors', label: 'Distributors', group: 'Support', defaultOn: false },
  { key: 'staff_sales', label: 'Sales staff list', group: 'Support', defaultOn: false },
  { key: 'staff_rm', label: 'RM staff list', group: 'Support', defaultOn: false },
  { key: 'fd_plans', label: 'Algo bots', group: 'Algo Trading', defaultOn: false },
  { key: 'fd_investments', label: 'User bots', group: 'Algo Trading', defaultOn: false },
  { key: 'instruments', label: 'Instruments (all markets)', group: 'Trading', defaultOn: false },
  { key: 'positions', label: 'Open positions', group: 'Trading', defaultOn: false },
  { key: 'trade_history', label: 'Trade history & orders', group: 'Trading', defaultOn: false },
  { key: 'group_trading', label: 'Group trading analysis', group: 'Trading', defaultOn: false },
  { key: 'market_holidays', label: 'Market holidays', group: 'System', defaultOn: false },
  { key: 'settings', label: 'App settings', group: 'System', defaultOn: false },
  { key: 'services', label: 'Tick / GTT / monitor controls', group: 'System', defaultOn: false },
  { key: 'crm_integration', label: 'CRM API integration (Zoho, etc.)', group: 'System', defaultOn: false },
  { key: 'website_crm', label: 'Website CRM API & webhooks', group: 'System', defaultOn: true },
];

export const ADMIN_PERMISSION_KEYS = ADMIN_PERMISSION_DEFS.map((d) => d.key);

export function isAdminRole(role) {
  return role === 'admin' || role === 'super_admin';
}

export function defaultPermissionMap() {
  const map = {};
  for (const d of ADMIN_PERMISSION_DEFS) {
    map[d.key] = !!d.defaultOn;
  }
  return map;
}

export function fullPermissionMap() {
  const map = {};
  for (const d of ADMIN_PERMISSION_DEFS) {
    map[d.key] = true;
  }
  return map;
}

export async function loadAdminPermissions(userId, role) {
  if (role === 'super_admin') return fullPermissionMap();

  const map = defaultPermissionMap();
  try {
    const rows = await query(
      'SELECT permission_key AS k, enabled FROM admin_permissions WHERE user_id = ?',
      [userId]
    );
    for (const row of rows || []) {
      if (ADMIN_PERMISSION_KEYS.includes(row.k)) {
        map[row.k] = Number(row.enabled) === 1;
      }
    }
  } catch (err) {
    // Table missing before migration — fall back to defaults
    if (err?.code !== 'ER_NO_SUCH_TABLE') console.error('[adminAuth] load permissions', err.message);
  }
  return map;
}

export async function ensureDefaultPermissions(userId) {
  const defaults = defaultPermissionMap();
  for (const [key, enabled] of Object.entries(defaults)) {
    await query(
      `INSERT INTO admin_permissions (user_id, permission_key, enabled)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE permission_key = permission_key`,
      [userId, key, enabled ? 1 : 0]
    );
  }
  return loadAdminPermissions(userId, 'admin');
}

export async function setAdminPermission(userId, key, enabled) {
  if (!ADMIN_PERMISSION_KEYS.includes(key)) {
    throw new Error('Invalid permission key');
  }
  await query(
    `INSERT INTO admin_permissions (user_id, permission_key, enabled)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE enabled = VALUES(enabled)`,
    [userId, key, enabled ? 1 : 0]
  );
}

export async function setAdminPermissionsBulk(userId, permissions = {}) {
  for (const key of ADMIN_PERMISSION_KEYS) {
    if (Object.prototype.hasOwnProperty.call(permissions, key)) {
      await setAdminPermission(userId, key, !!permissions[key]);
    }
  }
  return loadAdminPermissions(userId, 'admin');
}

/**
 * Express middleware: JWT must be admin or super_admin.
 * Attaches req.admin = { userId, role, email, permissions }
 */
export function requireAdmin(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No token provided' });

  (async () => {
    try {
      const payload = await verifyAuthToken(token);
      // Allow tokens minted before role rename; final role comes from DB.
      if (!isAdminRole(payload.role)) {
        return res.status(403).json({ error: 'Admin access required' });
      }
      const userId = Number(payload.userId);
      let role = payload.role;
      let email = payload.email;
      try {
        const rows = await query(
          `SELECT role, email, status FROM users WHERE id = ? LIMIT 1`,
          [userId]
        );
        if (!rows.length) return res.status(401).json({ error: 'User not found' });
        if (!isAdminRole(rows[0].role)) {
          return res.status(403).json({ error: 'Admin access required' });
        }
        if (rows[0].status === 'rejected') {
          return res.status(403).json({ error: 'Account deactivated' });
        }
        role = rows[0].role;
        email = rows[0].email || email;
      } catch (err) {
        console.error('[requireAdmin] db role lookup', err.message);
      }
      const permissions = await loadAdminPermissions(userId, role);
      req.admin = {
        userId,
        role,
        email,
        permissions,
      };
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
  })().catch((err) => {
    console.error('[requireAdmin]', err);
    res.status(500).json({ error: 'Auth failed' });
  });
}

export function requireSuperAdmin(req, res, next) {
  requireAdmin(req, res, () => {
    if (req.admin?.role !== 'super_admin') {
      return res.status(403).json({ error: 'Super admin access required' });
    }
    next();
  });
}

/** Super admin or admin with Users permission — for destructive user actions. */
export function requireAdminUsersDestructive(req, res, next) {
  requireAdmin(req, res, () => {
    if (req.admin?.role === 'super_admin') return next();
    if (req.admin.permissions?.users) return next();
    return res.status(403).json({
      error: 'Permission denied — Users access required to delete accounts or clear trading history',
      required: ['users'],
    });
  });
}

/** Require one or more permission keys (OR). Super admin always passes. */
export function requirePermission(...keys) {
  return (req, res, next) => {
    requireAdmin(req, res, () => {
      if (req.admin.role === 'super_admin') return next();
      const ok = keys.some((k) => req.admin.permissions?.[k]);
      if (!ok) {
        return res.status(403).json({ error: 'Permission denied', required: keys });
      }
      next();
    });
  };
}

/**
 * Map /api/admin path segments to permission keys.
 * Used as a catch-all after requireAdmin for routes that don't set their own.
 */
export function permissionForAdminPath(pathname) {
  const p = String(pathname || '').replace(/^\/+/, '');
  if (!p || p === 'me' || p.startsWith('me/') || p === 'nav-counts') return 'overview';
  if (p === 'stats') return 'overview';
  if (p.startsWith('admins')) return null; // super_admin only — handled separately
  if (p.startsWith('presence')) return 'users';
  if (p.startsWith('notifications')) return 'users';
  if (p.startsWith('users') || p.startsWith('ip-') || p.startsWith('crm-notes')) return 'users';
  if (p.startsWith('deposit')) return 'deposits';
  if (p.startsWith('withdrawal') || p.startsWith('referral-transfer')) return 'withdrawals';
  if (p.startsWith('distributor-withdrawal')) return 'distributors';
  if (p.startsWith('kyc')) return 'kyc';
  if (p.startsWith('chat')) return 'chat';
  if (p.startsWith('distributor')) return 'distributors';
  if (p.startsWith('fd-plan')) return 'fd_plans';
  if (p.startsWith('fd-invest')) return 'fd_investments';
  if (
    p.startsWith('option-position')
    || p.startsWith('stock-position')
    || p.startsWith('crypto-position')
    || p.startsWith('international-position')
    || p.startsWith('us-stock-position')
    || p === 'positions'
  ) return 'positions';
  if (p.startsWith('trade-history') || p.startsWith('orders') || p.startsWith('pending-orders')) return 'trade_history';
  if (p.startsWith('group-trading')) return 'group_trading';
  if (p.startsWith('market-holiday')) return 'market_holidays';
  if (
    p.startsWith('tick-service') ||
    p.startsWith('crypto-tick') ||
    p.startsWith('lse-tick') ||
    p.startsWith('gtt-service') ||
    p.startsWith('portfolio-monitor') ||
    p.startsWith('carry-forward')
  ) {
    return 'services';
  }
  if (
    p === 'homepage-banners'
    || p.startsWith('homepage-banners/')
    || p === 'upload/homepage-banner'
  ) {
    return 'overview';
  }
  if (p.startsWith('settings') || p.startsWith('trading-tax') || p.startsWith('upload') || p.startsWith('market-status') || p.startsWith('faqs') || p.startsWith('landing-chat')) {
    return 'settings';
  }
  if (p.startsWith('instrument-lot-limits')) return 'instruments';
  if (p.startsWith('website-crm')) return 'website_crm';
  if (p.startsWith('crm-integration')) return 'crm_integration';
  if (p.startsWith('crm')) return 'crm_integration';
  return 'overview';
}

export function enforceAdminPathPermission(req, res, next) {
  if (req.admin?.role === 'super_admin') return next();
  const pathKey = (req.route?.path || req.path || '').replace(/^\//, '');
  // Prefer originalUrl relative to mount
  const mounted = String(req.originalUrl || '')
    .split('?')[0]
    .replace(/^\/api\/admin\/?/, '');
  const perm = permissionForAdminPath(mounted || pathKey);
  if (perm == null) {
    return res.status(403).json({ error: 'Super admin access required' });
  }
  if (!req.admin.permissions?.[perm]) {
    return res.status(403).json({ error: 'Permission denied', required: [perm] });
  }
  next();
}

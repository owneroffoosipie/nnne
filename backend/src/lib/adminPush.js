import { query } from '../db/index.js';
import { sendPushToUserIds, isFcmConfigured } from './fcmService.js';
import { loadAdminPermissions } from './adminAuth.js';

const FEATURE_KEYS = {
  chat: 'admin_push_chat_enabled',
  deposits: 'admin_push_deposit_enabled',
  withdrawals: 'admin_push_withdrawal_enabled',
};

export const ADMIN_PUSH_SETTING_KEYS = Object.values(FEATURE_KEYS);

async function isFeatureEnabled(type) {
  const key = FEATURE_KEYS[type];
  if (!key) return false;
  const rows = await query(
    'SELECT `value` FROM app_settings WHERE `key` = ? LIMIT 1',
    [key]
  ).catch(() => []);
  return rows[0]?.value === '1';
}

export async function getAdminPushSettings() {
  const rows = await query(
    `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN (${ADMIN_PUSH_SETTING_KEYS.map(() => '?').join(',')})`,
    ADMIN_PUSH_SETTING_KEYS
  ).catch(() => []);
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    chat: map[FEATURE_KEYS.chat] === '1',
    deposits: map[FEATURE_KEYS.deposits] === '1',
    withdrawals: map[FEATURE_KEYS.withdrawals] === '1',
  };
}

async function getAdminUserIdsForPermission(permissionKey) {
  const admins = await query(
    `SELECT id, role FROM users
     WHERE role IN ('admin', 'super_admin') AND status = 'approved'`
  );
  const ids = [];
  for (const admin of admins || []) {
    if (admin.role === 'super_admin') {
      ids.push(admin.id);
      continue;
    }
    const perms = await loadAdminPermissions(admin.id, admin.role);
    if (perms[permissionKey]) ids.push(admin.id);
  }
  return [...new Set(ids)];
}

/**
 * Send FCM push to admin/super_admin accounts with the given permission.
 * Only admins receive these — never users, RM, sales, or distributors.
 */
export async function notifyAdmins({
  type,
  permission,
  title,
  body,
  url = '/admin',
  data = {},
}) {
  try {
    if (!(await isFcmConfigured())) {
      return { skipped: true, reason: 'fcm_not_configured' };
    }
    if (!(await isFeatureEnabled(type))) {
      return { skipped: true, reason: 'feature_disabled' };
    }
    const userIds = await getAdminUserIdsForPermission(permission);
    if (!userIds.length) {
      return { skipped: true, reason: 'no_admins' };
    }
    return sendPushToUserIds(userIds, {
      title,
      body,
      data: { url, type, ...data },
    });
  } catch (err) {
    console.error('[adminPush]', err.message);
    return { skipped: true, reason: 'error' };
  }
}

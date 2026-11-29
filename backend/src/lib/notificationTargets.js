import { query } from '../db/index.js';

/** Resolve user IDs for a notification target. */
export async function resolveNotificationUserIds({
  target_type,
  target_group,
  target_user_id,
  target_user_ids = [],
  notification_id,
}) {
  if (target_type === 'all') {
    const rows = await query(
      `SELECT id FROM users WHERE role = 'user' AND (status IS NULL OR status = 'active' OR status = '')`
    );
    return rows.map((r) => r.id);
  }

  if (target_type === 'group' && target_group) {
    const rows = await query(
      `SELECT id FROM users WHERE role = ? AND (status IS NULL OR status = 'active' OR status = '')`,
      [target_group]
    );
    return rows.map((r) => r.id);
  }

  if (target_type === 'user' && target_user_id) {
    return [Number(target_user_id)];
  }

  if (target_type === 'users') {
    if (notification_id) {
      const rows = await query(
        'SELECT user_id FROM notification_recipients WHERE notification_id = ?',
        [notification_id]
      );
      return rows.map((r) => r.user_id);
    }
    return [...new Set((target_user_ids || []).map((id) => Number(id)).filter((id) => id > 0))];
  }

  return [];
}

export async function insertNotificationRecipients(notificationId, userIds) {
  const ids = [...new Set(userIds.map((id) => Number(id)).filter((id) => id > 0))];
  for (const userId of ids) {
    await query(
      'INSERT IGNORE INTO notification_recipients (notification_id, user_id) VALUES (?, ?)',
      [notificationId, userId]
    );
  }
}

/** SQL fragment for user notification list filtering. */
export function userNotificationWhereSql(alias = 'n') {
  return `(
    (${alias}.target_type = 'all')
    OR (${alias}.target_type = 'group' AND ${alias}.target_group = ?)
    OR (${alias}.target_type = 'user' AND ${alias}.target_user_id = ?)
    OR (${alias}.target_type = 'users' AND EXISTS (
      SELECT 1 FROM notification_recipients nr
      WHERE nr.notification_id = ${alias}.id AND nr.user_id = ?
    ))
  )`;
}

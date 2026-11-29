import admin from 'firebase-admin';
import { query } from '../db/index.js';

const FCM_SETTING_KEYS = [
  'firebase_enabled',
  'firebase_project_id',
  'firebase_client_email',
  'firebase_private_key',
];

let initAttempted = false;
let initOk = false;

function normalizePrivateKey(raw) {
  if (!raw) return '';
  let key = String(raw).trim();
  key = key.replace(/\\n/g, '\n');
  if (!key.includes('BEGIN')) {
    const body = key.replace(/\s/g, '');
    const lines = body.match(/.{1,64}/g) || [];
    return `-----BEGIN PRIVATE KEY-----\n${lines.join('\n')}\n-----END PRIVATE KEY-----`;
  }
  return key;
}

async function loadFcmSettings() {
  const rows = await query(
    `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN (${FCM_SETTING_KEYS.map(() => '?').join(',')})`,
    FCM_SETTING_KEYS
  );
  const settings = Object.fromEntries(rows.map((r) => [r.key, r.value ?? '']));

  if (settings.firebase_enabled !== '1') return null;

  const projectId = settings.firebase_project_id || process.env.FIREBASE_PROJECT_ID;
  const clientEmail = settings.firebase_client_email || process.env.FIREBASE_CLIENT_EMAIL;
  let privateKey = settings.firebase_private_key || process.env.FIREBASE_PRIVATE_KEY || '';

  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      const json = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
      return {
        projectId: json.project_id,
        clientEmail: json.client_email,
        privateKey: normalizePrivateKey(json.private_key),
      };
    } catch {
      return null;
    }
  }

  if (!projectId || !clientEmail || !privateKey) return null;

  return { projectId, clientEmail, privateKey: normalizePrivateKey(privateKey) };
}

export async function isFcmConfigured() {
  const creds = await loadFcmSettings();
  return !!creds;
}

async function ensureFirebase() {
  if (initAttempted && initOk) return true;
  if (initAttempted && !initOk) initAttempted = false;

  const creds = await loadFcmSettings();
  if (!creds) return false;

  try {
    if (!admin.apps.length) {
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId: creds.projectId,
          clientEmail: creds.clientEmail,
          privateKey: creds.privateKey,
        }),
        projectId: creds.projectId,
      });
    }
    initOk = true;
    initAttempted = true;
    return true;
  } catch (err) {
    console.error('[fcm] init failed:', err.message);
    initAttempted = true;
    initOk = false;
    return false;
  }
}

async function getTokensForUsers(userIds) {
  if (!userIds?.length) return [];
  const placeholders = userIds.map(() => '?').join(',');
  // Only the latest token per user — avoids failed sends to old/expired devices
  return query(
    `SELECT t.id, t.user_id, t.token
     FROM user_fcm_tokens t
     INNER JOIN (
       SELECT user_id, MAX(updated_at) AS max_updated
       FROM user_fcm_tokens
       WHERE user_id IN (${placeholders})
       GROUP BY user_id
     ) latest ON latest.user_id = t.user_id AND latest.max_updated = t.updated_at
     WHERE t.user_id IN (${placeholders})`,
    [...userIds, ...userIds]
  );
}

/** Keep one active token per user (after register / re-enable). */
export async function pruneUserFcmTokens(userId, keepToken = null) {
  if (!userId) return 0;
  if (keepToken) {
    const result = await query(
      'DELETE FROM user_fcm_tokens WHERE user_id = ? AND token != ?',
      [userId, String(keepToken).trim()]
    );
    return result?.affectedRows ?? 0;
  }
  const result = await query('DELETE FROM user_fcm_tokens WHERE user_id = ?', [userId]);
  return result?.affectedRows ?? 0;
}

async function removeInvalidTokens(tokens) {
  if (!tokens?.length) return;
  const placeholders = tokens.map(() => '?').join(',');
  await query(`DELETE FROM user_fcm_tokens WHERE token IN (${placeholders})`, tokens).catch(() => {});
}

async function logPushAttempt({
  notificationId,
  userId,
  tokenId,
  token,
  status,
  errorCode,
  errorMessage,
  fcmMessageId,
}) {
  try {
    await query(
      `INSERT INTO notification_push_logs
        (notification_id, user_id, token_id, token_preview, status, error_code, error_message, fcm_message_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        notificationId || null,
        userId || null,
        tokenId || null,
        token ? String(token).slice(0, 24) : null,
        status,
        errorCode || null,
        errorMessage || null,
        fcmMessageId || null,
      ]
    );
  } catch (err) {
    console.error('[fcm] log failed:', err.message);
  }
}

async function getAppLogoUrl() {
  try {
    const rows = await query("SELECT `value` FROM app_settings WHERE `key` = 'app_logo_url' LIMIT 1");
    const logo = rows[0]?.value;
    if (!logo) return null;
    if (String(logo).startsWith('http')) return logo;
    const siteUrl = process.env.PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || process.env.FRONTEND_URL || 'http://localhost:3000';
    return `${siteUrl.replace(/\/$/, '')}${logo.startsWith('/') ? '' : '/'}${logo}`;
  } catch {
    return null;
  }
}

/**
 * Send FCM push to users by ID.
 */
export async function sendPushToUserIds(userIds, { title, body, imageUrl, data = {}, notificationId = null }) {
  const ready = await ensureFirebase();
  if (!ready) {
    await logPushAttempt({
      notificationId,
      status: 'skipped',
      errorCode: 'fcm_not_configured',
      errorMessage: 'Firebase service account not configured or invalid',
    });
    return { sent: 0, failed: 0, skipped: true, reason: 'fcm_not_configured', details: [] };
  }

  const tokenRows = await getTokensForUsers(userIds);
  if (!tokenRows.length) {
    await logPushAttempt({
      notificationId,
      status: 'skipped',
      errorCode: 'no_tokens',
      errorMessage: `No FCM tokens for ${userIds.length} target user(s). Users must enable notifications.`,
    });
    return {
      sent: 0,
      failed: 0,
      skipped: true,
      reason: 'no_tokens',
      details: [],
      targetUsers: userIds.length,
    };
  }

  const messaging = admin.messaging();
  const logoUrl = await getAppLogoUrl();
  let sent = 0;
  let failed = 0;
  const invalidTokens = [];
  const details = [];

  const payloadData = {
    ...Object.fromEntries(
      Object.entries(data).map(([k, v]) => [k, v == null ? '' : String(v)])
    ),
    title: title || '',
    body: body || '',
  };
  if (imageUrl) payloadData.image = imageUrl;

  const link = data.url || '/dashboard/notifications';

  for (const row of tokenRows) {
    try {
      const messageId = await messaging.send({
        token: row.token,
        data: payloadData,
        webpush: {
          headers: { Urgency: 'high' },
          notification: {
            title: title || 'Notification',
            body: body || '',
            icon: logoUrl || undefined,
            image: imageUrl || undefined,
          },
          fcmOptions: { link },
        },
        android: {
          notification: {
            title: title || 'Notification',
            body: body || '',
            ...(imageUrl ? { imageUrl } : {}),
          },
        },
        apns: {
          payload: {
            aps: {
              alert: { title: title || 'Notification', body: body || '' },
              sound: 'default',
            },
          },
        },
      });

      sent += 1;
      details.push({ userId: row.user_id, tokenId: row.id, status: 'sent', messageId });
      await logPushAttempt({
        notificationId,
        userId: row.user_id,
        tokenId: row.id,
        token: row.token,
        status: 'sent',
        fcmMessageId: messageId,
      });
    } catch (err) {
      failed += 1;
      const code = err?.code || err?.errorInfo?.code || 'send_failed';
      details.push({
        userId: row.user_id,
        tokenId: row.id,
        status: 'failed',
        error: code,
        message: err?.message || 'Send failed',
      });
      await logPushAttempt({
        notificationId,
        userId: row.user_id,
        tokenId: row.id,
        token: row.token,
        status: 'failed',
        errorCode: code,
        errorMessage: err?.message || 'Send failed',
      });
      if (
        code === 'messaging/invalid-registration-token'
        || code === 'messaging/registration-token-not-registered'
      ) {
        invalidTokens.push(row.token);
      }
    }
  }

  if (invalidTokens.length) await removeInvalidTokens(invalidTokens);

  return {
    sent,
    failed,
    tokenCount: tokenRows.length,
    targetUsers: userIds.length,
    details,
    skipped: false,
  };
}

export async function sendNotificationPush(notification, userIds) {
  const siteUrl = process.env.PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || process.env.FRONTEND_URL || 'http://localhost:3000';
  const imageAbs = notification.image_url
    ? (notification.image_url.startsWith('http')
      ? notification.image_url
      : `${siteUrl.replace(/\/$/, '')}${notification.image_url}`)
    : null;

  return sendPushToUserIds(userIds, {
    title: notification.title,
    body: notification.message,
    imageUrl: imageAbs,
    notificationId: notification.id || null,
    data: {
      notificationId: String(notification.id || ''),
      url: '/dashboard/notifications',
    },
  });
}

export async function getPushDebugSummary() {
  const { getAdminPushSettings } = await import('./adminPush.js');
  const fcmConfigured = await isFcmConfigured();
  const tokenRows = await query('SELECT COUNT(*) AS c FROM user_fcm_tokens');
  const tokenCount = tokenRows[0]?.c || 0;
  const [debugRow] = await query(
    "SELECT `value` FROM app_settings WHERE `key` = 'push_debug_enabled' LIMIT 1"
  ).catch(() => []);
  const debugEnabled = debugRow?.value === '1';
  const adminPush = await getAdminPushSettings().catch(() => ({
    chat: false,
    deposits: false,
    withdrawals: false,
  }));
  const recentLogs = await query(
    `SELECT l.*, u.name AS user_name, n.title AS notification_title
     FROM notification_push_logs l
     LEFT JOIN users u ON u.id = l.user_id
     LEFT JOIN notifications n ON n.id = l.notification_id
     ORDER BY l.id DESC LIMIT 20`
  ).catch(() => []);

  return { fcmConfigured, tokenCount, recentLogs, debugEnabled, adminPush };
}

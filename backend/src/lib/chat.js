import { query } from '../db/index.js';
import { getImageUploadQuota } from './chatImages.js';

const MAX_BODY_LEN = 2000;
const DEFAULT_LIMIT = 50;

const THREAD_SELECT_EXTRA = `
  t.hidden_at AS hiddenAt, t.hidden_by AS hiddenBy,
  t.chat_banned AS chatBanned, t.banned_at AS bannedAt,
  t.banned_by AS bannedBy, t.ban_reason AS banReason
`;

function mapMessage(row) {
  return {
    id: Number(row.id),
    threadId: Number(row.threadId),
    senderRole: row.senderRole,
    senderId: Number(row.senderId),
    body: row.body || '',
    attachmentUrl: row.attachmentUrl || null,
    attachmentType: row.attachmentType || null,
    readAt: row.readAt,
    createdAt: row.createdAt,
  };
}

function mapThread(row) {
  return {
    id: Number(row.id),
    participantType: row.participantType,
    participantId: Number(row.participantId),
    participantName: row.participantName || null,
    participantEmail: row.participantEmail || null,
    participantPhone: row.participantPhone || null,
    participantCode: row.participantCode || null,
    clientId: row.clientId || null,
    lastMessageAt: row.lastMessageAt,
    createdAt: row.createdAt,
    unreadCount: Number(row.unreadCount) || 0,
    lastMessage: row.lastMessage || null,
    lastSenderRole: row.lastSenderRole || null,
    hiddenAt: row.hiddenAt || null,
    hiddenBy: row.hiddenBy != null ? Number(row.hiddenBy) : null,
    chatBanned: !!row.chatBanned,
    bannedAt: row.bannedAt || null,
    bannedBy: row.bannedBy != null ? Number(row.bannedBy) : null,
    banReason: row.banReason || null,
    imageQuota: row.imageQuota || null,
  };
}

export async function getOrCreateThread(participantType, participantId) {
  const type = participantType === 'distributor' ? 'distributor' : 'user';
  const pid = Number(participantId);
  if (!pid) throw new Error('Invalid participant');

  const existing = await query(
    `SELECT id, participant_type AS participantType, participant_id AS participantId,
            last_message_at AS lastMessageAt, created_at AS createdAt
     FROM chat_threads WHERE participant_type = ? AND participant_id = ? LIMIT 1`,
    [type, pid]
  );
  if (existing?.[0]) return existing[0];

  try {
    const result = await query(
      `INSERT INTO chat_threads (participant_type, participant_id) VALUES (?, ?)`,
      [type, pid]
    );
    const rows = await query(
      `SELECT id, participant_type AS participantType, participant_id AS participantId,
              last_message_at AS lastMessageAt, created_at AS createdAt
       FROM chat_threads WHERE id = ?`,
      [result.insertId]
    );
    return rows[0];
  } catch (err) {
    if (err?.code === 'ER_DUP_ENTRY') {
      const retry = await query(
        `SELECT id, participant_type AS participantType, participant_id AS participantId,
                last_message_at AS lastMessageAt, created_at AS createdAt
         FROM chat_threads WHERE participant_type = ? AND participant_id = ? LIMIT 1`,
        [type, pid]
      );
      if (retry?.[0]) return retry[0];
    }
    throw err;
  }
}

export async function getThreadById(threadId, { includeQuota = false } = {}) {
  const rows = await query(
    `SELECT t.id, t.participant_type AS participantType, t.participant_id AS participantId,
            t.last_message_at AS lastMessageAt, t.created_at AS createdAt,
            ${THREAD_SELECT_EXTRA},
            CASE WHEN t.participant_type = 'user' THEN u.name ELSE d.name END AS participantName,
            CASE WHEN t.participant_type = 'user' THEN u.email ELSE d.email END AS participantEmail,
            CASE WHEN t.participant_type = 'user' THEN u.phone ELSE d.phone END AS participantPhone,
            CASE WHEN t.participant_type = 'distributor' THEN d.own_refer_code ELSE NULL END AS participantCode,
            CASE WHEN t.participant_type = 'user' THEN u.client_id ELSE d.client_id END AS clientId
     FROM chat_threads t
     LEFT JOIN users u ON t.participant_type = 'user' AND u.id = t.participant_id
     LEFT JOIN users d ON t.participant_type = 'distributor' AND d.id = t.participant_id
     WHERE t.id = ? LIMIT 1`,
    [threadId]
  );
  if (!rows?.[0]) return null;
  const thread = mapThread({ ...rows[0], unreadCount: 0 });
  if (includeQuota) {
    thread.imageQuota = await getImageUploadQuota(thread.participantType, thread.participantId);
  }
  return thread;
}

export async function assertParticipantCanChat(participantType, participantId) {
  const type = participantType === 'distributor' ? 'distributor' : 'user';
  const rows = await query(
    `SELECT chat_banned AS chatBanned, ban_reason AS banReason FROM chat_threads
     WHERE participant_type = ? AND participant_id = ? LIMIT 1`,
    [type, Number(participantId)]
  );
  if (rows?.[0]?.chatBanned) {
    const reason = rows[0].banReason ? `: ${rows[0].banReason}` : '';
    throw new Error(`You are banned from chat${reason}`);
  }
}

export function assertThreadAccess(thread, identity) {
  if (!thread || !identity) return false;
  if (identity.role === 'admin') return true;
  if (identity.role === 'user' && thread.participantType === 'user' && thread.participantId === identity.id) {
    return true;
  }
  if (
    identity.role === 'distributor' &&
    thread.participantType === 'distributor' &&
    thread.participantId === identity.id
  ) {
    return true;
  }
  return false;
}

export async function listMessages(threadId, { limit = DEFAULT_LIMIT, beforeId = null, search = '' } = {}) {
  const limitNum = Math.min(100, Math.max(1, Number(limit) || DEFAULT_LIMIT));
  const params = [threadId];
  let where = 'thread_id = ?';
  if (beforeId) {
    where += ' AND id < ?';
    params.push(Number(beforeId));
  }
  const term = String(search || '').trim();
  if (term) {
    const like = `%${term}%`;
    where += ' AND (body LIKE ? OR attachment_url LIKE ?)';
    params.push(like, like);
  }
  const rows = await query(
    `SELECT id, thread_id AS threadId, sender_role AS senderRole, sender_id AS senderId,
            body, attachment_url AS attachmentUrl, attachment_type AS attachmentType,
            read_at AS readAt, created_at AS createdAt
     FROM chat_messages
     WHERE ${where}
     ORDER BY id DESC
     LIMIT ${limitNum}`,
    params
  );
  return (rows || []).map(mapMessage).reverse();
}

export async function createMessage({
  threadId,
  senderRole,
  senderId,
  body,
  attachmentUrl = null,
  attachmentType = null,
}) {
  const text = body != null ? String(body).trim() : '';
  const attach = attachmentUrl ? String(attachmentUrl).trim() : null;
  if (!text && !attach) throw new Error('Message cannot be empty');
  if (text.length > MAX_BODY_LEN) throw new Error(`Message too long (max ${MAX_BODY_LEN} chars)`);

  const result = await query(
    `INSERT INTO chat_messages (thread_id, sender_role, sender_id, body, attachment_url, attachment_type)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [threadId, senderRole, senderId, text, attach, attachmentType || (attach ? 'image' : null)]
  );

  await query(
    `UPDATE chat_threads SET last_message_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
    [threadId]
  );

  const rows = await query(
    `SELECT id, thread_id AS threadId, sender_role AS senderRole, sender_id AS senderId,
            body, attachment_url AS attachmentUrl, attachment_type AS attachmentType,
            read_at AS readAt, created_at AS createdAt
     FROM chat_messages WHERE id = ?`,
    [result.insertId]
  );
  return mapMessage(rows[0]);
}

export async function markThreadRead(threadId, readerRole) {
  if (readerRole === 'admin') {
    await query(
      `UPDATE chat_messages SET read_at = CURRENT_TIMESTAMP
       WHERE thread_id = ? AND sender_role IN ('user', 'distributor') AND read_at IS NULL`,
      [threadId]
    );
    return;
  }
  await query(
    `UPDATE chat_messages SET read_at = CURRENT_TIMESTAMP
     WHERE thread_id = ? AND sender_role = 'admin' AND read_at IS NULL`,
    [threadId]
  );
}

export async function countUnreadForIdentity(identity) {
  if (!identity) return 0;
  if (identity.role === 'admin') {
    const rows = await query(
      `SELECT COUNT(*) AS cnt FROM chat_messages
       WHERE sender_role IN ('user', 'distributor') AND read_at IS NULL`
    );
    return Number(rows?.[0]?.cnt) || 0;
  }

  const participantType = identity.role === 'distributor' ? 'distributor' : 'user';
  const rows = await query(
    `SELECT COUNT(*) AS cnt
     FROM chat_messages m
     JOIN chat_threads t ON t.id = m.thread_id
     WHERE t.participant_type = ? AND t.participant_id = ?
       AND m.sender_role = 'admin' AND m.read_at IS NULL`,
    [participantType, identity.id]
  );
  return Number(rows?.[0]?.cnt) || 0;
}

export async function listThreadsForAdmin({
  type = 'all',
  search = '',
  visibility = 'visible',
  page = 1,
  limit = 50,
} = {}) {
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(100, Math.max(1, Number(limit) || 50));
  const offset = (pageNum - 1) * limitNum;

  let where = '1=1';
  const params = [];

  if (visibility === 'visible') {
    where += ' AND t.hidden_at IS NULL';
  } else if (visibility === 'hidden') {
    where += ' AND t.hidden_at IS NOT NULL';
  }

  if (type === 'user') {
    where += " AND t.participant_type = 'user'";
  } else if (type === 'distributor') {
    where += " AND t.participant_type = 'distributor'";
  }

  const term = String(search || '').trim();
  if (term) {
    const like = `%${term}%`;
    where += ` AND (
      u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR u.client_id LIKE ?
      OR d.name LIKE ? OR d.email LIKE ? OR d.own_refer_code LIKE ? OR d.client_id LIKE ?
      OR EXISTS (
        SELECT 1 FROM chat_messages cm
        WHERE cm.thread_id = t.id AND (cm.body LIKE ? OR cm.attachment_url LIKE ?)
      )
    )`;
    params.push(like, like, like, like, like, like, like, like, like, like);
  }

  const baseFrom = `
    FROM chat_threads t
    LEFT JOIN users u ON t.participant_type = 'user' AND u.id = t.participant_id
    LEFT JOIN users d ON t.participant_type = 'distributor' AND d.id = t.participant_id
    LEFT JOIN chat_messages lm ON lm.id = (
      SELECT m2.id FROM chat_messages m2 WHERE m2.thread_id = t.id ORDER BY m2.id DESC LIMIT 1
    )`;

  const [countRows, threadRows] = await Promise.all([
    query(`SELECT COUNT(*) AS total ${baseFrom} WHERE ${where}`, params),
    query(
      `SELECT t.id, t.participant_type AS participantType, t.participant_id AS participantId,
              t.last_message_at AS lastMessageAt, t.created_at AS createdAt,
              ${THREAD_SELECT_EXTRA},
              CASE WHEN t.participant_type = 'user' THEN u.name ELSE d.name END AS participantName,
              CASE WHEN t.participant_type = 'user' THEN u.email ELSE d.email END AS participantEmail,
              CASE WHEN t.participant_type = 'user' THEN u.phone ELSE d.phone END AS participantPhone,
              CASE WHEN t.participant_type = 'distributor' THEN d.own_refer_code ELSE NULL END AS participantCode,
              CASE WHEN t.participant_type = 'user' THEN u.client_id ELSE d.client_id END AS clientId,
              lm.body AS lastMessage, lm.sender_role AS lastSenderRole,
              lm.attachment_url AS lastAttachmentUrl,
              (SELECT COUNT(*) FROM chat_messages m
               WHERE m.thread_id = t.id AND m.sender_role IN ('user', 'distributor') AND m.read_at IS NULL) AS unreadCount
       ${baseFrom}
       WHERE ${where}
       ORDER BY COALESCE(t.last_message_at, t.created_at) DESC
       LIMIT ${limitNum} OFFSET ${offset}`,
      params
    ),
  ]);

  const total = Number(countRows?.[0]?.total) || 0;
  const threads = (threadRows || []).map((r) => {
    const t = mapThread(r);
    if (r.lastAttachmentUrl && !t.lastMessage) {
      t.lastMessage = '[Image]';
    }
    return t;
  });

  return {
    threads,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
    },
  };
}

export async function hideThread(threadId, adminId) {
  await query(
    `UPDATE chat_threads SET hidden_at = CURRENT_TIMESTAMP, hidden_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
    [Number(adminId), threadId]
  );
  return getThreadById(threadId);
}

export async function unhideThread(threadId) {
  await query(
    `UPDATE chat_threads SET hidden_at = NULL, hidden_by = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
    [threadId]
  );
  return getThreadById(threadId);
}

export async function banThread(threadId, adminId, reason = '') {
  await query(
    `UPDATE chat_threads SET chat_banned = 1, banned_at = CURRENT_TIMESTAMP, banned_by = ?, ban_reason = ?,
     updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
    [Number(adminId), String(reason || '').trim() || null, threadId]
  );
  return getThreadById(threadId);
}

export async function unbanThread(threadId) {
  await query(
    `UPDATE chat_threads SET chat_banned = 0, banned_at = NULL, banned_by = NULL, ban_reason = NULL,
     updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
    [threadId]
  );
  return getThreadById(threadId);
}

export async function searchChatMessages({ search = '', limit = 50 } = {}) {
  const term = String(search || '').trim();
  if (!term) return [];
  const like = `%${term}%`;
  const limitNum = Math.min(100, Math.max(1, Number(limit) || 50));
  const rows = await query(
    `SELECT cm.id, cm.thread_id AS threadId, cm.sender_role AS senderRole, cm.sender_id AS senderId,
            cm.body, cm.attachment_url AS attachmentUrl, cm.attachment_type AS attachmentType,
            cm.created_at AS createdAt,
            t.participant_type AS participantType, t.participant_id AS participantId,
            CASE WHEN t.participant_type = 'user' THEN u.name ELSE d.name END AS participantName,
            CASE WHEN t.participant_type = 'user' THEN u.client_id ELSE d.client_id END AS clientId
     FROM chat_messages cm
     JOIN chat_threads t ON t.id = cm.thread_id
     LEFT JOIN users u ON t.participant_type = 'user' AND u.id = t.participant_id
     LEFT JOIN users d ON t.participant_type = 'distributor' AND d.id = t.participant_id
     WHERE cm.body LIKE ? OR cm.attachment_url LIKE ?
     ORDER BY cm.created_at DESC
     LIMIT ${limitNum}`,
    [like, like]
  );
  return (rows || []).map((r) => ({
    id: Number(r.id),
    threadId: Number(r.threadId),
    body: r.body || '',
    participantName: r.participantName,
    participantType: r.participantType,
    clientId: r.clientId || null,
    message: mapMessage({ ...r, threadId: r.threadId, readAt: null }),
  }));
}

export async function getParticipantThread(identity) {
  if (!identity || identity.role === 'admin') return null;
  const participantType = identity.role === 'distributor' ? 'distributor' : 'user';
  await assertParticipantCanChat(participantType, identity.id);
  const thread = await getOrCreateThread(participantType, identity.id);
  const full = await getThreadById(thread.id, { includeQuota: true });
  const unreadCount = await countUnreadForIdentity(identity);
  return { ...full, unreadCount };
}

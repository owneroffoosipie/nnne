/**
 * CRM webhook endpoint management.
 */
import crypto from 'crypto';
import { query } from '../db/index.js';

export const CRM_WEBHOOK_EVENTS = [
  { key: 'user.registered', label: 'New user registration' },
  { key: 'deposit.created', label: 'Deposit request submitted' },
  { key: 'deposit.approved', label: 'Deposit approved' },
  { key: 'deposit.rejected', label: 'Deposit rejected' },
  { key: 'withdrawal.created', label: 'Withdrawal request submitted' },
  { key: 'withdrawal.approved', label: 'Withdrawal approved' },
  { key: 'withdrawal.rejected', label: 'Withdrawal rejected' },
];

export const CRM_WEBHOOK_EVENT_KEYS = CRM_WEBHOOK_EVENTS.map((e) => e.key);

function parseEvents(events) {
  if (!Array.isArray(events)) return CRM_WEBHOOK_EVENT_KEYS.slice();
  return events.filter((e) => CRM_WEBHOOK_EVENT_KEYS.includes(e));
}

function mapEndpoint(row) {
  if (!row) return null;
  let events = row.events;
  if (typeof events === 'string') {
    try {
      events = JSON.parse(events);
    } catch {
      events = [];
    }
  }
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    events,
    isActive: !!Number(row.isActive),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    secretPrefix: row.secret ? `${String(row.secret).slice(0, 8)}…` : null,
  };
}

export async function listWebhookEndpoints() {
  const rows = await query(
    `SELECT id, name, url, secret, events, is_active AS isActive,
            created_at AS createdAt, updated_at AS updatedAt
     FROM crm_webhook_endpoints
     ORDER BY created_at DESC`
  ).catch(() => []);
  return (rows || []).map(mapEndpoint);
}

export async function getWebhookEndpoint(id) {
  const rows = await query(
    `SELECT id, name, url, secret, events, is_active AS isActive,
            created_at AS createdAt, updated_at AS updatedAt
     FROM crm_webhook_endpoints WHERE id = ? LIMIT 1`,
    [id]
  ).catch(() => []);
  return mapEndpoint(rows?.[0]);
}

export async function createWebhookEndpoint({ name, url, events, createdBy }) {
  const label = String(name || '').trim().slice(0, 120);
  const targetUrl = String(url || '').trim();
  if (!label) throw new Error('Webhook name is required');
  if (!targetUrl.startsWith('https://') && !targetUrl.startsWith('http://')) {
    throw new Error('Webhook URL must start with http:// or https://');
  }
  const allowedEvents = parseEvents(events);
  const secret = crypto.randomBytes(32).toString('hex');

  const result = await query(
    `INSERT INTO crm_webhook_endpoints (name, url, secret, events, created_by)
     VALUES (?, ?, ?, ?, ?)`,
    [label, targetUrl.slice(0, 2048), secret, JSON.stringify(allowedEvents), createdBy || null]
  );

  return {
    id: result?.insertId,
    name: label,
    url: targetUrl,
    events: allowedEvents,
    secret,
  };
}

export async function updateWebhookEndpoint(id, { name, url, events, isActive }) {
  const existing = await getWebhookEndpoint(id);
  if (!existing) throw new Error('Webhook not found');

  const label = name != null ? String(name).trim().slice(0, 120) : existing.name;
  const targetUrl = url != null ? String(url).trim() : existing.url;
  if (!label) throw new Error('Webhook name is required');
  if (!targetUrl.startsWith('https://') && !targetUrl.startsWith('http://')) {
    throw new Error('Webhook URL must start with http:// or https://');
  }
  const allowedEvents = events != null ? parseEvents(events) : existing.events;
  const active = isActive != null ? (isActive ? 1 : 0) : (existing.isActive ? 1 : 0);

  await query(
    `UPDATE crm_webhook_endpoints
     SET name = ?, url = ?, events = ?, is_active = ?
     WHERE id = ?`,
    [label, targetUrl.slice(0, 2048), JSON.stringify(allowedEvents), active, id]
  );
}

export async function deleteWebhookEndpoint(id) {
  await query('DELETE FROM crm_webhook_endpoints WHERE id = ?', [id]);
}

export async function listWebhookDeliveries({ endpointId, limit = 50 } = {}) {
  const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
  let where = '1=1';
  const params = [];
  if (endpointId) {
    where += ' AND d.endpoint_id = ?';
    params.push(endpointId);
  }
  const rows = await query(
    `SELECT d.id, d.endpoint_id AS endpointId, e.name AS endpointName,
            d.event_type AS eventType, d.status, d.http_status AS httpStatus,
            d.error_message AS errorMessage, d.attempts,
            d.delivered_at AS deliveredAt, d.created_at AS createdAt
     FROM crm_webhook_deliveries d
     JOIN crm_webhook_endpoints e ON e.id = d.endpoint_id
     WHERE ${where}
     ORDER BY d.created_at DESC
     LIMIT ${limitNum}`,
    params
  ).catch(() => []);
  return rows || [];
}

export async function getActiveEndpointsForEvent(eventType) {
  const rows = await query(
    `SELECT id, name, url, secret, events
     FROM crm_webhook_endpoints
     WHERE is_active = 1`
  ).catch(() => []);

  return (rows || []).filter((row) => {
    let events = row.events;
    if (typeof events === 'string') {
      try {
        events = JSON.parse(events);
      } catch {
        return false;
      }
    }
    return Array.isArray(events) && events.includes(eventType);
  });
}

export async function logWebhookDelivery({
  endpointId,
  eventType,
  payload,
  status,
  httpStatus,
  responseBody,
  errorMessage,
  attempts,
}) {
  await query(
    `INSERT INTO crm_webhook_deliveries
       (endpoint_id, event_type, payload, status, http_status, response_body, error_message, attempts, delivered_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      endpointId,
      eventType,
      JSON.stringify(payload),
      status,
      httpStatus ?? null,
      responseBody ? String(responseBody).slice(0, 65535) : null,
      errorMessage ? String(errorMessage).slice(0, 512) : null,
      attempts || 1,
      status === 'success' ? new Date() : null,
    ]
  ).catch((err) => {
    console.error('[webhook] delivery log failed:', err?.message || err);
  });
}

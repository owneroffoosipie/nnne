/**
 * Fire-and-forget CRM webhook delivery with HMAC signing.
 */
import crypto from 'crypto';
import {
  getActiveEndpointsForEvent,
  logWebhookDelivery,
  CRM_WEBHOOK_EVENT_KEYS,
} from './crmWebhooks.js';

const DELIVERY_TIMEOUT_MS = 15000;
const MAX_RESPONSE_CHARS = 2000;

function signPayload(secret, rawBody, timestamp) {
  const signed = `${timestamp}.${rawBody}`;
  const sig = crypto.createHmac('sha256', secret).update(signed).digest('hex');
  return `t=${timestamp},v1=${sig}`;
}

async function deliverOnce(endpoint, envelope) {
  const rawBody = JSON.stringify(envelope);
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signPayload(endpoint.secret, rawBody, timestamp);
  const deliveryId = envelope.id;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS);

  try {
    const res = await fetch(endpoint.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'AuraTrade-Webhooks/1.0',
        'X-AuraTrade-Event': envelope.event,
        'X-AuraTrade-Delivery-Id': deliveryId,
        'X-AuraTrade-Signature': signature,
      },
      body: rawBody,
      signal: controller.signal,
    });

    const text = await res.text().catch(() => '');
    const ok = res.status >= 200 && res.status < 300;

    await logWebhookDelivery({
      endpointId: endpoint.id,
      eventType: envelope.event,
      payload: envelope,
      status: ok ? 'success' : 'failed',
      httpStatus: res.status,
      responseBody: text.slice(0, MAX_RESPONSE_CHARS),
      errorMessage: ok ? null : `HTTP ${res.status}`,
      attempts: 1,
    });

    if (!ok) {
      console.warn(
        `[webhook] ${envelope.event} → ${endpoint.name} failed: HTTP ${res.status}`
      );
    }
  } catch (err) {
    await logWebhookDelivery({
      endpointId: endpoint.id,
      eventType: envelope.event,
      payload: envelope,
      status: 'failed',
      errorMessage: err?.message || 'Delivery failed',
      attempts: 1,
    });
    console.warn(
      `[webhook] ${envelope.event} → ${endpoint.name} error:`,
      err?.message || err
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Emit a webhook event to all subscribed active endpoints (non-blocking).
 * @param {string} event - e.g. user.registered
 * @param {object} data - event-specific payload
 */
export function emitCrmWebhook(event, data) {
  if (!CRM_WEBHOOK_EVENT_KEYS.includes(event)) {
    console.warn('[webhook] unknown event type:', event);
    return;
  }

  const envelope = {
    id: `evt_${crypto.randomBytes(12).toString('hex')}`,
    event,
    createdAt: new Date().toISOString(),
    data: data || {},
  };

  getActiveEndpointsForEvent(event)
    .then((endpoints) => {
      if (!endpoints?.length) return;
      return Promise.allSettled(endpoints.map((ep) => deliverOnce(ep, envelope)));
    })
    .catch((err) => {
      console.error('[webhook] emit failed:', err?.message || err);
    });
}

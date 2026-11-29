/**
 * Admin routes for custom Website CRM (API + webhooks).
 * Separate from third-party CRM Integration (Zoho, etc.).
 */
import { Router } from 'express';
import { requireAdmin, requirePermission } from '../lib/adminAuth.js';
import {
  CRM_SCOPES,
  listApiKeys,
  createApiKey,
  revokeApiKey,
} from '../lib/crmApiKeys.js';
import {
  CRM_WEBHOOK_EVENTS,
  listWebhookEndpoints,
  createWebhookEndpoint,
  updateWebhookEndpoint,
  deleteWebhookEndpoint,
  listWebhookDeliveries,
} from '../lib/crmWebhooks.js';

const router = Router();

router.use(requireAdmin, requirePermission('website_crm', 'crm_integration'));

function resolveApiBase(req) {
  return (
    process.env.CRM_API_BASE_URL
    || process.env.API_PUBLIC_URL
    || (process.env.FRONTEND_URL
      ? `${String(process.env.FRONTEND_URL).replace(/\/$/, '')}/api/crm/v1`
      : null)
    || `${req.protocol}://${req.get('host')}/api/crm/v1`
  );
}

router.get('/keys', async (req, res) => {
  try {
    const keys = await listApiKeys();
    res.json({ keys, scopes: CRM_SCOPES });
  } catch (err) {
    console.error('[websiteCrmAdmin] GET /keys', err);
    res.status(500).json({ error: err.message || 'Failed to list keys' });
  }
});

router.post('/keys', async (req, res) => {
  try {
    const { name, scopes } = req.body || {};
    const created = await createApiKey({
      name,
      scopes,
      createdBy: req.admin?.userId,
    });
    res.status(201).json({
      key: {
        id: created.id,
        name: created.name,
        keyPrefix: created.keyPrefix,
        scopes: created.scopes,
        apiKey: created.rawKey,
      },
      message: 'Copy the API key now — it will not be shown again.',
    });
  } catch (err) {
    console.error('[websiteCrmAdmin] POST /keys', err);
    res.status(400).json({ error: err.message || 'Failed to create key' });
  }
});

router.delete('/keys/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid key id' });
    await revokeApiKey(id);
    res.json({ ok: true });
  } catch (err) {
    console.error('[websiteCrmAdmin] DELETE /keys/:id', err);
    res.status(500).json({ error: err.message || 'Failed to revoke key' });
  }
});

router.get('/webhooks', async (req, res) => {
  try {
    const webhooks = await listWebhookEndpoints();
    res.json({ webhooks, events: CRM_WEBHOOK_EVENTS });
  } catch (err) {
    console.error('[websiteCrmAdmin] GET /webhooks', err);
    res.status(500).json({ error: err.message || 'Failed to list webhooks' });
  }
});

router.post('/webhooks', async (req, res) => {
  try {
    const { name, url, events } = req.body || {};
    const created = await createWebhookEndpoint({
      name,
      url,
      events,
      createdBy: req.admin?.userId,
    });
    res.status(201).json({
      webhook: {
        id: created.id,
        name: created.name,
        url: created.url,
        events: created.events,
        secret: created.secret,
      },
      message: 'Copy the signing secret now — it will not be shown again.',
    });
  } catch (err) {
    console.error('[websiteCrmAdmin] POST /webhooks', err);
    res.status(400).json({ error: err.message || 'Failed to create webhook' });
  }
});

router.get('/webhooks/deliveries', async (req, res) => {
  try {
    const { endpointId, limit } = req.query;
    const deliveries = await listWebhookDeliveries({
      endpointId: endpointId ? parseInt(endpointId, 10) : undefined,
      limit,
    });
    res.json({ deliveries });
  } catch (err) {
    console.error('[websiteCrmAdmin] GET /webhooks/deliveries', err);
    res.status(500).json({ error: err.message || 'Failed to list deliveries' });
  }
});

router.patch('/webhooks/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid webhook id' });
    await updateWebhookEndpoint(id, req.body || {});
    const webhook = await listWebhookEndpoints().then((list) => list.find((w) => w.id === id));
    res.json({ webhook });
  } catch (err) {
    console.error('[websiteCrmAdmin] PATCH /webhooks/:id', err);
    res.status(400).json({ error: err.message || 'Failed to update webhook' });
  }
});

router.delete('/webhooks/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid webhook id' });
    await deleteWebhookEndpoint(id);
    res.json({ ok: true });
  } catch (err) {
    console.error('[websiteCrmAdmin] DELETE /webhooks/:id', err);
    res.status(500).json({ error: err.message || 'Failed to delete webhook' });
  }
});

router.get('/docs', (req, res) => {
  const base = resolveApiBase(req);

  res.json({
    baseUrl: base,
    auth: {
      methods: [
        'Authorization: Bearer tbk_live_…',
        'X-API-Key: tbk_live_…',
      ],
    },
    pullApi: {
      description: 'REST API your CRM calls to fetch users, referrals, deposits, and withdrawals.',
      endpoints: [
        { method: 'GET', path: '/health', scope: 'any valid key', description: 'Verify API key' },
        { method: 'GET', path: '/users', scope: 'users:read', description: 'List clients (paginated, searchable)' },
        { method: 'GET', path: '/users/lookup', scope: 'users:read', description: 'Find user by email, phone, refer code, or id/clientId' },
        { method: 'GET', path: '/users/:ref', scope: 'users:read', description: 'User profile + referral summary' },
        { method: 'GET', path: '/users/:ref/referrals', scope: 'users:read', description: 'List users referred by this client' },
        { method: 'GET', path: '/users/:ref/deposits', scope: 'deposits:read', description: 'Deposit history' },
        { method: 'GET', path: '/users/:ref/withdrawals', scope: 'withdrawals:read', description: 'Withdrawal history' },
        { method: 'GET', path: '/users/:ref/kyc', scope: 'kyc:read', description: 'Latest KYC record' },
        { method: 'GET', path: '/users/:ref/trades', scope: 'trades:read', description: 'Trade history' },
      ],
      lookupExamples: [
        `${base}/users/lookup?email=john@example.com`,
        `${base}/users/lookup?phone=9876543210`,
        `${base}/users/lookup?referCode=ABC123`,
        `${base}/users/lookup?ref=TB00001234`,
      ],
    },
    webhooks: {
      description: 'Aura Trade POSTs to your CRM URL when events happen in real time.',
      headers: [
        'Content-Type: application/json',
        'X-AuraTrade-Event: event type',
        'X-AuraTrade-Delivery-Id: unique delivery id',
        'X-AuraTrade-Signature: t=<unix>,v1=<hmac_sha256>',
      ],
      signatureGuide: [
        'Parse X-AuraTrade-Signature: t=1234567890,v1=abc...',
        'Rebuild signed string: `${timestamp}.${rawRequestBody}`',
        'Compute HMAC-SHA256 with your webhook signing secret',
        'Compare v1 with your computed hex digest (timing-safe)',
      ],
      events: CRM_WEBHOOK_EVENTS,
      payloadShape: {
        id: 'evt_…',
        event: 'user.registered',
        createdAt: 'ISO datetime',
        data: '{ event-specific object }',
      },
      samples: {
        'user.registered': {
          id: 'evt_abc123',
          event: 'user.registered',
          createdAt: '2026-08-16T16:30:00.000Z',
          data: {
            user: {
              id: 12345,
              clientId: 'TB00001234',
              name: 'John Doe',
              email: 'john@example.com',
              ownReferCode: 'JOHN42',
              referredByCode: 'MIKE99',
            },
            referral: {
              type: 'referral',
              usedCode: 'MIKE99',
              referrer: {
                id: 100,
                clientId: 'TB00000100',
                name: 'Mike Referrer',
                email: 'mike@example.com',
                ownReferCode: 'MIKE99',
              },
            },
          },
        },
        'deposit.created': {
          id: 'evt_dep456',
          event: 'deposit.created',
          createdAt: '2026-08-16T16:35:00.000Z',
          data: {
            deposit: {
              id: 88,
              reference: 'DEP000088',
              amount: 5000,
              status: 'pending',
            },
            user: { id: 12345, clientId: 'TB00001234', name: 'John Doe', email: 'john@example.com' },
          },
        },
      },
    },
    referralFields: {
      user: ['ownReferCode', 'referredByCode', 'referredByUserId', 'distributorCode'],
      referralSummary: ['ownReferCode', 'referredByCode', 'referralCount', 'referredBy'],
      referredUser: ['id', 'clientId', 'name', 'email', 'phone', 'status', 'createdAt'],
    },
  });
});

export default router;

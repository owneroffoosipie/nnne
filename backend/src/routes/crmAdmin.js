/**
 * Admin routes for CRM API key management (third-party: Zoho, HubSpot, Zapier).
 */
import { Router } from 'express';
import { requireAdmin, requirePermission } from '../lib/adminAuth.js';
import {
  CRM_SCOPES,
  listApiKeys,
  createApiKey,
  revokeApiKey,
} from '../lib/crmApiKeys.js';

const router = Router();

router.use(requireAdmin, requirePermission('crm_integration'));

router.get('/keys', async (req, res) => {
  try {
    const keys = await listApiKeys();
    res.json({ keys, scopes: CRM_SCOPES });
  } catch (err) {
    console.error('[crmAdmin] GET /keys', err);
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
    console.error('[crmAdmin] POST /keys', err);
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
    console.error('[crmAdmin] DELETE /keys/:id', err);
    res.status(500).json({ error: err.message || 'Failed to revoke key' });
  }
});

router.get('/docs', (req, res) => {
  const base =
    process.env.CRM_API_BASE_URL
    || process.env.API_PUBLIC_URL
    || (process.env.FRONTEND_URL ? `${String(process.env.FRONTEND_URL).replace(/\/$/, '')}/api/crm/v1` : null)
    || `http://localhost:${process.env.PORT || 4000}/api/crm/v1`;

  res.json({
    baseUrl: base,
    auth: {
      methods: [
        'Authorization: Bearer tbk_live_…',
        'X-API-Key: tbk_live_…',
      ],
    },
    endpoints: [
      { method: 'GET', path: '/health', scope: 'any valid key', description: 'Verify API key' },
      { method: 'GET', path: '/users', scope: 'users:read', description: 'List clients (paginated)' },
      { method: 'GET', path: '/users/:idOrClientId', scope: 'users:read', description: 'Single client profile' },
      { method: 'GET', path: '/users/:idOrClientId/deposits', scope: 'deposits:read', description: 'Deposit requests' },
      { method: 'GET', path: '/users/:idOrClientId/withdrawals', scope: 'withdrawals:read', description: 'Withdrawal requests' },
      { method: 'GET', path: '/users/:idOrClientId/kyc', scope: 'kyc:read', description: 'Latest KYC record' },
      { method: 'GET', path: '/users/:idOrClientId/trades', scope: 'trades:read', description: 'Trade history' },
    ],
    queryParams: {
      users: ['page', 'limit', 'status (pending|approved|rejected)', 'search', 'updated_since (ISO datetime)'],
      deposits: ['page', 'limit', 'status (pending|completed|rejected)'],
      withdrawals: ['page', 'limit', 'status (pending|completed|rejected)'],
      trades: ['page', 'limit'],
    },
    whatYouEnter: {
      summary: 'For a normal CRM sync (Zoho, Zapier, etc.) you only enter your API key and optional filters. You do NOT need to type user IDs manually.',
      items: [
        {
          name: 'API Key',
          where: 'HTTP header on every request',
          required: true,
          youEnter: 'Yes — copy from this page when you create a key',
          example: 'Authorization: Bearer tbk_live_abc123…',
        },
        {
          name: 'Base URL',
          where: 'Zoho Connection / HTTP module',
          required: true,
          youEnter: 'Yes — copy from Base URL section below (set once)',
          example: null,
        },
        {
          name: 'page, limit, status, search, updated_since',
          where: 'Query string on GET /users',
          required: false,
          youEnter: 'Optional — e.g. limit=50 or updated_since for incremental sync',
          example: '?limit=50&updated_since=2026-07-01T00:00:00Z',
        },
        {
          name: 'idOrClientId',
          where: 'URL path — /users/{idOrClientId}/deposits etc.',
          required: false,
          youEnter: 'No for most setups — comes automatically from GET /users response',
          example: 'Use user.clientId or user.id from the JSON — do not look up manually',
        },
      ],
    },
    queryParamDetails: {
      users: [
        { name: 'page', required: false, default: '1', description: 'Page number (starts at 1)' },
        { name: 'limit', required: false, default: '50', description: 'How many users per page (max 200)' },
        { name: 'status', required: false, default: 'all', description: 'Filter: pending, approved, or rejected' },
        { name: 'search', required: false, default: '—', description: 'Search by name, email, phone, or client ID' },
        { name: 'updated_since', required: false, default: '—', description: 'ISO date — only users updated after this time (best for scheduled Zoho sync)' },
      ],
      deposits: [
        { name: 'page', required: false, default: '1', description: 'Page number' },
        { name: 'limit', required: false, default: '50', description: 'Results per page' },
        { name: 'status', required: false, default: 'all', description: 'Filter: pending, completed, or rejected' },
      ],
      withdrawals: [
        { name: 'page', required: false, default: '1', description: 'Page number' },
        { name: 'limit', required: false, default: '50', description: 'Results per page' },
        { name: 'status', required: false, default: 'all', description: 'Filter: pending, completed, or rejected' },
      ],
      trades: [
        { name: 'page', required: false, default: '1', description: 'Page number' },
        { name: 'limit', required: false, default: '50', description: 'Results per page' },
      ],
    },
    idOrClientIdGuide: {
      title: 'About idOrClientId — you get this automatically',
      points: [
        'idOrClientId is NOT something you type in admin or look up by hand for CRM sync.',
        'Call GET /users first — the JSON response includes id and clientId for every client automatically.',
        'In Zoho Deluge: loop through response.users and use user.get("clientId") or user.get("id") for each record.',
        'Only use /users/{idOrClientId}/deposits (or kyc, trades, etc.) when you need extra data for a user you already got from /users.',
        'Both id (12345) and clientId (TB00001234) work in the URL — pick one from the API response.',
      ],
      flow: [
        { step: 1, action: 'You call', url: 'GET /users?limit=50', note: 'No user ID in URL — only your API key header' },
        { step: 2, action: 'API returns', url: '{ users: [{ id: 12345, clientId: "TB00001234", name: "...", email: "..." }] }', note: 'id and clientId are inside each user object' },
        { step: 3, action: 'You map to Zoho', url: 'Create/update Lead using email, clientId, name from JSON', note: 'No manual ID entry needed' },
        { step: 4, action: 'Optional — extra data', url: 'GET /users/TB00001234/deposits', note: 'Use clientId from step 2 in the URL' },
      ],
    },
    userIdGuide: {
      summary: 'Every client has id (numeric) and clientId (TB… code). Both are returned automatically in GET /users — you do not need to find them in Admin unless testing manually.',
      fields: [
        { name: 'id', description: 'Numeric internal ID (e.g. 12345). Shown as #12345 on Admin → Users → user detail page.' },
        { name: 'clientId', description: 'Public client code (e.g. TB00001234). Shown in Admin → Users list and on the user profile.' },
      ],
      exampleRefs: ['12345', 'TB00001234'],
    },
    sampleResponses: {
      usersList: {
        page: 1,
        limit: 50,
        total: 1,
        users: [
          {
            id: 12345,
            clientId: 'TB00001234',
            name: 'John Doe',
            email: 'john@example.com',
            phone: '+919876543210',
            status: 'approved',
            kycStatus: 'verified',
            wallets: { main: 5000, referral: 200, options: 0, stocks: 0 },
            createdAt: '2025-01-15T10:30:00.000Z',
            updatedAt: '2026-07-20T08:00:00.000Z',
          },
        ],
      },
      singleUser: {
        user: {
          id: 12345,
          clientId: 'TB00001234',
          name: 'John Doe',
          email: 'john@example.com',
        },
      },
    },
    zohoHint: 'In Zoho CRM, use Connections → Custom API or Deluge invokeurl with the API key header. Start with GET /users — id and clientId come in the response automatically.',
    zohoSteps: [
      'In Aura Trade Admin → CRM Integration, generate an API key with users:read (and other scopes you need). Copy the full key — it is shown only once.',
      'In Zoho CRM go to Setup (gear) → Developer Space → Connections → Add Connection → Custom → give it a name (e.g. Aura Trade).',
      'Set Base URL to your Aura Trade API base URL shown above. Add a header: Authorization = Bearer YOUR_API_KEY (replace with your tbk_live_… key).',
      'Test with GET /users?limit=10 — no user ID needed. The response includes id and clientId for each client automatically.',
      'Map response fields to Zoho (email, name, clientId, phone, etc.). You do not type idOrClientId anywhere in Zoho settings — it comes from the API JSON.',
      'For scheduled sync use /users?updated_since=YYYY-MM-DDTHH:mm:ssZ — only clients changed since that time are returned.',
      'Only if you need deposits/KYC/trades for one user: use /users/{clientId}/deposits where clientId is taken from the /users response (automatic, not manual lookup).',
    ],
  });
});

export default router;

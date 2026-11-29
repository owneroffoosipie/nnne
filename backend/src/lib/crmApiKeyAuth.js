/**
 * Express middleware — authenticate CRM API requests via API key.
 * Accepts: Authorization: Bearer tbk_live_…  OR  X-API-Key: tbk_live_…
 */
import { validateApiKey, hasScope } from './crmApiKeys.js';

function extractApiKey(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (token.startsWith('tbk_live_')) return token;
  }
  const headerKey = req.headers['x-api-key'];
  if (headerKey && String(headerKey).startsWith('tbk_live_')) {
    return String(headerKey).trim();
  }
  return null;
}

export function requireCrmApiKey(...requiredScopes) {
  return async (req, res, next) => {
    try {
      const rawKey = extractApiKey(req);
      if (!rawKey) {
        return res.status(401).json({
          error: 'API key required',
          hint: 'Use Authorization: Bearer tbk_live_… or X-API-Key: tbk_live_…',
        });
      }

      const record = await validateApiKey(rawKey);
      if (!record) {
        return res.status(401).json({ error: 'Invalid or revoked API key' });
      }

      if (requiredScopes.length) {
        const ok = requiredScopes.some((scope) => hasScope(record, scope));
        if (!ok) {
          return res.status(403).json({
            error: 'Insufficient scope',
            required: requiredScopes,
          });
        }
      }

      req.crmApiKey = record;
      next();
    } catch (err) {
      console.error('[requireCrmApiKey]', err);
      res.status(500).json({ error: 'Authentication failed' });
    }
  };
}

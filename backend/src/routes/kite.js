import { Router } from 'express';
import { KiteConnect } from 'kiteconnect';
import { query } from '../db/index.js';
import {
  loadKiteOAuthCredentials,
  validateKiteApiSecret,
  validateKiteCredentialPair,
} from '../lib/kiteClient.js';
import * as tickEngine from '../tickEngine.js';

const router = Router();

/** Resolve at request time — dotenv runs after ESM imports, so module-level env reads miss .env */
function getFrontendUrl() {
  return (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
}

function friendlyKiteSessionError(err, apiKey) {
  const msg = String(err?.message || err || 'Failed to generate Kite session');
  if (/checksum/i.test(msg)) {
    const keyHint = apiKey ? ` (${apiKey.slice(0, 4)}…${apiKey.slice(-3)})` : '';
    return [
      `Invalid API Secret for API Key${keyHint}.`,
      'In developers.kite.trade → your app, copy the API Secret exactly (not the access token), save in Admin → Settings → Kite, then click Get Token again.',
      'Request tokens are single-use — start a fresh Zerodha login if you already tried once.',
    ].join(' ');
  }
  return msg;
}

/**
 * Kite OAuth redirect — register this URL in developers.kite.trade → App → Redirect URL.
 * GET /api/kite/callback?request_token=...&status=success
 */
router.get('/callback', async (req, res) => {
  const requestToken = String(req.query.request_token || '').trim();
  const status = String(req.query.status || '').trim();

  if (status && status !== 'success') {
    return res.redirect(`${getFrontendUrl()}/admin/kite-callback?error=${encodeURIComponent('Kite login was cancelled or failed.')}`);
  }
  if (!requestToken) {
    return res.redirect(`${getFrontendUrl()}/admin/kite-callback?error=${encodeURIComponent('Missing request_token from Kite.')}`);
  }

  try {
    const { apiKey, apiSecret } = await loadKiteOAuthCredentials();
    if (!apiKey || !apiSecret) {
      return res.redirect(
        `${getFrontendUrl()}/admin/kite-callback?error=${encodeURIComponent('Save API Key and API Secret in Admin → Settings → Kite first.')}`
      );
    }
    const secretCheck = validateKiteApiSecret(apiSecret);
    if (!secretCheck.ok) {
      return res.redirect(`${getFrontendUrl()}/admin/kite-callback?error=${encodeURIComponent(secretCheck.error)}`);
    }

    const kite = new KiteConnect({ api_key: apiKey });
    const session = await kite.generateSession(requestToken, apiSecret);
    const accessToken = String(session?.access_token || '').trim();
    if (!accessToken) {
      throw new Error('Kite did not return an access token.');
    }

    const check = validateKiteCredentialPair(apiKey, accessToken);
    if (!check.ok) {
      return res.redirect(`${getFrontendUrl()}/admin/kite-callback?error=${encodeURIComponent(check.error)}`);
    }

    await query(
      `INSERT INTO app_settings (\`key\`, \`value\`) VALUES ('kite_access_token', ?)
       ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`)`,
      [accessToken]
    );

    try {
      const io = req.app.get('io');
      if (io) await tickEngine.restartTickService?.(io) || tickEngine.startTickService(io);
    } catch {
      /* tick restart optional */
    }

    return res.redirect(
      `${getFrontendUrl()}/admin/kite-callback?success=1&token=${encodeURIComponent(accessToken)}`
    );
  } catch (err) {
    console.error('[kite/callback]', err);
    const { apiKey } = await loadKiteOAuthCredentials().catch(() => ({ apiKey: '' }));
    const msg = friendlyKiteSessionError(err, apiKey);
    return res.redirect(`${getFrontendUrl()}/admin/kite-callback?error=${encodeURIComponent(msg)}`);
  }
});

export default router;

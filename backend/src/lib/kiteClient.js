import { KiteConnect } from 'kiteconnect';
import { query } from '../db/index.js';

export async function getKiteCredentials() {
  const rows = await query(
    `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN ('kite_api_key', 'kite_access_token')`
  );
  const settings = {};
  rows.forEach(({ key, value }) => { settings[key] = value ?? ''; });
  const apiKey = (settings.kite_api_key || '').trim();
  const accessToken = (settings.kite_access_token || '').trim();
  if (!apiKey || !accessToken) {
    throw new Error('Kite API credentials not configured');
  }
  return { apiKey, accessToken };
}

/** Load OAuth credentials for the Kite login callback (DB first, then env). */
export async function loadKiteOAuthCredentials() {
  const rows = await query(
    `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN ('kite_api_key', 'kite_api_secret')`
  );
  const map = {};
  (rows || []).forEach(({ key, value }) => { map[key] = value ?? ''; });
  const apiKey = String(map.kite_api_key || process.env.KITE_API_KEY || '').trim();
  const apiSecret = String(map.kite_api_secret || process.env.KITE_API_SECRET || '').trim();
  return { apiKey, apiSecret };
}

/** Basic sanity checks before saving or connecting. */
export function validateKiteApiSecret(apiSecret) {
  const secret = String(apiSecret || '').trim();
  if (!secret) {
    return { ok: false, error: 'API Secret is required for OAuth token generation.' };
  }
  if (secret.length < 16) {
    return {
      ok: false,
      error: 'API Secret looks too short. Copy the full API Secret from developers.kite.trade → your app (usually ~32 characters).',
    };
  }
  return { ok: true };
}

/** Basic sanity checks before saving or connecting. */
export function validateKiteCredentialPair(apiKey, accessToken) {
  const key = String(apiKey || '').trim();
  const token = String(accessToken || '').trim();
  if (!key || !token) {
    return { ok: false, error: 'API Key and Access Token are both required.' };
  }
  if (key === token) {
    return {
      ok: false,
      error: 'API Key and Access Token must be different. Paste your API Key from Kite developer console — not the access token.',
    };
  }
  if (key.length > 24) {
    return {
      ok: false,
      error: 'API Key looks too long. Use the API Key from developers.kite.trade (not the access token).',
    };
  }
  if (token.length < 20) {
    return { ok: false, error: 'Access Token looks invalid. Generate today\'s token and paste it here.' };
  }
  return { ok: true };
}

export async function testKiteConnection() {
  const { apiKey, accessToken } = await getKiteCredentials();
  const check = validateKiteCredentialPair(apiKey, accessToken);
  if (!check.ok) throw new Error(check.error);
  const kite = new KiteConnect({ api_key: apiKey });
  kite.setAccessToken(accessToken);
  await kite.getProfile();
  return { ok: true };
}

export async function createKiteClient() {
  const { apiKey, accessToken } = await getKiteCredentials();
  const kite = new KiteConnect({ api_key: apiKey });
  kite.setAccessToken(accessToken);
  return kite;
}

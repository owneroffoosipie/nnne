/**
 * Server-side Zerodha login → TOTP → request_token → generateSession.
 * Stores access_token in app_settings. For the admin's own Kite Connect app credentials.
 */
import crypto from 'crypto';
import { KiteConnect } from 'kiteconnect';
import { query } from '../db/index.js';
import { loadKiteOAuthCredentials, validateKiteApiSecret, validateKiteCredentialPair } from './kiteClient.js';

const LOGIN_URL = 'https://kite.zerodha.com/api/login';
const TWOFA_URL = 'https://kite.zerodha.com/api/twofa';
const CONNECT_LOGIN = 'https://kite.zerodha.com/connect/login';

const AUTO_KEYS = [
  'kite_user_id',
  'kite_password',
  'kite_totp_secret',
  'kite_auto_renew_enabled',
  'kite_auto_renew_check_time',
  'kite_auto_renew_retry_minutes',
  'kite_auto_renew_max_attempts',
  'kite_auto_renew_last_run_date',
  'kite_auto_renew_last_status',
];

function clampInt(raw, { min, max, fallback }) {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function base32Decode(secret) {
  const cleaned = String(secret || '')
    .replace(/\s+/g, '')
    .replace(/=+$/g, '')
    .toUpperCase();
  if (!cleaned) throw new Error('TOTP secret is empty');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of cleaned) {
    const val = alphabet.indexOf(ch);
    if (val < 0) throw new Error('TOTP secret is not valid base32');
    bits += val.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

/** RFC 6238 TOTP (6 digits, 30s step). */
export function generateTotp(secret, { step = 30, digits = 6, t0 = Date.now() } = {}) {
  const key = base32Decode(secret);
  const counter = Math.floor(Math.floor(t0 / 1000) / step);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const mod = 10 ** digits;
  return String(code % mod).padStart(digits, '0');
}

class CookieJar {
  constructor() {
    this.map = new Map();
  }

  absorb(res) {
    const list =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : [];
    const single = res.headers.get('set-cookie');
    const all = list.length ? list : single ? [single] : [];
    for (const raw of all) {
      const part = String(raw).split(';')[0];
      const eq = part.indexOf('=');
      if (eq <= 0) continue;
      const name = part.slice(0, eq).trim();
      const value = part.slice(eq + 1).trim();
      if (!name) continue;
      this.map.set(name, value);
    }
  }

  header() {
    return [...this.map.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }
}

async function fetchJson(url, { method = 'GET', body, jar, headers = {} } = {}) {
  const init = {
    method,
    headers: {
      'X-Kite-Version': '3',
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      Accept: 'application/json, text/plain, */*',
      ...headers,
    },
    redirect: 'manual',
  };
  if (jar?.header()) init.headers.Cookie = jar.header();
  if (body != null) {
    if (body instanceof URLSearchParams) {
      init.headers['Content-Type'] = 'application/x-www-form-urlencoded';
      init.body = body.toString();
    } else {
      init.body = body;
    }
  }
  const res = await fetch(url, init);
  jar?.absorb(res);
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { res, text, json };
}

function extractRequestTokenFromUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    const token = u.searchParams.get('request_token');
    if (token) return token;
  } catch {
    /* ignore */
  }
  const m = String(urlStr || '').match(/request_token=([A-Za-z0-9]+)/);
  return m?.[1] || null;
}

async function followConnectLogin(apiKey, jar) {
  let url = `${CONNECT_LOGIN}?v=3&api_key=${encodeURIComponent(apiKey)}`;
  for (let i = 0; i < 12; i++) {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'X-Kite-Version': '3',
        Cookie: jar.header(),
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    jar.absorb(res);
    const loc = res.headers.get('location');
    if (loc) {
      const absolute = loc.startsWith('http') ? loc : new URL(loc, url).toString();
      const token = extractRequestTokenFromUrl(absolute);
      if (token) return token;
      url = absolute;
      continue;
    }
    const text = await res.text();
    const token = extractRequestTokenFromUrl(text) || extractRequestTokenFromUrl(res.url || '');
    if (token) return token;
    break;
  }
  return null;
}

export async function getKiteAutoLoginSettings() {
  const rows = await query(
    `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN (${AUTO_KEYS.map(() => '?').join(',')})`,
    AUTO_KEYS
  );
  const map = {};
  AUTO_KEYS.forEach((k) => {
    map[k] = '';
  });
  (rows || []).forEach(({ key, value }) => {
    map[key] = value ?? '';
  });
  return {
    userId: String(map.kite_user_id || '').trim(),
    password: String(map.kite_password || ''),
    totpSecret: String(map.kite_totp_secret || '').replace(/\s+/g, '').toUpperCase(),
    enabled: map.kite_auto_renew_enabled === '1' || map.kite_auto_renew_enabled === 1,
    checkTime: String(map.kite_auto_renew_check_time || '06:05').trim().slice(0, 5) || '06:05',
    retryMinutes: clampInt(map.kite_auto_renew_retry_minutes, { min: 1, max: 120, fallback: 5 }),
    maxAttempts: clampInt(map.kite_auto_renew_max_attempts, { min: 1, max: 50, fallback: 6 }),
    lastRunDate: String(map.kite_auto_renew_last_run_date || '').trim(),
    lastStatus: String(map.kite_auto_renew_last_status || '').trim(),
  };
}

export function getKiteAutoLoginPublicStatus(cfg) {
  return {
    hasUserId: !!cfg.userId,
    hasPassword: !!cfg.password,
    hasTotpSecret: !!cfg.totpSecret,
    configured: !!(cfg.userId && cfg.password && cfg.totpSecret),
    enabled: !!cfg.enabled,
    checkTime: cfg.checkTime || '06:05',
    retryMinutes: cfg.retryMinutes ?? 5,
    maxAttempts: cfg.maxAttempts ?? 6,
    lastRunDate: cfg.lastRunDate || '',
    lastStatus: cfg.lastStatus || '',
    userIdPreview: cfg.userId
      ? `${cfg.userId.slice(0, 2)}…${cfg.userId.slice(-2)}`
      : '',
  };
}

async function upsertSetting(key, value) {
  await query(
    'INSERT INTO app_settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
    [key, value == null ? '' : String(value)]
  );
}

export async function saveKiteAutoLoginSettings(input = {}) {
  const existing = await getKiteAutoLoginSettings();
  const userId =
    input.userId !== undefined || input.kite_user_id !== undefined
      ? String(input.userId ?? input.kite_user_id ?? '').trim()
      : existing.userId;

  let password = existing.password;
  if (input.password !== undefined || input.kite_password !== undefined) {
    const next = String(input.password ?? input.kite_password ?? '');
    // Empty string means "leave unchanged" when editing
    if (next !== '') password = next;
  }

  let totpSecret = existing.totpSecret;
  if (input.totpSecret !== undefined || input.kite_totp_secret !== undefined) {
    const next = String(input.totpSecret ?? input.kite_totp_secret ?? '')
      .replace(/\s+/g, '')
      .toUpperCase();
    if (next !== '') {
      // Validate base32 by decoding
      base32Decode(next);
      totpSecret = next;
    }
  }

  const enabledRaw = input.enabled ?? input.kite_auto_renew_enabled;
  const enabled =
    enabledRaw === undefined
      ? existing.enabled
      : enabledRaw === true || enabledRaw === 1 || enabledRaw === '1' || enabledRaw === 'true';

  const checkTimeRaw = input.checkTime ?? input.kite_auto_renew_check_time;
  const checkTime =
    checkTimeRaw !== undefined
      ? String(checkTimeRaw || '06:05').trim().slice(0, 5) || '06:05'
      : existing.checkTime;

  const retryRaw = input.retryMinutes ?? input.kite_auto_renew_retry_minutes;
  const retryMinutes =
    retryRaw !== undefined
      ? clampInt(retryRaw, { min: 1, max: 120, fallback: existing.retryMinutes || 5 })
      : existing.retryMinutes || 5;

  const attemptsRaw = input.maxAttempts ?? input.kite_auto_renew_max_attempts;
  const maxAttempts =
    attemptsRaw !== undefined
      ? clampInt(attemptsRaw, { min: 1, max: 50, fallback: existing.maxAttempts || 6 })
      : existing.maxAttempts || 6;

  if (userId) await upsertSetting('kite_user_id', userId);
  if (password) await upsertSetting('kite_password', password);
  if (totpSecret) await upsertSetting('kite_totp_secret', totpSecret);
  await upsertSetting('kite_auto_renew_enabled', enabled ? '1' : '0');
  await upsertSetting('kite_auto_renew_check_time', checkTime);
  await upsertSetting('kite_auto_renew_retry_minutes', String(retryMinutes));
  await upsertSetting('kite_auto_renew_max_attempts', String(maxAttempts));

  return getKiteAutoLoginPublicStatus(await getKiteAutoLoginSettings());
}

async function setLastStatus(status) {
  await upsertSetting('kite_auto_renew_last_status', status);
}

/**
 * Full renew: login + TOTP + request_token + generateSession + save access_token.
 * @returns {{ ok: true, accessToken: string, userId?: string }}
 */
export async function renewKiteAccessToken({ restartTicks = null } = {}) {
  const cfg = await getKiteAutoLoginSettings();
  if (!cfg.userId || !cfg.password || !cfg.totpSecret) {
    throw Object.assign(
      new Error('Save Zerodha user id, password, and TOTP seed in Admin → Settings → Kite first.'),
      { status: 400 }
    );
  }

  const { apiKey, apiSecret } = await loadKiteOAuthCredentials();
  if (!apiKey || !apiSecret) {
    throw Object.assign(
      new Error('Save Kite API Key and API Secret before auto-renew.'),
      { status: 400 }
    );
  }
  const secretCheck = validateKiteApiSecret(apiSecret);
  if (!secretCheck.ok) {
    throw Object.assign(new Error(secretCheck.error), { status: 400 });
  }

  const jar = new CookieJar();
  let totp;
  try {
    totp = generateTotp(cfg.totpSecret);
  } catch (err) {
    throw Object.assign(new Error(`Invalid TOTP seed: ${err.message}`), { status: 400 });
  }

  // Warm cookies
  await fetchJson(`${CONNECT_LOGIN}?v=3&api_key=${encodeURIComponent(apiKey)}`, { jar });

  const loginBody = new URLSearchParams({
    user_id: cfg.userId,
    password: cfg.password,
  });
  const login = await fetchJson(LOGIN_URL, { method: 'POST', body: loginBody, jar });
  if (!login.res.ok || login.json?.status === 'error') {
    const msg = login.json?.message || login.text?.slice(0, 200) || `Login failed (${login.res.status})`;
    throw Object.assign(new Error(`Zerodha login failed: ${msg}`), { status: 400 });
  }
  const requestId = login.json?.data?.request_id;
  if (!requestId) {
    throw Object.assign(new Error('Zerodha login did not return request_id. Check user id / password.'), {
      status: 400,
    });
  }

  const twofaBody = new URLSearchParams({
    user_id: cfg.userId,
    request_id: requestId,
    twofa_value: totp,
    twofa_type: 'totp',
    skip_session: 'true',
  });
  const twofa = await fetchJson(TWOFA_URL, { method: 'POST', body: twofaBody, jar });
  if (!twofa.res.ok || twofa.json?.status === 'error') {
    const msg = twofa.json?.message || twofa.text?.slice(0, 200) || `2FA failed (${twofa.res.status})`;
    throw Object.assign(new Error(`Zerodha TOTP failed: ${msg}`), { status: 400 });
  }

  let requestToken =
    twofa.json?.data?.request_token ||
    extractRequestTokenFromUrl(JSON.stringify(twofa.json || {}));

  if (!requestToken) {
    requestToken = await followConnectLogin(apiKey, jar);
  }
  if (!requestToken) {
    throw Object.assign(
      new Error(
        'Could not obtain request_token after TOTP. Confirm redirect URL is set in developers.kite.trade and TOTP seed is correct.'
      ),
      { status: 400 }
    );
  }

  const kite = new KiteConnect({ api_key: apiKey });
  const session = await kite.generateSession(requestToken, apiSecret);
  const accessToken = String(session?.access_token || '').trim();
  if (!accessToken) {
    throw new Error('Kite did not return an access token.');
  }
  const check = validateKiteCredentialPair(apiKey, accessToken);
  if (!check.ok) throw Object.assign(new Error(check.error), { status: 400 });

  await upsertSetting('kite_access_token', accessToken);

  const istDate = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  await upsertSetting('kite_auto_renew_last_run_date', istDate);
  await setLastStatus(`ok ${new Date().toISOString()} user=${session?.user_id || cfg.userId}`);

  if (typeof restartTicks === 'function') {
    try {
      await restartTicks();
    } catch (err) {
      console.warn('[kiteAutoLogin] tick restart:', err?.message || err);
    }
  }

  return {
    ok: true,
    accessToken,
    userId: session?.user_id || cfg.userId,
    loginTime: session?.login_time || null,
  };
}

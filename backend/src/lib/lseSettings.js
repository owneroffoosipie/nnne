import { query } from '../db/index.js';

const LSE_KEYS = [
  'lse_enabled',
  'lse_ws_url',
  'lse_api_keys',
];

let cached = { settings: null, at: 0 };
const CACHE_MS = 5000;
/** Keys we may store (extras ignored at connect time). */
const MAX_API_KEYS = 6;
/** LSE IP hard limit: max 2 concurrent WebSockets from one address. */
const MAX_LIVE_FEEDS = 2;

export function parseLseApiKeys(raw) {
  if (!raw || typeof raw !== 'string') return [];
  // Admin/DB sometimes stores literal "\n" instead of real newlines.
  const normalized = raw.replace(/\\n/g, '\n').replace(/\\r/g, '');
  const keys = normalized
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return keys.slice(0, MAX_API_KEYS);
}

export async function getLseSettings() {
  const now = Date.now();
  if (cached.settings && now - cached.at < CACHE_MS) return cached.settings;

  const rows = await query(
    `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN (${LSE_KEYS.map(() => '?').join(',')})`,
    LSE_KEYS
  );
  const map = {};
  for (const k of LSE_KEYS) map[k] = '';
  (rows || []).forEach(({ key, value }) => { map[key] = value ?? ''; });

  const settings = {
    enabled: map.lse_enabled === '1',
    wsUrl: (map.lse_ws_url || 'wss://data-ws.londonstrategicedge.com').replace(/\/$/, ''),
    apiKeys: parseLseApiKeys(map.lse_api_keys),
  };

  cached.settings = settings;
  cached.at = now;
  return settings;
}

export function invalidateLseSettingsCache() {
  cached.at = 0;
}

export async function isLseEnabled() {
  const s = await getLseSettings();
  return s.enabled && s.apiKeys.length > 0;
}

export { MAX_API_KEYS, MAX_LIVE_FEEDS };

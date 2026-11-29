import { isIgnorableIp, resolveInternetIp, isPrivateIp } from './userIp.js';

const LOOKUP_TIMEOUT_MS = 2500;

/** Normalize geo API region names (especially India) for consistent ranklists. */
const STATE_ALIASES = {
  'national capital territory of delhi': 'Delhi',
  'nct of delhi': 'Delhi',
  'delhi': 'Delhi',
  'uttar pradesh': 'Uttar Pradesh',
  'maharashtra': 'Maharashtra',
  'karnataka': 'Karnataka',
  'telangana': 'Telangana',
  'andhra pradesh': 'Andhra Pradesh',
  'tamil nadu': 'Tamil Nadu',
  'west bengal': 'West Bengal',
  'gujarat': 'Gujarat',
  'rajasthan': 'Rajasthan',
  'madhya pradesh': 'Madhya Pradesh',
  'bihar': 'Bihar',
  'punjab': 'Punjab',
  'haryana': 'Haryana',
  'kerala': 'Kerala',
  'odisha': 'Odisha',
  'orissa': 'Odisha',
  'jharkhand': 'Jharkhand',
  'assam': 'Assam',
  'chhattisgarh': 'Chhattisgarh',
  'uttarakhand': 'Uttarakhand',
  'himachal pradesh': 'Himachal Pradesh',
  'jammu and kashmir': 'Jammu & Kashmir',
  'jammu & kashmir': 'Jammu & Kashmir',
  'ladakh': 'Ladakh',
  'goa': 'Goa',
  'tripura': 'Tripura',
  'meghalaya': 'Meghalaya',
  'manipur': 'Manipur',
  'nagaland': 'Nagaland',
  'mizoram': 'Mizoram',
  'arunachal pradesh': 'Arunachal Pradesh',
  'sikkim': 'Sikkim',
  'puducherry': 'Puducherry',
  'pondicherry': 'Puducherry',
  'chandigarh': 'Chandigarh',
};

function cleanLabel(value, maxLen = 80) {
  const v = String(value || '').trim();
  if (!v) return null;
  return v.slice(0, maxLen);
}

function normalizeStateName(region, country) {
  const raw = cleanLabel(region, 80);
  if (!raw) return null;
  const countryNorm = String(country || '').trim().toLowerCase();
  if (countryNorm && countryNorm !== 'india') return raw;
  const key = raw.toLowerCase();
  if (STATE_ALIASES[key]) return STATE_ALIASES[key];
  return raw
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(' ');
}

function normalizeCityName(city) {
  const raw = cleanLabel(city, 80);
  if (!raw) return null;
  try {
    return raw.normalize('NFD').replace(/\p{M}/gu, '').trim() || raw;
  } catch {
    return raw;
  }
}

async function fetchIpApi(ip) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);
  try {
    const url = `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,message,country,regionName,city`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data || data.status !== 'success') return null;
    const country = cleanLabel(data.country, 80);
    const city = normalizeCityName(data.city);
    const state = normalizeStateName(data.regionName, country);
    return { country, state, city };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Geo lookup for a known public IP. */
export async function lookupGeoFromIp(ip) {
  if (!ip || isIgnorableIp(ip) || isPrivateIp(ip)) {
    return { ip: null, country: null, state: null, city: null };
  }
  const geo = await fetchIpApi(ip);
  return {
    ip,
    country: geo?.country || null,
    state: geo?.state || null,
    city: geo?.city || null,
  };
}

/**
 * Resolve signup location from public internet IP (best-effort).
 * @returns {{ ip: string|null, country: string|null, state: string|null, city: string|null }}
 */
export async function resolveSignupLocation(req, { internetIp } = {}) {
  const ip = resolveInternetIp(req, internetIp);
  return lookupGeoFromIp(ip);
}

/**
 * Fill missing signup_* geo on next login (including empty strings).
 */
export async function backfillSignupLocationIfMissing(userId, req, { internetIp } = {}) {
  const ip = resolveInternetIp(req, internetIp);
  if (!ip || isPrivateIp(ip)) return null;
  const geo = await lookupGeoFromIp(ip);
  if (!geo.state && !geo.city && !geo.country && !geo.ip) return null;

  const { query } = await import('../db/index.js');
  await query(
    `UPDATE users SET
       signup_ip = CASE
         WHEN signup_ip IS NULL OR TRIM(COALESCE(signup_ip, '')) = '' THEN ?
         ELSE signup_ip END,
       signup_state = CASE
         WHEN signup_state IS NULL OR TRIM(COALESCE(signup_state, '')) = '' THEN ?
         ELSE signup_state END,
       signup_city = CASE
         WHEN signup_city IS NULL OR TRIM(COALESCE(signup_city, '')) = '' THEN ?
         ELSE signup_city END,
       signup_country = CASE
         WHEN signup_country IS NULL OR TRIM(COALESCE(signup_country, '')) = '' THEN ?
         ELSE signup_country END
     WHERE id = ?
       AND (
         signup_ip IS NULL OR TRIM(COALESCE(signup_ip, '')) = ''
         OR signup_state IS NULL OR TRIM(COALESCE(signup_state, '')) = ''
         OR signup_city IS NULL OR TRIM(COALESCE(signup_city, '')) = ''
         OR signup_country IS NULL OR TRIM(COALESCE(signup_country, '')) = ''
       )`,
    [geo.ip, geo.state, geo.city, geo.country, userId]
  ).catch((err) => {
    if (err?.code !== 'ER_BAD_FIELD_ERROR') throw err;
  });
  return geo;
}

/** @returns {Promise<Array<{ state: string, userCount: number }>>} */
export async function getUsersByStateRanklist(queryFn, { limit = 20 } = {}) {
  const limitNum = Math.min(200, Math.max(1, Math.floor(Number(limit) || 20)));
  try {
    const rows = await queryFn(
      `SELECT signup_state AS state, COUNT(*) AS userCount
       FROM users
       WHERE role = 'user'
         AND signup_state IS NOT NULL
         AND TRIM(signup_state) <> ''
       GROUP BY signup_state
       ORDER BY userCount DESC, signup_state ASC
       LIMIT ${limitNum}`
    );
    return (rows || []).map((r) => ({
      state: String(r.state),
      userCount: Number(r.userCount) || 0,
    }));
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') return [];
    throw err;
  }
}

/** @returns {Promise<Array<{ city: string, state: string|null, userCount: number, label: string }>>} */
export async function getUsersByCityRanklist(queryFn, { limit = 20 } = {}) {
  const limitNum = Math.min(200, Math.max(1, Math.floor(Number(limit) || 20)));
  try {
    const rows = await queryFn(
      `SELECT signup_city AS city, signup_state AS state, COUNT(*) AS userCount
       FROM users
       WHERE role = 'user'
         AND signup_city IS NOT NULL
         AND TRIM(signup_city) <> ''
       GROUP BY signup_city, signup_state
       ORDER BY userCount DESC, signup_city ASC
       LIMIT ${limitNum}`
    );
    return (rows || []).map((r) => {
      const city = normalizeCityName(String(r.city)) || String(r.city);
      const state = r.state ? String(r.state) : null;
      return {
        city,
        state,
        userCount: Number(r.userCount) || 0,
        label: state ? `${city}, ${state}` : city,
      };
    });
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') return [];
    throw err;
  }
}

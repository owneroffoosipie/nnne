export const APP_NAME = 'Aura Trade';

const LEGACY_BRAND_NAMES = new Set([
  '',
  'aura trade',
  'auratrade',
  'aura-trade',
  'aura_trade',
]);

export function resolveAppDisplayName(appName) {
  const trimmed = String(appName ?? '').trim();
  return trimmed || APP_NAME;
}

export function isLegacyBrandName(value) {
  const n = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (LEGACY_BRAND_NAMES.has(n)) return true;
  return n === APP_NAME.toLowerCase();
}

/** Recursively replace legacy default brand strings with the live app name. */
export function applyAppNameToValue(value, appName) {
  const name = resolveAppDisplayName(appName);
  if (typeof value === 'string') {
    return value
      .replaceAll(APP_NAME, name)
      .replaceAll('AuraTrade', name.replace(/\s+/g, ''));
  }
  if (Array.isArray(value)) {
    return value.map((v) => applyAppNameToValue(v, name));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = applyAppNameToValue(v, name);
    }
    return out;
  }
  return value;
}

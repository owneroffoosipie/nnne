export const APP_NAME = "Aura Trade";
export const APP_TAGLINE = "Algo Trading, Stocks, F&O & More";
export const APP_DESCRIPTION =
  "Aura Trade — automated algo bots plus NSE stocks, F&O, MCX commodities, crypto, forex, indices, and US stocks. Live prices, smart orders, and a unified wallet.";

const LEGACY_BRAND_NAMES = new Set([
  "",
  "aura trade",
  "auratrade",
  "aura-trade",
  "aura_trade",
]);

/** Prefer admin-configured app name; ignore blank values. */
export function resolveAppDisplayName(appName) {
  const trimmed = String(appName ?? "").trim();
  return trimmed || APP_NAME;
}

/** True when stored brand text is empty or a legacy default (should follow settings app_name). */
export function isLegacyBrandName(value) {
  const n = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  if (LEGACY_BRAND_NAMES.has(n)) return true;
  return n === APP_NAME.toLowerCase();
}

/**
 * Hero / watermark brand word: use settings app name unless admin set a custom brandWord
 * that is not a legacy default.
 */
export function resolveBrandWord(storedBrandWord, appName) {
  const display = resolveAppDisplayName(appName);
  if (isLegacyBrandName(storedBrandWord)) return display;
  return String(storedBrandWord).trim() || display;
}

export function appDescriptionFor(appName) {
  const name = resolveAppDisplayName(appName);
  return APP_DESCRIPTION.replaceAll(APP_NAME, name);
}

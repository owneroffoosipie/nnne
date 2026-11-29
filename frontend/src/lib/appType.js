export const APP_TYPE_NORMAL = "normal";
export const APP_TYPE_PAPER = "paper";

export function normalizeAppType(value) {
  const v = String(value || "").toLowerCase();
  return v === APP_TYPE_PAPER ? APP_TYPE_PAPER : APP_TYPE_NORMAL;
}

export function isPaperTrading(appType) {
  return normalizeAppType(appType) === APP_TYPE_PAPER;
}

export function isNormalTrading(appType) {
  return normalizeAppType(appType) === APP_TYPE_NORMAL;
}

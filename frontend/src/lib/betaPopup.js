const DEFAULT_TITLE = "Beta Version";
const DEFAULT_MESSAGE =
  "This is a beta version of the app. If you encounter any problem in trading or find any bug, please report it to customer support immediately.";

export function parseBetaPopupEnabled(value) {
  if (value === undefined || value === null || value === "") return false;
  if (value === false || value === 0) return false;
  const s = String(value).trim().toLowerCase();
  return s === "1" || s === "true" || s === "yes" || s === "on";
}

export function getBetaPopupContent(settings = {}) {
  const title = String(settings.beta_popup_title || "").trim() || DEFAULT_TITLE;
  const message = String(settings.beta_popup_message || "").trim() || DEFAULT_MESSAGE;
  const version = String(settings.beta_popup_version || "1").trim() || "1";
  return { title, message, version };
}

export function betaPopupDismissKey(version) {
  return `beta_popup_dismissed_v${version || "1"}`;
}

export function isBetaPopupDismissed(version) {
  try {
    return localStorage.getItem(betaPopupDismissKey(version)) === "1";
  } catch {
    return false;
  }
}

export function dismissBetaPopup(version) {
  try {
    localStorage.setItem(betaPopupDismissKey(version), "1");
  } catch {
    /* ignore */
  }
}

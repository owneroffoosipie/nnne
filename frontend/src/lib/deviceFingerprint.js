/**
 * Lightweight browser fingerprint (no canvas).
 * Stable enough to link multi-accounts on the same device/browser profile.
 */
export function getDeviceFingerprint() {
  if (typeof window === "undefined") return null;
  try {
    const nav = window.navigator || {};
    const screen = window.screen || {};
    const parts = [
      nav.userAgent || "",
      nav.language || "",
      (nav.languages || []).join(",") || "",
      nav.platform || "",
      String(nav.hardwareConcurrency || ""),
      String(nav.maxTouchPoints || 0),
      String(screen.width || ""),
      String(screen.height || ""),
      String(screen.colorDepth || ""),
      String(screen.pixelDepth || ""),
      Intl.DateTimeFormat().resolvedOptions().timeZone || "",
      String(new Date().getTimezoneOffset()),
    ];
    const raw = parts.join("|");
    // FNV-1a 32-bit → hex (fast, deterministic)
    let h = 0x811c9dc5;
    for (let i = 0; i < raw.length; i++) {
      h ^= raw.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (`00000000${(h >>> 0).toString(16)}`).slice(-8);
  } catch {
    return null;
  }
}

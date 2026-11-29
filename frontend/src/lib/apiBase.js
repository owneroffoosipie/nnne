/**
 * Browser API base URL. Uses same-origin /api rewrites when NEXT_PUBLIC_API_URL
 * points at localhost but the app is opened from another host (e.g. LAN IP on mobile).
 * In local dev, always prefer same-origin rewrites to avoid CORS / port flakiness.
 */
export function getClientApiBase() {
  if (typeof window === "undefined") {
    return process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
  }

  const envUrl = process.env.NEXT_PUBLIC_API_URL;
  if (!envUrl) return "";

  try {
    const parsed = new URL(envUrl);
    const localHosts = new Set(["localhost", "127.0.0.1"]);

    // Local backend URL → always proxy via Next.js /api rewrites
    if (localHosts.has(parsed.hostname)) return "";

    // Production: same host as page → relative /api
    if (parsed.hostname === window.location.hostname) return "";

    // LAN/mobile: page host differs from env localhost → relative /api
    if (localHosts.has(parsed.hostname) && !localHosts.has(window.location.hostname)) {
      return "";
    }
  } catch {
    return "";
  }

  return envUrl.replace(/\/$/, "");
}

export function getSocketUrl() {
  if (typeof window === "undefined") {
    return process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
  }

  const apiBase = getClientApiBase();
  if (apiBase) return apiBase;

  const { hostname, protocol } = window.location;
  if (hostname === "localhost" || hostname === "127.0.0.1") {
    return `${protocol}//${hostname}:4000`;
  }

  return window.location.origin;
}

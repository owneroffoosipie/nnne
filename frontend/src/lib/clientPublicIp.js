/**
 * Detect the user's public internet IP from the browser (WAN / ISP exit IP).
 * Used when the API server only sees 127.0.0.1 (local dev) or an internal proxy IP.
 * No user input — fetched automatically before signup/login.
 */
let cachedIp = null;
let pending = null;

export async function getClientPublicIp() {
  if (cachedIp) return cachedIp;
  if (pending) return pending;

  pending = fetch("https://api.ipify.org?format=json", { cache: "no-store" })
    .then((r) => r.json().catch(() => ({})))
    .then((d) => {
      const ip = d?.ip && /^\d{1,3}(\.\d{1,3}){3}$/.test(String(d.ip)) ? String(d.ip) : null;
      cachedIp = ip;
      return ip;
    })
    .catch(() => null)
    .finally(() => {
      pending = null;
    });

  return pending;
}

/** Same-origin API path in the browser (uses Next.js /api rewrite). */
export function getPublicSettingsUrl(path = "/api/settings") {
  if (typeof window !== "undefined") {
    return path.startsWith("/") ? path : `/${path}`;
  }
  const base = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000").replace(/\/$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

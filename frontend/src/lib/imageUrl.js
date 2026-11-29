import { getClientApiBase } from "@/lib/apiBase";

/**
 * Converts a stored path (e.g. /uploads/logos/logo.png) to a full URL for display.
 * If path is already a full URL, returns as-is.
 */
export function getImageUrl(path) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  const base = getClientApiBase();
  return `${base}${path.startsWith("/") ? "" : "/"}${path}`;
}

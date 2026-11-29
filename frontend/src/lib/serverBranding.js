import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE, appDescriptionFor, resolveAppDisplayName } from "@/lib/branding";

const API_BASE = (
  process.env.API_REWRITE_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:4000"
).replace(/\/$/, "");

export async function fetchPublicBranding() {
  try {
    const res = await fetch(`${API_BASE}/api/settings`, {
      next: { revalidate: 60 },
    });
    if (!res.ok) throw new Error("settings fetch failed");
    const data = await res.json();
    const app_name = resolveAppDisplayName(data?.settings?.app_name);
    const app_logo_url = String(data?.settings?.app_logo_url || "").trim();
    return { app_name, app_logo_url };
  } catch {
    return { app_name: APP_NAME, app_logo_url: "" };
  }
}

const INTERNAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/**
 * Browser-facing asset URL for favicon / manifest icons.
 * Internal rewrite hosts (127.0.0.1) are not reachable from phones, so those
 * become same-origin paths that nginx can proxy.
 */
export function toBrandingAssetUrl(path) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) {
    try {
      const u = new URL(path);
      if (INTERNAL_HOSTS.has(u.hostname)) return `${u.pathname}${u.search}`;
    } catch {
      /* keep original */
    }
    return path;
  }
  return path.startsWith("/") ? path : `/${path}`;
}

export function toAbsoluteBrandingAssetUrl(path) {
  const rel = toBrandingAssetUrl(path);
  if (!rel) return "";
  if (rel.startsWith("http://") || rel.startsWith("https://")) return rel;
  const origin = (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.FRONTEND_URL ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
  return `${origin}${rel.startsWith("/") ? rel : `/${rel}`}`;
}

export function buildBrandingMetadata(branding) {
  const appName = resolveAppDisplayName(branding?.app_name);
  const logoPath = String(branding?.app_logo_url || "").trim();
  const bust = encodeURIComponent(logoPath.split("/").pop() || "default");
  const icons = {
    icon: [{ url: `/icon/192?v=${bust}`, type: "image/png", sizes: "192x192" }],
    apple: [{ url: `/apple-icon?v=${bust}`, sizes: "180x180", type: "image/png" }],
    shortcut: [`/icon/192?v=${bust}`],
  };

  return {
    title: {
      default: `${appName} — ${APP_TAGLINE}`,
      template: `%s — ${appName}`,
    },
    description: appDescriptionFor(appName),
    applicationName: appName,
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: appName,
    },
    other: {
      "mobile-web-app-capable": "yes",
      "apple-mobile-web-app-capable": "yes",
    },
    icons,
  };
}

export { APP_TAGLINE, APP_DESCRIPTION, APP_NAME };

import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE } from "@/lib/branding";
import { fetchPublicBranding } from "@/lib/serverBranding";

export default async function manifest() {
  const { app_name, app_logo_url } = await fetchPublicBranding();
  // Cache-bust so phones pick up a new logo after admin upload (home-screen icons stick hard).
  const v = encodeURIComponent(
    String(app_logo_url || "default").split("/").pop() || "default"
  );

  return {
    name: `${app_name} — ${APP_TAGLINE}`,
    short_name: app_name,
    description: APP_DESCRIPTION.replaceAll(APP_NAME, app_name),
    start_url: "/dashboard/watchlist",
    scope: "/",
    id: "/",
    display: "standalone",
    display_override: ["standalone", "browser"],
    background_color: "#F7F8FA",
    theme_color: "#F7F8FA",
    orientation: "portrait-primary",
    icons: [
      {
        src: `/icon/192?v=${v}`,
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: `/icon/512?v=${v}`,
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: `/icon/512?maskable=1&v=${v}`,
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}

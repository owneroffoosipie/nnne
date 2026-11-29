import { buildBrandingIcon, iconResponse } from "@/lib/pwaIcon";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED = new Set([180, 192, 512]);

/**
 * GET /icon/192 | /icon/512 | /icon/180
 * Optional ?maskable=1 for Android adaptive safe-zone padding.
 */
export async function GET(req, ctx) {
  const params = await ctx.params;
  const raw = Array.isArray(params?.size) ? params.size[0] : params?.size;
  const size = Number(String(raw || "").replace(/\.png$/i, ""));
  if (!ALLOWED.has(size)) {
    return new Response("Not found", { status: 404 });
  }

  const url = new URL(req.url);
  const maskable =
    url.searchParams.get("maskable") === "1" ||
    url.searchParams.get("purpose") === "maskable";

  try {
    const { png } = await buildBrandingIcon(size, { maskable });
    return iconResponse(png);
  } catch (err) {
    console.error("[pwa-icon]", err);
    return new Response("Icon error", { status: 500 });
  }
}

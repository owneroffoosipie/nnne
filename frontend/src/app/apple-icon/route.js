import { buildBrandingIcon, iconResponse } from "@/lib/pwaIcon";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Apple touch icon — sharp 180×180 PNG */
export async function GET() {
  try {
    const { png } = await buildBrandingIcon(180, { maskable: false });
    return iconResponse(png);
  } catch (err) {
    console.error("[apple-icon]", err);
    return new Response("Icon error", { status: 500 });
  }
}

import fs from "fs/promises";
import path from "path";
import sharp from "sharp";
import { fetchPublicBranding, toAbsoluteBrandingAssetUrl } from "@/lib/serverBranding";

const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };
const BLUE = { r: 0, g: 82, b: 255, alpha: 1 };

function uploadsRoot() {
  return (
    process.env.UPLOADS_DIR ||
    path.resolve(process.cwd(), "..", "uploads")
  );
}

/** Prefer reading logo from disk (sharp-quality); fall back to HTTP. */
export async function loadLogoBuffer(logoPath) {
  const rel = String(logoPath || "").trim();
  if (!rel) return null;

  if (rel.startsWith("/uploads/")) {
    const local = path.join(uploadsRoot(), rel.replace(/^\/uploads\//, ""));
    try {
      return await fs.readFile(local);
    } catch {
      /* fall through */
    }
  }

  const url = toAbsoluteBrandingAssetUrl(rel);
  if (!url) return null;
  try {
    const res = await fetch(url, { next: { revalidate: 30 } });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length ? buf : null;
  } catch {
    return null;
  }
}

async function letterFallback(size, letter) {
  const fontSize = Math.round(size * 0.42);
  const svg = `
    <svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="var(--primary)"/>
      <text x="50%" y="52%" text-anchor="middle" dominant-baseline="middle"
        font-family="Arial, Helvetica, sans-serif" font-weight="800"
        font-size="${fontSize}" fill="#ffffff">${letter}</text>
    </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/**
 * Crisp PWA / apple icons via sharp (Lanczos) — not Next ImageResponse,
 * which softens embedded logos and makes home-screen icons look blurry.
 *
 * @param {object} opts
 * @param {number} opts.size
 * @param {boolean} [opts.maskable] — Android adaptive safe-zone (~20% pad)
 * @param {Buffer|null} [opts.logoBuffer]
 * @param {string} [opts.letter]
 */
export async function renderPwaIcon({
  size,
  maskable = false,
  logoBuffer = null,
  letter = "A",
}) {
  if (!logoBuffer?.length) {
    return letterFallback(size, letter);
  }

  // "any" icons: near full-bleed for sharp launcher tiles.
  // Maskable: keep logo inside the 80% safe zone so circle/squircle crops don't clip.
  const padRatio = maskable ? 0.2 : 0.04;
  const inner = Math.max(1, Math.round(size * (1 - padRatio * 2)));

  let prepared = logoBuffer;
  try {
    // Drop empty margins so the mark fills the tile (common cause of "tiny blurry" icons).
    prepared = await sharp(logoBuffer).trim({ threshold: 16 }).toBuffer();
  } catch {
    prepared = logoBuffer;
  }

  const logo = await sharp(prepared)
    .rotate() // honor EXIF orientation
    .resize(inner, inner, {
      fit: "contain",
      background: { r: 255, g: 255, b: 255, alpha: 0 },
      kernel: sharp.kernel.lanczos3,
      // Upscale small sources rather than leaving a soft tiny mark in a big tile
      withoutEnlargement: false,
    })
    .png()
    .toBuffer();

  return sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: WHITE,
    },
  })
    .composite([{ input: logo, gravity: "centre" }])
    .png({ compressionLevel: 9, adaptiveFiltering: true, force: true })
    .toBuffer();
}

export async function buildBrandingIcon(size, { maskable = false } = {}) {
  const branding = await fetchPublicBranding();
  const logoBuffer = await loadLogoBuffer(branding.app_logo_url);
  const letter = String(branding.app_name || "A").trim().charAt(0).toUpperCase() || "A";
  const png = await renderPwaIcon({ size, maskable, logoBuffer, letter });
  const bust = encodeURIComponent(
    String(branding.app_logo_url || "default").split("/").pop() || "default"
  );
  return { png, bust, branding };
}

export function iconResponse(png, { maxAge = 60 } = {}) {
  return new Response(png, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": `public, max-age=${maxAge}, s-maxage=${maxAge}, stale-while-revalidate=300`,
    },
  });
}

"use client";

import { useAppDisplayName } from "@/context/AppSettingsContext";
import { resolveBrandWord } from "@/lib/branding";

/** Large faded brand text — same style as CTA background watermark */
export function BrandWatermark({ text, className = "", tone = "primary" }) {
  const displayName = useAppDisplayName();
  const display = resolveBrandWord(text, displayName).replace(/\s+/g, "").toUpperCase();
  const color = tone === "white" ? "text-white/15" : "text-primary/10";
  return (
    <span
      className={`pointer-events-none block select-none text-center font-bold tracking-tighter ${color} ${className}`}
    >
      {display}
    </span>
  );
}

"use client";

import { useState } from "react";
import { getImageUrl } from "@/lib/imageUrl";
import { getInstrumentInitials, getInstrumentAvatarGradient } from "@/lib/instrumentAvatar";

const SIZES = {
  sm: { box: "size-9", text: "text-[10px]" },
  md: { box: "size-11", text: "text-[11px]" },
  sheet: { box: "size-10", text: "text-[10px]" },
  lg: { box: "size-12", text: "text-xs" },
};

export default function InstrumentAvatar({
  symbol,
  logoUrl,
  size = "md",
  rounded = "rounded-full",
  className = "",
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const sizeCls = SIZES[size] || SIZES.md;
  const src = logoUrl && !imgFailed ? getImageUrl(logoUrl) : "";
  const initials = getInstrumentInitials(symbol);
  const { from, to } = getInstrumentAvatarGradient(symbol);

  if (src) {
    return (
      <img
        src={src}
        alt=""
        onError={() => setImgFailed(true)}
        className={`${sizeCls.box} shrink-0 object-cover ring-1 ring-zinc-100 shadow-sm dark:ring-zinc-800 ${rounded} ${className}`}
      />
    );
  }

  return (
    <div
      className={`${sizeCls.box} flex shrink-0 items-center justify-center shadow-sm ring-1 ring-black/5 ${rounded} ${className}`}
      style={{ background: `linear-gradient(145deg, ${from} 0%, ${to} 100%)` }}
      aria-hidden
    >
      <span className={`${sizeCls.text} font-bold leading-none tracking-tight text-white`}>
        {initials}
      </span>
    </div>
  );
}

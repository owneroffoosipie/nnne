"use client";

import { useId } from "react";
import { getImageUrl } from "@/lib/imageUrl";
import { getAvatarInitials } from "@/lib/avatar";

const SIZES = {
  xs: { box: "size-6", text: "text-[9px]", art: 24 },
  sm: { box: "size-7", text: "text-[10px]", art: 28 },
  md: { box: "size-10", text: "text-sm", art: 40 },
  lg: { box: "size-12", text: "text-base", art: 48 },
  xl: { box: "size-16", text: "text-xl", art: 64 },
  "2xl": { box: "size-24", text: "text-2xl", art: 96 },
  nav: { box: "size-[22px]", text: "text-[8px]", art: 22 },
};

/** Soft default circle illustration when no photo is set. */
function DefaultAvatarArt({ size = 40, gradId }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden className="size-full">
      <circle cx="20" cy="20" r="20" fill={`url(#${gradId})`} />
      <circle cx="20" cy="15" r="6.5" fill="#fff" fillOpacity="0.92" />
      <path
        d="M7.5 33.5c1.8-7 6.2-10.5 12.5-10.5S31.7 26.5 33.5 33.5"
        fill="#fff"
        fillOpacity="0.92"
      />
      <defs>
        <linearGradient id={gradId} x1="6" y1="4" x2="34" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="hsl(340 72% 48%)" />
          <stop offset="1" stopColor="hsl(340 72% 32%)" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export default function UserAvatar({
  name,
  profilePicture,
  size = "md",
  className = "",
  rounded = "rounded-full",
  /** When true and no photo, show illustrated circle instead of initials. */
  showDefaultArt = true,
}) {
  const uid = useId().replace(/:/g, "");
  const sizeCls = SIZES[size] || SIZES.md;
  const src = getImageUrl(profilePicture);
  const initials = getAvatarInitials(name);
  const boxClass = `${sizeCls.box} ${rounded} ${className}`.trim();

  if (src) {
    return (
      <img
        src={src}
        alt={name ? `${name} profile` : "Profile"}
        className={`${boxClass} object-cover shrink-0 ring-1 ring-black/5`}
      />
    );
  }

  if (showDefaultArt) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center overflow-hidden ${boxClass}`}
        aria-label={name ? `${name} profile` : "Profile"}
      >
        <DefaultAvatarArt size={sizeCls.art} gradId={`av-${uid}`} />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center bg-primary/12 font-bold text-primary ${boxClass} ${sizeCls.text}`}
      aria-hidden={name ? undefined : true}
    >
      {initials}
    </span>
  );
}

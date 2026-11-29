"use client";

import { BarChart3 } from "lucide-react";
import { usePathname } from "next/navigation";
import { useAppSettings, useAppDisplayName } from "@/context/AppSettingsContext";
import { useTheme } from "@/context/ThemeContext";
import { getImageUrl } from "@/lib/imageUrl";

/**
 * AppLogo — theme-aware logo (light / dark uploads from admin branding).
 * AppBrand — logo + app name side by side.
 */

function useThemeLogoUrl() {
  const { app_logo_url, app_logo_dark_url } = useAppSettings();
  const { theme } = useTheme();
  const pathname = usePathname() || "/";
  // Landing forces light chrome — always use the light logo there.
  const forceLight = pathname === "/" || pathname === "";
  const preferDark = theme === "dark" && !forceLight;
  if (preferDark) return app_logo_dark_url || app_logo_url || "";
  return app_logo_url || app_logo_dark_url || "";
}

export function AppLogo({ size = "md", className = "" }) {
  const logoUrl = useThemeLogoUrl();
  const displayName = useAppDisplayName();

  const boxDim = size === "sm" ? "size-7" : size === "lg" ? "size-12" : "size-9";
  const iconDim = size === "sm" ? "size-4" : size === "lg" ? "size-6" : "size-5";
  const imgHeight = size === "sm" ? "h-8" : size === "lg" ? "h-12" : "h-9";
  const imgMaxWidth = size === "sm" ? "max-w-[120px]" : size === "lg" ? "max-w-[200px]" : "max-w-[150px]";

  if (logoUrl) {
    return (
      <img
        src={getImageUrl(logoUrl)}
        alt={`${displayName} logo`}
        className={`${imgHeight} w-auto ${imgMaxWidth} shrink-0 object-contain object-left ${className}`}
      />
    );
  }

  return (
    <div className={`flex ${boxDim} shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground ${className}`}>
      <BarChart3 className={iconDim} />
    </div>
  );
}

export function AppBrand({ size = "md", className = "" }) {
  const displayName = useAppDisplayName();
  const textSize = size === "sm" ? "text-sm" : size === "lg" ? "text-2xl" : "text-base";

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <AppLogo size={size} />
      <span className={`font-display font-bold tracking-tight text-foreground ${textSize}`}>
        {displayName}
      </span>
    </div>
  );
}

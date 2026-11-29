"use client";

import { useEffect } from "react";
import { useAppSettings } from "@/context/AppSettingsContext";

function upsertLink(rel, href, attrs = {}) {
  if (!href) return;
  let link = document.querySelector(`link[rel="${rel}"]`);
  if (!link) {
    link = document.createElement("link");
    link.rel = rel;
    document.head.appendChild(link);
  }
  link.href = href;
  if (attrs.type) link.type = attrs.type;
  if (attrs.sizes) link.sizes = attrs.sizes;
}

/** Prefer crisp generated PWA tiles over the raw upload (often soft when scaled). */
export default function DynamicFavicon() {
  const { app_logo_url: logo } = useAppSettings();

  useEffect(() => {
    const bust = encodeURIComponent(String(logo || "default").split("/").pop() || "default");
    upsertLink("icon", `/icon/192?v=${bust}`, { type: "image/png", sizes: "192x192" });
    upsertLink("shortcut icon", `/icon/192?v=${bust}`);
    upsertLink("apple-touch-icon", `/apple-icon?v=${bust}`, { sizes: "180x180" });
  }, [logo]);

  return null;
}

"use client";

import { useEffect, useRef } from "react";
import { useAppSettings, useAppSettingsLoaded } from "@/context/AppSettingsContext";
import { APP_NAME, APP_TAGLINE, resolveAppDisplayName } from "@/lib/branding";

/** Keeps browser tab title in sync when admin app name loads or changes client-side. */
export default function DynamicAppTitle() {
  const { app_name } = useAppSettings();
  const loaded = useAppSettingsLoaded();
  const name = resolveAppDisplayName(app_name);
  const prevName = useRef(null);

  useEffect(() => {
    if (!loaded && name === APP_NAME) return;

    const oldName = prevName.current;
    prevName.current = name;
    const title = document.title || "";
    const sep = " — ";

    const replaceBrand = (from, to) => {
      if (!from || from === to) return false;
      if (title.includes(`${from}${sep}`)) {
        document.title = title.split(`${from}${sep}`).join(`${to}${sep}`);
        return true;
      }
      if (title.endsWith(`${sep}${from}`)) {
        document.title = title.slice(0, -(sep.length + from.length)) + sep + to;
        return true;
      }
      if (title === from || title === `${from}${sep}${APP_TAGLINE}`) {
        document.title = `${to}${sep}${APP_TAGLINE}`;
        return true;
      }
      return false;
    };

    if (oldName && replaceBrand(oldName, name)) return;
    if (replaceBrand(APP_NAME, name)) return;
    if (replaceBrand("AuraTrade", name)) return;

    if (!title.trim() || title === APP_NAME || title === name) {
      document.title = `${name}${sep}${APP_TAGLINE}`;
    }
  }, [name, loaded]);

  return null;
}

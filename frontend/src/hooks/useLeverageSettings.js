"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAppSettings } from "@/context/AppSettingsContext";
import { safeJson } from "@/lib/safeJson";

const API_BASE = "";

/** Global app settings merged with per-user leverage overrides from /api/user/me. */
export function useLeverageSettings(tokenProp) {
  const globalSettings = useAppSettings();
  const [userLeverage, setUserLeverage] = useState(null);

  const token =
    tokenProp ??
    (typeof window !== "undefined" ? localStorage.getItem("token") : null);

  const refresh = useCallback(() => {
    if (!token) {
      setUserLeverage(null);
      return Promise.resolve();
    }
    return fetch(`${API_BASE}/api/user/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => safeJson(r, {}))
      .then((d) => {
        setUserLeverage(d?.user?.leverage_settings ?? null);
      })
      .catch(() => setUserLeverage(null));
  }, [token]);

  useEffect(() => {
    refresh();
    const onRefresh = () => refresh();
    window.addEventListener("wallet:refresh", onRefresh);
    return () => window.removeEventListener("wallet:refresh", onRefresh);
  }, [refresh]);

  return useMemo(() => {
    if (!userLeverage) return globalSettings;
    return { ...globalSettings, ...userLeverage };
  }, [globalSettings, userLeverage]);
}

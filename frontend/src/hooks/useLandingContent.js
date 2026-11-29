"use client";

import { useCallback, useEffect, useState } from "react";
import { safeJson } from "@/lib/safeJson";
import { getPublicSettingsUrl } from "@/lib/publicApiUrl";

export function useLandingContent() {
  const [content, setContent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(getPublicSettingsUrl("/api/landing-content"), { cache: "no-store" });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Failed to load landing content");
      setContent(data.content || null);
    } catch (e) {
      setError(e.message || "Failed to load landing content");
      setContent(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { content, loading, error, reload: load };
}

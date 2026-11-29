"use client";

import { useState, useEffect, useRef } from "react";
import { safeJson } from "@/lib/safeJson";
import { normalizeBrokerageSegment } from "@/lib/leverageMargin";

const API_BASE = "";
const DEBOUNCE_MS = 400;

/**
 * Fetches brokerage + other taxes for a given turnover and order side (buy | sell).
 * Pass segment (stocks | options | futures | mcx) and optional auth token for per-user rates.
 */
export function useOrderCharges(turnover, side, { segment = "options", token = "" } = {}) {
  const [charges, setCharges] = useState(null);
  const [loading, setLoading] = useState(false);
  const hasLoadedRef = useRef(false);
  const brokerageSegment = normalizeBrokerageSegment(segment);

  useEffect(() => {
    const t = Number(turnover) || 0;
    if (t <= 0 || !side) {
      setCharges(null);
      hasLoadedRef.current = false;
      setLoading(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      if (!hasLoadedRef.current) setLoading(true);
      const headers = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      fetch(
        `${API_BASE}/api/settings/order-charges?` +
          new URLSearchParams({
            turnover: String(t),
            side,
            segment: brokerageSegment,
          }),
        { headers }
      )
        .then((r) => safeJson(r, {}))
        .then((d) => {
          if (cancelled) return;
          if (d.error) setCharges(null);
          else {
            setCharges(d);
            hasLoadedRef.current = true;
          }
        })
        .catch(() => {
          if (!cancelled) setCharges(null);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [turnover, side, brokerageSegment, token]);

  return { charges, loading: loading && !charges };
}

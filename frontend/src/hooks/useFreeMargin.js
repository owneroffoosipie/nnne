"use client";

import { useState, useEffect } from "react";
import { safeJson } from "@/lib/safeJson";

const API_BASE = "";

/** Live free margin from /api/user/me (equity − used margin, incl. MTM). */
export function useFreeMargin(token) {
  const [freeMargin, setFreeMargin] = useState(null);
  const [bonusWalletBalance, setBonusWalletBalance] = useState(0);
  const [bonusUsagePercent, setBonusUsagePercent] = useState(0);
  const [loading, setLoading] = useState(!!token);

  useEffect(() => {
    if (!token) {
      setFreeMargin(null);
      setBonusWalletBalance(0);
      setBonusUsagePercent(0);
      setLoading(false);
      return;
    }
    let cancelled = false;
    const load = () => {
      setLoading(true);
      fetch(`${API_BASE}/api/user/me`, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => safeJson(r, {}))
        .then((d) => {
          if (cancelled) return;
          const u = d.user || {};
          const raw = u.free_margin ?? u.margin_available ?? u.available_balance;
          setFreeMargin(raw != null && !Number.isNaN(Number(raw)) ? Number(raw) : null);
          setBonusWalletBalance(Math.max(0, Number(u.bonus_wallet_balance) || 0));
          setBonusUsagePercent(Math.max(0, Number(u.bonus_usage_percent) || 0));
        })
        .catch(() => {
          if (!cancelled) {
            setFreeMargin(null);
            setBonusWalletBalance(0);
            setBonusUsagePercent(0);
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    };
    load();
    const onRefresh = () => load();
    window.addEventListener("wallet:refresh", onRefresh);
    return () => {
      cancelled = true;
      window.removeEventListener("wallet:refresh", onRefresh);
    };
  }, [token]);

  return { freeMargin, bonusWalletBalance, bonusUsagePercent, loading };
}

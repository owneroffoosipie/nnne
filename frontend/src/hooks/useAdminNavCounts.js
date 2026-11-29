"use client";

import { useCallback, useEffect, useState } from "react";
import { safeJson } from "@/lib/safeJson";
import { useChatSocket } from "@/hooks/useChat";

/**
 * Sidebar badge counts. Optional pollMs overrides the default 45s interval
 * (used when deposit/withdraw request alerts drive faster polling).
 */
export function useAdminNavCounts(enabled = true, pollMs = 45000) {
  const [counts, setCounts] = useState({
    users: 0,
    chat: 0,
    depositRequests: 0,
    withdrawalRequests: 0,
    kycRequests: 0,
    referralTransfers: 0,
    distributorWithdrawals: 0,
  });

  const applyCounts = useCallback((data) => {
    if (!data || typeof data !== "object") return;
    setCounts({
      users: data.users ?? 0,
      chat: data.chat ?? 0,
      depositRequests: data.depositRequests ?? 0,
      withdrawalRequests: data.withdrawalRequests ?? 0,
      kycRequests: data.kycRequests ?? 0,
      referralTransfers: data.referralTransfers ?? 0,
      distributorWithdrawals: data.distributorWithdrawals ?? 0,
    });
  }, []);

  const loadCounts = useCallback(async () => {
    if (!enabled || typeof window === "undefined") return null;
    const token = localStorage.getItem("token");
    if (!token) return null;
    try {
      const res = await fetch("/api/admin/nav-counts", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeJson(res, {});
      if (res.ok) {
        applyCounts(data);
        return data;
      }
    } catch {
      /* ignore polling errors */
    }
    return null;
  }, [enabled, applyCounts]);

  useEffect(() => {
    if (!enabled) return undefined;
    // When alerts hook owns polling (pollMs === 0), only load once for badges.
    if (!pollMs) {
      loadCounts();
      return undefined;
    }
    loadCounts();
    const id = setInterval(loadCounts, pollMs);
    return () => clearInterval(id);
  }, [enabled, loadCounts, pollMs]);

  useChatSocket("admin", {
    enabled,
    onUnread: ({ total, unread }) => {
      const n = total ?? unread;
      if (n != null) setCounts((prev) => ({ ...prev, chat: n }));
    },
    onThreadUpdate: () => loadCounts(),
  });

  return { counts, refreshCounts: loadCounts, applyCounts };
}

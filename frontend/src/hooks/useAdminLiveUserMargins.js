"use client";

import { useEffect, useRef, useState } from "react";
import { safeJson } from "@/lib/safeJson";
import { applyLiveUserMargins, sumPnlByUser } from "@/lib/adminLiveMargin";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

/**
 * Live admin user margin:
 * - fullBook=true: recompute from all position rows + LTP ticks (All tab)
 * - fullBook=false: poll /api/admin/users-margin-risk every pollMs
 */
export function useAdminLiveUserMargins(
  users,
  { positions = [], fullBook = false, pollMs = 12000, enabled = true, refreshKey = 0 } = {}
) {
  const [snapshotPnlByUser, setSnapshotPnlByUser] = useState(null);
  const [polledUsers, setPolledUsers] = useState(null);
  const snapshotReady = useRef(false);
  const positionsRef = useRef(positions);
  positionsRef.current = positions;

  useEffect(() => {
    snapshotReady.current = false;
    setSnapshotPnlByUser(null);
    setPolledUsers(null);
  }, [refreshKey]);

  useEffect(() => {
    if (!fullBook || !enabled) return;
    if (!positions.length) return;
    if (snapshotReady.current) return;
    const map = sumPnlByUser(positions);
    if (map.size === 0) return;
    snapshotReady.current = true;
    setSnapshotPnlByUser(new Map(map));
  }, [fullBook, enabled, positions, refreshKey]);

  useEffect(() => {
    if (fullBook || !enabled) return;
    const ids = [...new Set((users || []).map((u) => Number(u.userId)).filter(Number.isFinite))];
    if (!ids.length) {
      setPolledUsers(null);
      return;
    }

    let cancelled = false;
    const fetchMargin = async () => {
      try {
        const res = await fetch(
          `${API_BASE}/api/admin/users-margin-risk?user_ids=${ids.join(",")}`,
          { headers: { Authorization: `Bearer ${token()}` } }
        );
        const data = await safeJson(res, { users: [] });
        if (!cancelled && res.ok) {
          setPolledUsers(data.users || []);
          setSnapshotPnlByUser(new Map(sumPnlByUser(positionsRef.current)));
        }
      } catch {}
    };

    fetchMargin();
    const id = setInterval(fetchMargin, pollMs);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [fullBook, enabled, users, pollMs, refreshKey]);

  const livePnlByUser = sumPnlByUser(positions);

  if (!enabled || !users?.length) return users || [];

  if (fullBook && snapshotPnlByUser) {
    return applyLiveUserMargins(users, livePnlByUser, snapshotPnlByUser);
  }

  if (!fullBook && polledUsers?.length) {
    const byId = new Map(polledUsers.map((u) => [Number(u.userId), u]));
    const merged = users.map((u) => {
      const polled = byId.get(Number(u.userId));
      if (!polled) return u;
      return {
        ...u,
        ...polled,
        mainWalletBalance: polled.mainWalletBalance ?? u.mainWalletBalance,
      };
    });
    if (snapshotPnlByUser) {
      return applyLiveUserMargins(merged, livePnlByUser, snapshotPnlByUser);
    }
    return merged;
  }

  return users;
}

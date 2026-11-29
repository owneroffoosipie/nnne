"use client";

import { useEffect } from "react";
import { getSocket } from "@/lib/socket";
import { getClientApiBase } from "@/lib/apiBase";
import { safeJson } from "@/lib/safeJson";
import {
  checkSessionRevokedResponse,
  handleSessionRevoked,
  handleAccountBlocked,
  isAccountBlockedPayload,
} from "@/lib/panelSession";
import { dispatchUserAccessRefresh, writeCachedUser } from "@/lib/userAccessRefresh";

const HEARTBEAT_MS = 40_000;

/**
 * Keeps the logged-in user marked online via socket + REST heartbeat.
 * Call from dashboard and admin layouts.
 */
export function usePresenceHeartbeat(enabled = true) {
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    const token = localStorage.getItem("token");
    if (!token) return;

    const api = getClientApiBase();
    let cancelled = false;

    const pingRest = async () => {
      try {
        const res = await fetch(`${api}/api/user/presence/heartbeat`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (await checkSessionRevokedResponse(res)) {
          if (res.status === 403) handleAccountBlocked("/login");
          else handleSessionRevoked("/login");
        }
      } catch {
        /* ignore */
      }
    };

    const refreshAccess = async (payload) => {
      try {
        const res = await fetch(`${api}/api/user/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await safeJson(res, {});
        if (!res.ok || !data.user) return;
        writeCachedUser(data.user);
        dispatchUserAccessRefresh({ ...(payload || {}), user: data.user });
      } catch {
        /* ignore */
      }
    };

    const socket = getSocket();
    const register = () => {
      if (!socket) return;
      socket.emit("presence_register", { token }, () => {});
    };

    const onForceLogout = (payload) => {
      if (isAccountBlockedPayload(payload) || payload?.code === "ACCOUNT_BLOCKED") {
        handleAccountBlocked("/login");
      } else {
        handleSessionRevoked("/login", payload?.message);
      }
    };

    const onAccessUpdated = (payload) => {
      refreshAccess(payload);
    };

    if (socket) {
      if (socket.connected) register();
      socket.on("connect", register);
      socket.on("force_logout", onForceLogout);
      socket.on("user_access_updated", onAccessUpdated);
    }

    pingRest();
    const interval = setInterval(() => {
      if (cancelled) return;
      pingRest();
      if (socket?.connected) socket.emit("presence_heartbeat", {}, () => {});
    }, HEARTBEAT_MS);

    const onVisible = () => {
      if (document.visibilityState === "visible") pingRest();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      if (socket) {
        socket.off("connect", register);
        socket.off("force_logout", onForceLogout);
        socket.off("user_access_updated", onAccessUpdated);
      }
    };
  }, [enabled]);
}

/**
 * Shared session helpers so distributor/admin/sales/rm can use one login
 * and switch between /dashboard and their panel (same pattern as admin).
 */

import { getClientApiBase } from "./apiBase.js";
import { clearMpinUnlock } from "./mpinSession.js";

export function getSessionUser() {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem("user") || localStorage.getItem("distributor_user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Prefer unified app token; fall back to legacy distributor_token. */
export function getDistributorToken() {
  if (typeof window === "undefined") return "";
  const user = getSessionUser();
  const unified = localStorage.getItem("token");
  if (unified && user?.role === "distributor") return unified;
  return localStorage.getItem("distributor_token") || unified || "";
}

export function syncDistributorSession({ token, user, distributor }) {
  if (typeof window === "undefined" || !token) return;
  const dist = distributor || user;
  if (!dist) return;

  const sessionUser = {
    id: dist.id,
    name: dist.name,
    email: dist.email,
    phone: dist.phone || null,
    role: "distributor",
    status: dist.status || "approved",
    code: dist.code || dist.ownReferCode || null,
  };

  localStorage.setItem("token", token);
  localStorage.setItem("user", JSON.stringify(sessionUser));
  // Keep legacy keys in sync for older pages / chat until fully migrated
  localStorage.setItem("distributor_token", token);
  localStorage.setItem("distributor_user", JSON.stringify(sessionUser));
}

const SESSION_REVOKED_MSG =
  "You were logged out because this account reached its device limit and signed in elsewhere.";

const ACCOUNT_BLOCKED_MSG =
  "Your account has been blocked. Please contact support.";

let sessionRevokeHandled = false;

export function isSessionRevokedPayload(data) {
  return data?.code === "SESSION_REVOKED";
}

export function isAccountBlockedPayload(data) {
  return data?.code === "ACCOUNT_BLOCKED";
}

/** True when a 401/403 response means the client must clear auth and leave. */
export async function checkSessionRevokedResponse(res) {
  if (!res || (res.status !== 401 && res.status !== 403)) return false;
  try {
    const data = await res.clone().json();
    return isSessionRevokedPayload(data) || isAccountBlockedPayload(data);
  } catch {
    return false;
  }
}

/** Clear local auth and redirect after server-side session eviction / account block. */
export function handleSessionRevoked(redirectTo = "/login", message = SESSION_REVOKED_MSG) {
  if (typeof window === "undefined" || sessionRevokeHandled) return;
  sessionRevokeHandled = true;
  clearAllSessions();
  if (message) {
    try {
      sessionStorage.setItem("logout_reason", message);
    } catch {
      /* ignore */
    }
  }
  window.location.replace(redirectTo);
}

export function handleAccountBlocked(redirectTo = "/login") {
  handleSessionRevoked(redirectTo, ACCOUNT_BLOCKED_MSG);
}

export function clearAllSessions() {
  if (typeof window === "undefined") return;
  localStorage.removeItem("token");
  localStorage.removeItem("user");
  localStorage.removeItem("distributor_token");
  localStorage.removeItem("distributor_user");
  localStorage.removeItem("has_mpin");
  clearMpinUnlock();
  try {
    sessionStorage.removeItem("impersonation_backup");
    sessionStorage.removeItem("impersonation_active");
  } catch {
    /* ignore */
  }
}

/** Revoke server session then clear local storage (best-effort). */
export async function logoutServerSession() {
  if (typeof window === "undefined") return;
  const token = localStorage.getItem("token") || localStorage.getItem("distributor_token");
  const api = getClientApiBase();
  if (token) {
    try {
      await fetch(`${api}/api/user/fcm-token`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      });
    } catch {
      /* ignore */
    }
    try {
      await fetch(`${api}/api/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      /* ignore */
    }
  }
  clearAllSessions();
}

import { getClientApiBase } from "@/lib/apiBase";
import { clearAllSessions } from "@/lib/panelSession";

/** Read persisted login from localStorage (survives PWA close/reopen). */
export function getStoredSession() {
  if (typeof window === "undefined") return null;
  const token = localStorage.getItem("token");
  const userStr = localStorage.getItem("user");
  if (!token || !userStr) return null;
  try {
    return { token, user: JSON.parse(userStr) };
  } catch {
    return null;
  }
}

export function getHomePathForRole(role) {
  if (role === "admin" || role === "super_admin") return "/admin";
  if (role === "sales") return "/sales-panel";
  if (role === "rm") return "/rm-panel";
  if (role === "distributor") return "/distributor";
  return "/dashboard";
}

/**
 * Verify stored token with the API before redirecting.
 * Clears stale localStorage when the token is rejected (avoids login ↔ panel loops).
 */
export async function validateStoredSession() {
  const session = getStoredSession();
  if (!session?.token || !session?.user?.role) return null;

  try {
    const res = await fetch(`${getClientApiBase()}/api/user/me`, {
      headers: { Authorization: `Bearer ${session.token}` },
      cache: "no-store",
    });
    if (!res.ok) {
      clearAllSessions();
      return null;
    }
    const data = await res.json().catch(() => ({}));
    const user = data?.user
      ? { ...session.user, ...data.user, role: data.user.role || session.user.role }
      : session.user;
    return { token: session.token, user };
  } catch {
    return null;
  }
}

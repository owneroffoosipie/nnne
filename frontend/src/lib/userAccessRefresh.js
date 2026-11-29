/** Notify dashboard listeners to reload /api/user/me after market-access changes. */
export function dispatchUserAccessRefresh(detail = {}) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("user:access-refresh", { detail }));
}

export function writeCachedUser(user) {
  if (typeof window === "undefined" || !user) return;
  try {
    localStorage.setItem("user", JSON.stringify(user));
  } catch {
    /* ignore quota */
  }
}

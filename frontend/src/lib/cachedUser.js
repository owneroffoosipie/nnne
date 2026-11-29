/** Read user JSON cached at login — avoids blank spinners while /api/user/me loads. */
export function readCachedUser() {
  if (typeof window === "undefined") return null;
  try {
    return JSON.parse(localStorage.getItem("user") || "null");
  } catch {
    return null;
  }
}

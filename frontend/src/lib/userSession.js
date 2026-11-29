export function patchStoredUser(patch) {
  try {
    const raw = localStorage.getItem("user");
    const prev = raw ? JSON.parse(raw) : {};
    const next = { ...prev, ...patch };
    localStorage.setItem("user", JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("user:updated", { detail: next }));
    return next;
  } catch {
    return null;
  }
}

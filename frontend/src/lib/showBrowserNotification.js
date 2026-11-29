"use client";

/** Show an OS-level notification bubble via the service worker (works in foreground + background). */
export async function showBrowserNotification(title, options = {}) {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission !== "granted") return false;

  const {
    body = "",
    icon = "/icon",
    image,
    tag,
    data = {},
    silent = false,
  } = options;

  const opts = {
    body,
    icon: icon || "/icon",
    badge: icon || "/icon",
    image: image || undefined,
    tag: tag || `tb-${Date.now()}`,
    data,
    silent,
    renotify: true,
    vibrate: [200, 100, 200],
  };

  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.ready;
      await registration.showNotification(title || "Notification", opts);
      return true;
    }
    new Notification(title || "Notification", opts);
    return true;
  } catch (err) {
    console.warn("[push] showNotification failed", err);
    return false;
  }
}

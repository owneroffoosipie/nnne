"use client";

import { useCallback, useEffect, useRef } from "react";
import { getClientApiBase } from "@/lib/apiBase";
import { useAppSettings } from "@/context/AppSettingsContext";
import { getAuthToken } from "@/lib/pushUserSession";
import { showBrowserNotification } from "@/lib/showBrowserNotification";
import {
  buildFirebaseConfig,
  listenForegroundMessages,
  registerFcmToken,
} from "@/lib/firebase";

const API_URL = getClientApiBase();

/** Register FCM token when already granted; show foreground push bubbles. */
export function usePushNotifications({ enabled = true } = {}) {
  const settings = useAppSettings();
  const registeredRef = useRef(false);

  const saveToken = useCallback(async (token) => {
    const authToken = getAuthToken();
    if (!authToken || !token) return;
    await fetch(`${API_URL}/api/user/fcm-token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ token, platform: "web" }),
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    if (settings.firebase_enabled !== "1" || !settings.firebase_vapid_key) return;
    if (!("serviceWorker" in navigator) || !("Notification" in window)) return;

    const config = buildFirebaseConfig(settings);
    if (!config) return;

    let unsubscribe = () => {};

    (async () => {
      try {
        if (Notification.permission !== "granted") return;

        await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
        const registration = await navigator.serviceWorker.ready;
        const token = await registerFcmToken({
          config,
          vapidKey: settings.firebase_vapid_key,
          serviceWorkerRegistration: registration,
        });

        if (token && !registeredRef.current) {
          registeredRef.current = true;
          await saveToken(token);
        }

        unsubscribe = listenForegroundMessages(config, (payload) => {
          const title = payload.notification?.title || payload.data?.title || "Notification";
          const body = payload.notification?.body || payload.data?.body || "";
          if (document.visibilityState === "visible") {
            showBrowserNotification(title, {
              body,
              image: payload.notification?.image || payload.data?.image,
              tag: payload.data?.notificationId ? `n-${payload.data.notificationId}` : undefined,
              data: payload.data || {},
            });
          }
        });
      } catch (err) {
        console.warn("[push] registration failed", err);
      }
    })();

    return () => unsubscribe();
  }, [enabled, settings, saveToken]);

  return null;
}

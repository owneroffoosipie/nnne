"use client";

import { useCallback, useEffect, useState } from "react";
import { getClientApiBase } from "@/lib/apiBase";
import { useAppSettings } from "@/context/AppSettingsContext";
import { getAuthToken, getAuthUserId } from "@/lib/pushUserSession";
import {
  buildFirebaseConfig,
  isPushSupported,
  registerFcmToken,
} from "@/lib/firebase";

const API_URL = getClientApiBase();

function readPermission() {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

async function fetchPushStatus(authToken) {
  if (!authToken) return null;
  try {
    const res = await fetch(`${API_URL}/api/user/push-status`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

/** Permission state + per-user device registration. */
export function useNotificationSettings() {
  const settings = useAppSettings();
  const [permission, setPermission] = useState("default");
  const [supported, setSupported] = useState(false);
  const [loading, setLoading] = useState(true);
  const [enabling, setEnabling] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [registeredDevices, setRegisteredDevices] = useState(0);
  const [pushStatus, setPushStatus] = useState(null);
  const [error, setError] = useState("");

  const fcmConfigured =
    settings.firebase_enabled === "1"
    && !!settings.firebase_api_key
    && !!settings.firebase_vapid_key;

  const saveToken = useCallback(async (token) => {
    const authToken = getAuthToken();
    if (!authToken || !token) return false;
    const res = await fetch(`${API_URL}/api/user/fcm-token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ token, platform: "web" }),
    });
    return res.ok;
  }, []);

  const applyStatus = useCallback((status) => {
    const perm = readPermission();
    const deviceCount = status?.registeredDevices ?? 0;
    setPermission(perm);
    setPushStatus(status);
    setRegisteredDevices(deviceCount);
    setEnabled(perm === "granted" && deviceCount > 0);
  }, []);

  const loadStatus = useCallback(async ({ silent = false } = {}) => {
    const authToken = getAuthToken();
    const currentUserId = getAuthUserId();

    if (!authToken || !currentUserId) {
      setPermission(readPermission());
      setPushStatus(null);
      setRegisteredDevices(0);
      setEnabled(false);
      if (!silent) setLoading(false);
      return;
    }

    const status = await fetchPushStatus(authToken);
    applyStatus(status);
    if (!silent) setLoading(false);
  }, [applyStatus]);

  const refresh = useCallback(() => loadStatus({ silent: true }), [loadStatus]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ok = await isPushSupported();
      if (cancelled) return;
      setSupported(ok);
      await loadStatus();
    })();
    return () => { cancelled = true; };
  }, [loadStatus]);

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === "token" || e.key === "user" || e.key === "distributor_user") {
        loadStatus({ silent: true });
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [loadStatus]);

  const registerPush = useCallback(async ({ force = false } = {}) => {
    setError("");
    if (!fcmConfigured) {
      setError("Push notifications are not configured on the server yet.");
      return false;
    }
    if (!supported) {
      setError("Your browser does not support push notifications.");
      return false;
    }

    setEnabling(true);
    try {
      if (!("serviceWorker" in navigator)) {
        setError("Service worker is not available in this browser.");
        return false;
      }

      await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
      const registration = await navigator.serviceWorker.ready;
      await registration.update().catch(() => {});

      let perm = Notification.permission;
      if (perm === "default") {
        perm = await Notification.requestPermission();
      }
      setPermission(perm);

      if (perm !== "granted") {
        setEnabled(false);
        setRegisteredDevices(0);
        setError(
          perm === "denied"
            ? "Notifications are blocked. Allow them in your browser site settings, then try again."
            : "Notification permission was not granted."
        );
        return false;
      }

      const config = buildFirebaseConfig(settings);
      const token = await registerFcmToken({
        config,
        vapidKey: settings.firebase_vapid_key,
        serviceWorkerRegistration: registration,
      });

      if (!token) {
        setError("Could not register for push. Please refresh and try again.");
        return false;
      }

      if (force) {
        await fetch(`${API_URL}/api/user/fcm-token`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${getAuthToken()}` },
        }).catch(() => {});
      }

      const saved = await saveToken(token);
      if (!saved) {
        setError("Could not save device registration. Please try again.");
        return false;
      }

      await loadStatus({ silent: true });
      return true;
    } catch (err) {
      setError(err?.message || "Failed to enable notifications.");
      return false;
    } finally {
      setEnabling(false);
    }
  }, [fcmConfigured, supported, settings, saveToken, loadStatus]);

  const enableNotifications = useCallback(() => registerPush({ force: false }), [registerPush]);
  const reenableNotifications = useCallback(() => registerPush({ force: true }), [registerPush]);

  return {
    permission,
    supported,
    fcmConfigured,
    loading,
    enabling,
    enabled,
    registeredDevices,
    pushStatus,
    error,
    enableNotifications,
    reenableNotifications,
    refresh,
  };
}

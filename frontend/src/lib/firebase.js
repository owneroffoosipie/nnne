"use client";

import { initializeApp, getApps } from "firebase/app";
import { getMessaging, getToken, isSupported, onMessage } from "firebase/messaging";

export function buildFirebaseConfig(settings) {
  if (!settings || settings.firebase_enabled !== "1") return null;
  if (!settings.firebase_api_key || !settings.firebase_project_id) return null;
  return {
    apiKey: settings.firebase_api_key,
    authDomain: settings.firebase_auth_domain || undefined,
    projectId: settings.firebase_project_id,
    messagingSenderId: settings.firebase_messaging_sender_id || undefined,
    appId: settings.firebase_app_id || undefined,
  };
}

export function getFirebaseApp(config) {
  if (!config?.apiKey) return null;
  if (getApps().length) return getApps()[0];
  return initializeApp(config);
}

export async function isPushSupported() {
  if (typeof window === "undefined") return false;
  try {
    return await isSupported();
  } catch {
    return false;
  }
}

export async function registerFcmToken({ config, vapidKey, serviceWorkerRegistration }) {
  const supported = await isPushSupported();
  if (!supported || !config?.apiKey || !vapidKey) return null;

  const app = getFirebaseApp(config);
  const messaging = getMessaging(app);

  const token = await getToken(messaging, {
    vapidKey,
    serviceWorkerRegistration,
  });

  return token || null;
}

export function listenForegroundMessages(config, onPayload) {
  const app = getFirebaseApp(config);
  if (!app) return () => {};
  const messaging = getMessaging(app);
  return onMessage(messaging, onPayload);
}

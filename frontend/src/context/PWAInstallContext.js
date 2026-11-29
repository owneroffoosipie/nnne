"use client";

import { createContext, useContext, useEffect, useState, useCallback } from "react";

const PWAInstallContext = createContext({
  canInstall: false,
  isInstalled: false,
  triggerInstall: async () => false,
});

function getStashedPrompt() {
  if (typeof window === "undefined") return null;
  return window.__deferredPWAInstall || null;
}

export function PWAInstallProvider({ children }) {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [canInstall, setCanInstall] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const stashPrompt = (e) => {
      e.preventDefault();
      window.__deferredPWAInstall = e;
      setDeferredPrompt(e);
      setCanInstall(true);
    };

    const handleAppInstalled = () => {
      window.__deferredPWAInstall = null;
      setDeferredPrompt(null);
      setCanInstall(false);
      setIsInstalled(true);
    };

    const checkStandalone = () => {
      const standalone = window.matchMedia("(display-mode: standalone)").matches
        || window.navigator.standalone
        || document.referrer.includes("android-app://");
      if (standalone) setIsInstalled(true);
    };

    const stashed = getStashedPrompt();
    if (stashed) {
      setDeferredPrompt(stashed);
      setCanInstall(true);
    }

    window.addEventListener("beforeinstallprompt", stashPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    checkStandalone();

    return () => {
      window.removeEventListener("beforeinstallprompt", stashPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js")
      .then(() => {})
      .catch(() => {});
  }, []);

  const triggerInstall = useCallback(async () => {
    const promptEvent = deferredPrompt || getStashedPrompt();
    if (!promptEvent?.prompt) return false;
    promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    window.__deferredPWAInstall = null;
    setDeferredPrompt(null);
    if (outcome === "accepted") {
      setCanInstall(false);
    }
    return true;
  }, [deferredPrompt]);

  return (
    <PWAInstallContext.Provider value={{ canInstall, isInstalled, triggerInstall }}>
      {children}
    </PWAInstallContext.Provider>
  );
}

export function usePWAInstall() {
  return useContext(PWAInstallContext);
}

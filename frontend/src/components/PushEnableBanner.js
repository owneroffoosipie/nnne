"use client";

import { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";
import { useAppSettings } from "@/context/AppSettingsContext";
import { useNotificationSettings } from "@/hooks/useNotificationSettings";

const DISMISS_KEY = "push_enable_banner_dismissed";

export default function PushEnableBanner() {
  const settings = useAppSettings();
  const { supported, fcmConfigured, enabled, enabling, enableNotifications, permission } =
    useNotificationSettings();
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setDismissed(localStorage.getItem(DISMISS_KEY) === "1");
  }, []);

  const fcmReady =
    settings.firebase_enabled === "1"
    && !!settings.firebase_api_key
    && !!settings.firebase_vapid_key;

  if (!fcmReady || !fcmConfigured || !supported || enabled || dismissed || permission === "denied") {
    return null;
  }

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, "1");
    setDismissed(true);
  };

  return (
    <div className="mx-4 mt-3 mb-1 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
      <div className="flex items-start gap-3 flex-1 min-w-0">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Bell className="size-4" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-zinc-900 dark:text-foreground">
            Enable push notifications
          </p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
            Get alert bubbles on your phone or desktop even when the app is closed or in the background.
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0 sm:ml-auto">
        <button
          type="button"
          onClick={async () => {
            const ok = await enableNotifications();
            if (ok) dismiss();
          }}
          disabled={enabling}
          className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
        >
          {enabling ? "Enabling…" : "Enable"}
        </button>
        <button
          type="button"
          onClick={dismiss}
          className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          aria-label="Dismiss"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}

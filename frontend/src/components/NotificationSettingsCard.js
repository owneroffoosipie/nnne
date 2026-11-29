"use client";

import { useState } from "react";
import { AlertTriangle, Bell, BellOff, CheckCircle2, Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import { useNotificationSettings } from "@/hooks/useNotificationSettings";

export default function NotificationSettingsCard({ compact = false, showDebug = false }) {
  const {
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
  } = useNotificationSettings();

  const [showReenable, setShowReenable] = useState(false);

  const isDenied = permission === "denied";
  const needsEnable = !enabled && !isDenied;
  const showAlert = !loading && fcmConfigured && supported && needsEnable;
  const showReenableAction = isDenied || error || showReenable;

  const onEnable = () => enableNotifications();
  const onReenable = async () => {
    const ok = await reenableNotifications();
    if (ok) setShowReenable(false);
  };

  if (!fcmConfigured) {
    if (compact) return null;
    return (
      <div className="rounded-lg border border-zinc-200 bg-white p-4 text-sm text-zinc-500 dark:border-border dark:bg-card">
        Push notifications are not available yet.
      </div>
    );
  }

  if (!supported) {
    if (compact) return null;
    return (
      <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-500 dark:border-border dark:bg-zinc-900/40">
        Your browser does not support push notifications.
      </div>
    );
  }

  if (loading) {
    if (compact) return <div className="min-h-[52px]" aria-hidden />;
    return (
      <div className="rounded-lg border border-zinc-200 bg-white p-6 dark:border-border dark:bg-card">
        <div className="flex items-center gap-2 text-sm text-zinc-500">
          <Loader2 className="size-4 animate-spin" />
          Loading notification settings…
        </div>
      </div>
    );
  }

  if (compact) {
    if (showAlert) {
      return (
        <div
          className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/50 dark:bg-amber-950/30"
          role="alert"
        >
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <AlertTriangle className="size-5 shrink-0 text-amber-700 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                {permission === "granted" ? "Register push for this account" : "Enable push notifications"}
              </p>
              <p className="text-xs text-amber-900/80 dark:text-amber-200/80 mt-0.5">
                Get alerts even when the app is closed.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onEnable}
            disabled={enabling}
            className="shrink-0 inline-flex items-center justify-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60"
          >
            {enabling ? <Loader2 className="size-3.5 animate-spin" /> : <Bell className="size-3.5" />}
            {enabling ? "Enabling…" : "Enable"}
          </button>
        </div>
      );
    }

    if (isDenied) {
      return (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900/50 dark:bg-red-950/30">
          <p className="text-sm font-semibold text-red-900 dark:text-red-100">Notifications blocked in browser</p>
          <button
            type="button"
            onClick={onReenable}
            disabled={enabling}
            className="mt-3 inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
          >
            {enabling ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Re-enable
          </button>
        </div>
      );
    }

    if (enabled && showReenable) {
      return (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-border dark:bg-zinc-900/40">
          <p className="text-sm text-zinc-700 dark:text-zinc-300">Not receiving push when app is closed? Re-register this device.</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={onReenable}
              disabled={enabling}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
            >
              {enabling ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
              Re-enable
            </button>
            <button type="button" onClick={() => setShowReenable(false)} className="text-xs text-zinc-500 px-2">Cancel</button>
          </div>
        </div>
      );
    }

    if (enabled && !showReenable) {
      return (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/30">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <CheckCircle2 className="size-5 shrink-0 text-emerald-600 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-100">Push notifications enabled</p>
              <p className="text-xs text-emerald-900/80 dark:text-emerald-200/80 mt-0.5">
                This account is registered on this device.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onReenable}
            disabled={enabling}
            className="shrink-0 inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-300 bg-white px-4 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            {enabling ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Re-enable
          </button>
        </div>
      );
    }

    return null;
  }

  return (
    <div className="space-y-3">
      {showAlert && (
        <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
          <AlertTriangle className="size-5 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">
              {permission === "granted" ? "Register push for this account" : "Enable push notifications"}
            </p>
            <p className="mt-1 text-xs leading-relaxed opacity-90">
              {permission === "granted"
                ? "Browser allows notifications but this account is not registered on this device yet."
                : "Turn on notifications for deposits, withdrawals, market updates, and admin messages."}
            </p>
            <button
              type="button"
              onClick={onEnable}
              disabled={enabling}
              className="mt-3 inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {enabling ? <Loader2 className="size-3.5 animate-spin" /> : <Bell className="size-3.5" />}
              {enabling ? "Enabling…" : "Enable notifications"}
            </button>
          </div>
        </div>
      )}

      <div className="rounded-lg bg-white shadow-sm border border-zinc-200 p-6 dark:border-border dark:bg-card">
        <div className="flex items-center gap-3 mb-4">
          <div
            className={`flex size-10 items-center justify-center rounded-xl ${
              enabled ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : "bg-primary/10 text-primary"
            }`}
          >
            {enabled ? <Bell className="size-5" /> : <BellOff className="size-5" />}
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-foreground">Notification settings</h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              {enabled
                ? "Push is active for this account on this device."
                : permission === "granted" && registeredDevices === 0
                  ? "Tap Enable to register this account on this device."
                  : "Enable push to receive alerts on this device."}
            </p>
          </div>
          {enabled && <CheckCircle2 className="size-5 shrink-0 text-emerald-600" />}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-100 bg-zinc-50 px-4 py-3 dark:border-border dark:bg-zinc-900/40">
          <div>
            <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">Push notifications</p>
            <p className="text-xs text-zinc-500 mt-0.5">
              Status:{" "}
              <span className="font-semibold">
                {enabled
                  ? "Enabled"
                  : permission === "granted" && registeredDevices === 0
                    ? "Not registered for this account"
                    : isDenied
                      ? "Blocked"
                      : permission === "default"
                        ? "Not allowed"
                        : "Off"}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            {needsEnable && (
              <button
                type="button"
                onClick={onEnable}
                disabled={enabling}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-60"
              >
                {enabling ? <Loader2 className="size-3.5 animate-spin" /> : <Bell className="size-3.5" />}
                Enable
              </button>
            )}
            {showReenableAction && !needsEnable && (
              <button
                type="button"
                onClick={onReenable}
                disabled={enabling}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-bold text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 dark:border-border dark:bg-card dark:text-zinc-200"
              >
                {enabling ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                Re-enable
              </button>
            )}
          </div>
        </div>

        {enabled && !showReenableAction && (
          <button
            type="button"
            onClick={() => setShowReenable(true)}
            className="mt-2 text-xs text-zinc-500 hover:text-primary underline-offset-2 hover:underline"
          >
            Not receiving notifications when app is closed? Re-enable device
          </button>
        )}

        {error ? <p className="mt-3 text-xs text-red-600 dark:text-red-400">{error}</p> : null}

        {showDebug && (
          <div className="mt-3 rounded-lg border border-dashed border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-600 dark:border-border dark:bg-zinc-900/40 dark:text-zinc-400">
            <p className="font-semibold text-zinc-700 dark:text-zinc-300">Device info</p>
            <p className="mt-1">Browser permission: <strong>{permission}</strong></p>
            <p>Registered devices: <strong>{pushStatus?.registeredDevices ?? registeredDevices}</strong></p>
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { Bell, X, Volume2 } from "lucide-react";
import { HEADER_OVERLAY_CLASS } from "@/lib/mobileLayout";
import { getClientApiBase } from "@/lib/apiBase";
import { getImageUrl } from "@/lib/imageUrl";

const API_URL = getClientApiBase();

export default function NotificationPopupModal() {
  const [popupAlerts, setPopupAlerts] = useState([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && localStorage.getItem("popup_notifications_disabled") === "true") {
      return;
    }
    const token = localStorage.getItem("token");
    if (!token) return;

    let cancelled = false;

    // Fetch user notifications and extract popups that haven't been shown
    fetch(`${API_URL}/api/user/notifications`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (cancelled) return;
        const alerts = data.filter((n) => n.enable_popup === 1 && n.popup_shown === 0);
        if (alerts.length > 0) {
          setPopupAlerts(alerts);
          setOpen(true);
        }
      })
      .catch((err) => console.error("Failed to fetch notification alerts", err));

    return () => {
      cancelled = true;
    };
  }, []);

  if (!open || popupAlerts.length === 0) return null;

  const handleClose = async () => {
    const token = localStorage.getItem("token");
    if (!token) {
      setOpen(false);
      return;
    }

    const ids = popupAlerts.map((a) => a.id);
    
    // Optimistic close
    setOpen(false);

    try {
      await fetch(`${API_URL}/api/user/notifications/popup-shown`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ notificationIds: ids })
      });
    } catch (err) {
      console.error("Failed to dismiss notifications", err);
    }
  };

  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center p-4 pointer-events-none lg:pointer-events-auto">
      <button
        type="button"
        className="fixed inset-0 z-[200] bg-transparent pointer-events-auto cursor-default"
        aria-label="Close alerts overlay"
        onClick={handleClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="notification-popup-title"
        className="relative pointer-events-auto w-full max-w-lg rounded-2xl border border-indigo-200 dark:border-indigo-950 bg-white dark:bg-card p-6 shadow-2xl dark:shadow-indigo-950/20 max-h-[85vh] flex flex-col"
      >
        <button
          type="button"
          onClick={handleClose}
          className="absolute right-4 top-4 flex size-8 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 transition-colors"
          aria-label="Close"
        >
          <X className="size-4" />
        </button>

        <div className="flex items-center gap-3">
          <div className="flex size-12 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
            <Volume2 className="size-6" />
          </div>
          <div>
            <h2 id="notification-popup-title" className="text-lg font-bold text-zinc-900 dark:text-foreground">
              New Alerts ({popupAlerts.length})
            </h2>
            <p className="text-xs text-zinc-400 dark:text-zinc-500">Important messages from administration</p>
          </div>
        </div>

        {/* Scrollable alerts container */}
        <div className="mt-5 space-y-4 overflow-y-auto flex-1 pr-1 border-t border-b border-zinc-100 dark:border-border py-4">
          {popupAlerts.map((alert) => (
            <div
              key={alert.id}
              className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-100 dark:border-border/50 space-y-1.5"
            >
              <h3 className="text-sm font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                <Bell className="size-3.5 text-amber-500 shrink-0" />
                {alert.title}
              </h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap leading-relaxed">
                {alert.message}
              </p>

              {/* Render optional image */}
              {alert.image_url && (
                <div className="mt-2.5 rounded-lg overflow-hidden border dark:border-border flex justify-center bg-zinc-100 dark:bg-zinc-950 max-h-48">
                  <img
                    src={getImageUrl(alert.image_url)}
                    alt="Alert attachment"
                    className="max-h-48 object-contain"
                  />
                </div>
              )}

              <span className="text-[9px] text-zinc-400 dark:text-zinc-500 block pt-1">
                {new Date(alert.created_at).toLocaleString()}
              </span>
            </div>
          ))}
        </div>

        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex w-full items-center justify-center rounded-xl bg-primary px-4 py-3 text-sm font-bold text-white hover:opacity-90 shadow-lg shadow-primary/20 transition-all cursor-pointer"
          >
            Acknowledge & Close
          </button>
        </div>
      </div>
    </div>
  );
}

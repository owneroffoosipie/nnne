"use client";

import { useEffect, useState, useCallback } from "react";
import { Check, CheckCheck, Inbox, Loader2 } from "lucide-react";
import { getClientApiBase } from "@/lib/apiBase";
import { getImageUrl } from "@/lib/imageUrl";
import {
  FeatureCard,
  FeatureEmptyState,
  FeatureLoader,
  FeaturePageBody,
  FeaturePageShell,
  TradePageHeader,
} from "@/components/FeaturePageUi";

const API_URL = getClientApiBase();

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);

  const fetchNotifications = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/user/notifications`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setNotifications(data);
      }
    } catch (err) {
      console.error("Failed to load notifications", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  const markAsRead = async (id) => {
    const token = localStorage.getItem("token");
    if (!token) return;

    // Optimistic update
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n))
    );

    try {
      await fetch(`${API_URL}/api/user/notifications/${id}/read`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` }
      });
    } catch (err) {
      console.error("Failed to mark notification as read", err);
      // Revert if error
      fetchNotifications();
    }
  };

  const markAllAsRead = async () => {
    if (notifications.every((n) => n.is_read === 1)) return;
    const token = localStorage.getItem("token");
    if (!token) return;

    setMarkingAll(true);
    // Optimistic update
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));

    try {
      const res = await fetch(`${API_URL}/api/user/notifications/read-all`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        fetchNotifications();
      }
    } catch (err) {
      console.error("Failed to mark all as read", err);
      fetchNotifications();
    } finally {
      setMarkingAll(false);
    }
  };

  const unreadCount = notifications.filter((n) => n.is_read === 0).length;

  return (
    <FeaturePageShell wide>
      <div className="flex items-center justify-between gap-3 bg-white/95 px-4 py-3 backdrop-blur-md dark:bg-card/95 lg:px-8">
        <TradePageHeader title="Notifications" subtitle="Messages and alerts" backHref="/dashboard" />
        {notifications.length > 0 ? (
          <button
            onClick={markAllAsRead}
            disabled={markingAll || unreadCount === 0}
            className="shrink-0 flex items-center gap-1.5 rounded-xl border border-primary/20 bg-primary/10 px-3 py-2 text-xs font-semibold text-primary transition-all hover:bg-primary/15 disabled:opacity-40"
          >
            {markingAll ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCheck className="size-3.5" />}
            Mark all read
          </button>
        ) : null}
      </div>
      <FeaturePageBody>
        {loading ? (
          <FeatureLoader label="Loading notifications…" />
        ) : notifications.length === 0 ? (
          <FeatureEmptyState
            icon={Inbox}
            title="All caught up"
            subtitle="When admin sends announcements, they will appear here."
          />
        ) : (
          <div className="space-y-3">
            {notifications.map((n) => (
              <FeatureCard
                key={n.id}
                onClick={() => n.is_read === 0 && markAsRead(n.id)}
                className={`group relative flex cursor-pointer items-start gap-3.5 p-4 transition-all ${
                  n.is_read === 0
                    ? "border-primary/15 bg-white shadow-sm ring-1 ring-primary/10"
                    : "bg-white/60 hover:bg-white"
                }`}
              >
                <div className="relative mt-1 flex shrink-0 items-center justify-center">
                  {n.is_read === 0 ? (
                    <span className="flex size-3.5 items-center justify-center">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/40 opacity-75" />
                      <span className="relative inline-flex size-2 rounded-full bg-primary" />
                    </span>
                  ) : (
                    <span className="flex size-3.5 items-center justify-center rounded-full border border-zinc-200 bg-zinc-100 dark:border-border dark:bg-zinc-900">
                      <Check className="size-2 text-zinc-400" />
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      className={`truncate text-sm leading-snug ${
                        n.is_read === 0 ? "font-bold text-zinc-800 dark:text-zinc-100" : "font-medium text-zinc-500 dark:text-zinc-400"
                      }`}
                    >
                      {n.title}
                    </h3>
                    <span className="shrink-0 text-[10px] font-medium text-zinc-400 dark:text-zinc-500">
                      {new Date(n.created_at).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <p
                    className={`whitespace-pre-wrap text-xs leading-relaxed ${
                      n.is_read === 0 ? "text-zinc-600 dark:text-zinc-300" : "text-zinc-400 dark:text-zinc-500"
                    }`}
                  >
                    {n.message}
                  </p>

                  {n.image_url ? (
                    <div className="pointer-events-none select-none pt-1">
                      <img
                        src={getImageUrl(n.image_url)}
                        alt="Notification attachment"
                        className="max-h-48 rounded-lg border object-contain dark:border-border"
                      />
                    </div>
                  ) : null}
                </div>

                {n.is_read === 0 ? (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      markAsRead(n.id);
                    }}
                    className="rounded-lg p-1.5 text-zinc-400 transition-all hover:bg-zinc-100 hover:text-zinc-600 sm:opacity-0 group-hover:opacity-100 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                    title="Mark as read"
                  >
                    <Check className="size-3.5" />
                  </button>
                ) : null}
              </FeatureCard>
            ))}
          </div>
        )}
      </FeaturePageBody>
    </FeaturePageShell>
  );
}

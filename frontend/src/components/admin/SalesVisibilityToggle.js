"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

/**
 * Compact S toggle — show/hide client from all Sales staff panels.
 */
export default function SalesVisibilityToggle({
  user,
  token,
  apiBase = "",
  onUpdated,
  disabled = false,
  compact = true,
  className = "",
}) {
  const [busy, setBusy] = useState(false);
  const visible = user?.visibleToSales !== false && user?.visibleToSales !== 0 && user?.visibleToSales !== "0";

  if (user?.role && user.role !== "user") return null;

  const toggle = async () => {
    if (!user?.id || !token || busy) return;
    const next = !visible;
    const msg = next
      ? `Show ${user.name || "this user"} to all Sales staff?`
      : `Hide ${user.name || "this user"} from all Sales staff?`;
    if (!window.confirm(msg)) return;

    setBusy(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/users/${user.id}/profile`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ visible_to_sales: next ? 1 : 0 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Update failed");
      onUpdated?.(data.user);
    } catch (e) {
      window.alert(e.message || "Could not update sales visibility");
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      disabled={disabled || busy}
      onClick={toggle}
      title={
        visible
          ? "Visible to Sales — click to hide from all sales staff"
          : "Hidden from Sales — click to show to all sales staff"
      }
      className={
        compact
          ? `inline-flex items-center gap-0.5 rounded px-1 py-px text-[9px] font-bold uppercase transition-colors ${
              visible
                ? "bg-teal-100 text-teal-700 dark:bg-teal-950/40 dark:text-teal-300"
                : "bg-zinc-100 text-zinc-400 line-through dark:bg-zinc-800"
            } ${className}`
          : `inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
              visible
                ? "border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200"
                : "border-zinc-200 bg-zinc-100 text-zinc-500 dark:border-border dark:bg-zinc-800"
            } ${className}`
      }
    >
      {busy ? <Loader2 className="size-3 animate-spin" /> : null}
      S
    </button>
  );
}

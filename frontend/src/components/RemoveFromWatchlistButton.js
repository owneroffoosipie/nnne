"use client";

import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { safeJson } from "@/lib/safeJson";

const API_BASE = "";

/** Delete a row from user_watchlist by its primary key (not instrument id). */
export async function deleteWatchlistRow(watchlistId, token) {
  const id = Number(watchlistId);
  if (!token || !Number.isFinite(id) || id <= 0) {
    return { ok: false, error: "Invalid watchlist item" };
  }
  const res = await fetch(`${API_BASE}/api/user/watchlist/${id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await safeJson(res, {});
  if (!res.ok) {
    return { ok: false, error: data.error || "Failed to remove from watchlist" };
  }
  return { ok: true };
}

/** Matches Chart / AddToWatchlist row buttons — same flex, padding, radius. */
const SHEET_BTN =
  "flex w-full min-h-[48px] flex-1 items-center justify-center rounded-xl border border-red-500 bg-white py-3 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50 dark:border-red-500 dark:bg-transparent dark:text-red-500 dark:hover:bg-red-950/40";

const TOOLBAR_BTN =
  "flex items-center justify-center rounded-md border border-red-500 bg-white px-3 py-1 text-[11px] font-bold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50 dark:border-red-500 dark:bg-transparent dark:text-red-500 dark:hover:bg-red-950/40";

const EDIT_BTN =
  "flex size-8 shrink-0 items-center justify-center rounded-lg text-red-600 transition-colors hover:bg-red-50 dark:text-red-500 dark:hover:bg-red-950/40 disabled:opacity-50";

const QUICK_BTN =
  "flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-rose-50 px-2 py-2.5 text-[13px] font-semibold text-rose-600 ring-1 ring-rose-100/80 transition-all active:scale-[0.98] disabled:opacity-40 dark:bg-rose-950/35 dark:text-rose-400 dark:ring-rose-900/40";

export default function RemoveFromWatchlistButton({
  watchlistId,
  onRemoved,
  onClose,
  variant = "quick",
  className,
  wrapClassName,
}) {
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";
  const isEditIcon = variant === "edit";
  const isQuick = variant === "quick";

  const handleRemove = async (e) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    setRemoving(true);
    setError("");
    const result = await deleteWatchlistRow(watchlistId, token);
    setRemoving(false);
    if (result.ok) {
      onRemoved?.(Number(watchlistId));
      onClose?.();
    } else {
      setError(result.error || "Failed to remove");
    }
  };

  const btnClass =
    className ??
    (variant === "toolbar"
      ? TOOLBAR_BTN
      : variant === "edit"
        ? EDIT_BTN
        : variant === "quick"
          ? QUICK_BTN
          : SHEET_BTN);

  const wrapClass =
    wrapClassName ??
    (variant === "sheet" ? "flex min-w-0 flex-1 flex-col" : "w-full min-w-0");

  return (
    <div className={wrapClass}>
      <button
        type="button"
        onClick={handleRemove}
        disabled={removing || !watchlistId}
        title="Remove from watchlist"
        aria-label="Remove from watchlist"
        className={btnClass}
      >
        {removing ? (
          <Loader2 className="size-4 animate-spin text-red-600 dark:text-red-500" />
        ) : isEditIcon ? (
          <Trash2 className="size-4" />
        ) : isQuick ? (
          <>
            <Trash2 className="size-4 shrink-0" strokeWidth={2.1} />
            <span className="leading-none">Remove</span>
          </>
        ) : (
          "Remove"
        )}
      </button>
      {error && !isEditIcon ? (
        <p className="mt-1.5 text-center text-xs font-medium text-red-600 dark:text-red-500">{error}</p>
      ) : null}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { BookmarkPlus, Check, Star } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { SHEET_NESTED_OVERLAY_CLASS } from "@/lib/mobileLayout";

const API_BASE = "";
const WATCHLIST_SLOTS = ["Watchlist 1", "Watchlist 2", "Watchlist 3"];

export default function AddToWatchlistButton({
  payload,
  compact = false,
  /** Circular star control for sheet headers */
  star = false,
  className = "",
}) {
  const [mounted, setMounted] = useState(false);
  const [showPick, setShowPick] = useState(false);
  const [addingSlot, setAddingSlot] = useState(null);
  const [addedSlot, setAddedSlot] = useState(null);
  const [error, setError] = useState("");

  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";

  useEffect(() => setMounted(true), []);

  const handleAdd = async (slotIndex) => {
    if (!token || !payload?.instrumentToken || !payload?.displayName) return;
    setAddingSlot(slotIndex);
    try {
      const res = await fetch(`${API_BASE}/api/user/watchlist`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          slot: slotIndex + 1,
          instrumentToken: payload.instrumentToken,
          displayName: payload.displayName,
          instrumentType: payload.instrumentType || "option",
          optionInstrumentId: payload.optionInstrumentId ?? null,
          cryptoInstrumentId: payload.cryptoInstrumentId ?? null,
          strikeId: payload.strikeId ?? null,
          strikePrice: payload.strikePrice ?? null,
          optionType: payload.optionType ?? null,
        }),
      });
      const data = await safeJson(res, {});
      if (res.ok) {
        setError("");
        setAddedSlot(slotIndex);
        setTimeout(() => {
          setShowPick(false);
          setAddedSlot(null);
        }, 700);
      } else {
        setError(data.error || "Failed to add to watchlist");
      }
    } finally {
      setAddingSlot(null);
    }
  };

  const openPicker = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!token) {
      setError("Please log in to add to watchlist");
      setShowPick(true);
      return;
    }
    if (!payload?.instrumentToken || !payload?.displayName) {
      setError("This instrument cannot be added to watchlist");
      setShowPick(true);
      return;
    }
    setError("");
    setShowPick(true);
  };

  const isWide = /\bflex-1\b/.test(className);

  const baseClass = isWide
    ? "flex items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-card px-3 py-3 text-sm font-semibold text-zinc-700 transition-colors hover:border-primary/30 hover:bg-primary/5 hover:text-primary dark:border-border dark:text-foreground dark:hover:bg-zinc-800"
    : star
      ? "flex size-9 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-600 transition-transform active:scale-95 dark:bg-zinc-800 dark:text-zinc-300"
      : compact
        ? "flex size-8 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-card text-zinc-600 transition-colors hover:border-primary/30 hover:bg-primary/5 hover:text-primary dark:border-border dark:text-foreground sm:size-9"
        : "flex shrink-0 items-center gap-1.5 rounded-full border border-zinc-200 bg-card px-3 py-2 text-xs text-zinc-600 transition-colors hover:border-primary/30 hover:bg-primary/5 hover:text-primary dark:border-border dark:text-foreground sm:text-sm";

  return (
    <>
      <button
        type="button"
        onClick={openPicker}
        className={className ? `${baseClass} ${className}` : baseClass}
        title="Add to watchlist"
        aria-label="Add to watchlist"
      >
        {star ? (
          <Star className="size-4" strokeWidth={2.1} />
        ) : (
          <BookmarkPlus className={isWide ? "size-4 shrink-0" : compact ? "size-3.5 sm:size-4" : "size-3.5 sm:size-4"} />
        )}
        {isWide ? <span className="font-semibold">Watchlist</span> : !compact && !star ? <span className="font-semibold">Add to watchlist</span> : null}
      </button>

      {mounted && showPick && createPortal(
        <div
          className={SHEET_NESTED_OVERLAY_CLASS}
          onClick={() => {
            setShowPick(false);
            setError("");
          }}
        >
          <div
            className="w-full max-w-md rounded-t-2xl bg-card p-4 pb-8 shadow-2xl dark:border dark:border-border sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="mb-1 text-sm font-semibold text-zinc-900 dark:text-foreground">Add to watchlist</p>
            <p className="mb-3 truncate text-xs text-zinc-500 dark:text-muted-foreground">{payload?.displayName}</p>
            {error ? (
              <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400">{error}</p>
            ) : (
              <p className="mb-3 text-sm font-medium text-zinc-600 dark:text-zinc-300">Add to which watchlist?</p>
            )}
            {token && payload?.instrumentToken && payload?.displayName && (
              <div className="space-y-2">
                {WATCHLIST_SLOTS.map((name, i) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => handleAdd(i)}
                    disabled={addingSlot === i}
                    className={`flex w-full items-center justify-between rounded-lg border px-4 py-3 text-left text-sm font-medium transition-all ${
                      addedSlot === i
                        ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400"
                        : "border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-border dark:text-foreground dark:hover:bg-zinc-800"
                    }`}
                  >
                    {name}
                    {addingSlot === i ? (
                      <span className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                    ) : addedSlot === i ? (
                      <motion.span initial={{ scale: 0.8 }} animate={{ scale: 1 }} className="flex items-center gap-1 text-emerald-600">
                        <Check className="size-4" />
                        Added
                      </motion.span>
                    ) : null}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

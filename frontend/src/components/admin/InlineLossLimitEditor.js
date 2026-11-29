"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { safeJson } from "@/lib/safeJson";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

/**
 * Compact inline editor for a user's current loss / liquidation limit (%).
 * Saves via PATCH /api/admin/users/:id/wallet.
 */
export default function InlineLossLimitEditor({
  user,
  onSaved,
  compact = false,
  /** When true, styles for use inside an active (primary) user pill */
  onActivePill = false,
  className = "",
}) {
  const userId = Number(user?.userId);
  const current =
    user?.lossLimitPercent != null && Number(user.lossLimitPercent) > 0
      ? String(Number(user.lossLimitPercent))
      : "";

  const [value, setValue] = useState(current);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setValue(current);
    setError("");
  }, [current, userId]);

  if (!Number.isFinite(userId) || userId <= 0) return null;

  const commit = async () => {
    const raw = String(value).trim();
    let loss_limit_percent = null;
    if (raw !== "") {
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0 || n > 1000) {
        setError("0–1000");
        setValue(current);
        return;
      }
      loss_limit_percent = n;
    }

    const prevNum = current === "" ? null : Number(current);
    const nextNum = loss_limit_percent;
    if (prevNum === nextNum || (prevNum == null && nextNum == null)) {
      setError("");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/admin/users/${userId}/wallet`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token()}`,
        },
        body: JSON.stringify({ loss_limit_percent }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Save failed");

      const effective = Number(data?.user?.effectiveLossLimitPercent);
      const displayPct =
        Number.isFinite(effective) && effective > 0
          ? effective
          : loss_limit_percent != null && loss_limit_percent > 0
            ? loss_limit_percent
            : null;

      onSaved?.(userId, displayPct, {
        loss_limit_percent: loss_limit_percent,
        effectiveLossLimitPercent: displayPct,
      });
      setValue(displayPct != null ? String(displayPct) : "");
    } catch (err) {
      setError(err.message || "Failed");
      setValue(current);
    } finally {
      setSaving(false);
    }
  };

  const inputClass = onActivePill
    ? "w-12 rounded border border-white/40 bg-white/15 px-1 py-0.5 text-[10px] font-semibold tabular-nums text-white outline-none placeholder:text-white/60 focus:border-white"
    : compact
      ? "w-14 rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-zinc-800 outline-none focus:border-primary dark:border-border dark:bg-zinc-900 dark:text-foreground"
      : "w-16 rounded border border-zinc-200 bg-white px-2 py-1 text-xs font-semibold tabular-nums text-zinc-800 outline-none focus:border-primary dark:border-border dark:bg-zinc-900 dark:text-foreground";

  return (
    <span
      className={`inline-flex items-center gap-1 ${className}`}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      title="Loss / liquidation limit % — edit and press Enter or blur to save"
    >
      <span
        className={`text-[9px] font-bold uppercase tracking-wide ${
          onActivePill ? "text-white/75" : "text-zinc-400"
        }`}
      >
        LL
      </span>
      <input
        type="number"
        min="0"
        max="1000"
        step="0.1"
        value={value}
        disabled={saving}
        placeholder="def"
        aria-label="Loss limit percent"
        className={inputClass}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
          if (e.key === "Escape") {
            setValue(current);
            setError("");
            e.currentTarget.blur();
          }
        }}
        onBlur={commit}
      />
      <span
        className={`text-[10px] font-semibold ${
          onActivePill ? "text-white/80" : "text-zinc-500"
        }`}
      >
        %
      </span>
      {saving ? (
        <Loader2
          className={`size-3 animate-spin ${onActivePill ? "text-white/80" : "text-zinc-400"}`}
        />
      ) : null}
      {error ? (
        <span className={`text-[9px] font-medium ${onActivePill ? "text-red-100" : "text-red-600"}`}>
          {error}
        </span>
      ) : null}
    </span>
  );
}

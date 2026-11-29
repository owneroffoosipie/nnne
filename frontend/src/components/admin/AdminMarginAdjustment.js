"use client";

import { useState } from "react";
import { Lock, Unlock, Loader2 } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

function money(value) {
  return Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function AdminMarginAdjustment({ user, token, onSaved, compact = false }) {
  const [action, setAction] = useState("block");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const currentHold = Number(user.adminMarginHold ?? user.admin_margin_hold) || 0;

  const submit = async () => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0 || !note.trim() || saving) return;
    if (
      action === "release" &&
      !window.confirm(`Release ₹${money(value)} margin hold for ${user.name}?`)
    ) {
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${user.id}/margin-adjustments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action, amount: value, note: note.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Margin adjustment failed");
      setAmount("");
      setNote("");
      setSuccess(
        `${action === "block" ? "Blocked" : "Released"} ₹${money(value)} · Hold ₹${money(
          data.adjustment?.holdAfter
        )}`
      );
      onSaved?.(data.user, data.adjustment);
    } catch (err) {
      setError(err.message || "Margin adjustment failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`rounded-xl border border-zinc-200 bg-zinc-50/70 dark:border-border dark:bg-zinc-900/40 ${compact ? "p-3" : "p-4"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-zinc-500">Admin margin hold</p>
          <p className="mt-0.5 text-xl font-bold tabular-nums text-zinc-900 dark:text-foreground">
            ₹{money(currentHold)}
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-1 dark:border-border dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => setAction("block")}
            className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold ${
              action === "block" ? "bg-amber-600 text-white" : "text-zinc-500"
            }`}
          >
            <Lock className="size-3.5" /> Block
          </button>
          <button
            type="button"
            onClick={() => setAction("release")}
            className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold ${
              action === "release" ? "bg-emerald-600 text-white" : "text-zinc-500"
            }`}
          >
            <Unlock className="size-3.5" /> Release
          </button>
        </div>
      </div>

      <div className={`mt-3 grid gap-3 ${compact ? "" : "sm:grid-cols-[minmax(120px,0.35fr)_1fr_auto] sm:items-end"}`}>
        <label className="text-xs font-medium text-zinc-500">
          Amount
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-900"
          />
        </label>
        <label className="text-xs font-medium text-zinc-500">
          Required audit note
          <input
            value={note}
            maxLength={255}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Why is margin being blocked or released?"
            className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-900"
          />
        </label>
        <button
          type="button"
          onClick={submit}
          disabled={saving || !(Number(amount) > 0) || !note.trim()}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
            action === "block" ? "bg-amber-600" : "bg-emerald-600"
          }`}
        >
          {saving && <Loader2 className="size-4 animate-spin" />}
          {action === "block" ? "Block margin" : "Release margin"}
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      {success && <p className="mt-2 text-xs font-medium text-emerald-600">{success}</p>}
      <p className="mt-2 text-[11px] text-zinc-400">
        Blocked margin reduces free margin without opening a position. Logged in transaction history.
      </p>
    </div>
  );
}

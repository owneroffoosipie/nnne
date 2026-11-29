"use client";

import { useState } from "react";
import { ArrowDownCircle, ArrowUpCircle, Gift, Loader2 } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

function money(value) {
  return Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function AdminBonusAdjustment({ user, token, onSaved, compact = false }) {
  const [action, setAction] = useState("add");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const bonusBalance = Number(user?.bonus_wallet_balance ?? user?.bonusWalletBalance ?? 0);

  const submit = async () => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0 || !note.trim() || saving) return;
    if (
      action === "deduct" &&
      !window.confirm(`Deduct ₹${money(value)} from ${user.name}'s bonus wallet?`)
    ) {
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${user.id}/bonus-adjustments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action, amount: value, note: note.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Bonus adjustment failed");
      setAmount("");
      setNote("");
      setSuccess(
        `${action === "add" ? "Added" : "Deducted"} ₹${money(value)} bonus · New balance ₹${money(
          data.adjustment?.balanceAfter
        )}`
      );
      onSaved?.(data.user, data.adjustment);
    } catch (err) {
      setError(err.message || "Bonus adjustment failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`rounded-xl border border-violet-200 bg-violet-50/50 dark:border-violet-900/40 dark:bg-violet-950/20 ${compact ? "p-3" : "p-4"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-700 dark:text-violet-300">
            <Gift className="size-3.5" /> Bonus wallet
          </p>
          <p className="mt-0.5 text-xl font-bold tabular-nums text-zinc-900 dark:text-foreground">
            ₹{money(bonusBalance)}
          </p>
          <p className="mt-0.5 text-[11px] text-violet-600/90 dark:text-violet-400/80">
            Used on trades up to{" "}
            {user?.bonus_usage_percent != null && user?.bonus_usage_percent !== ""
              ? `${user.bonus_usage_percent}%`
              : "global default"}{" "}
            of order total
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-violet-200 bg-white p-1 dark:border-border dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => setAction("add")}
            className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold ${
              action === "add" ? "bg-violet-600 text-white" : "text-zinc-500"
            }`}
          >
            <ArrowUpCircle className="size-3.5" /> Add
          </button>
          <button
            type="button"
            onClick={() => setAction("deduct")}
            className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold ${
              action === "deduct" ? "bg-red-600 text-white" : "text-zinc-500"
            }`}
          >
            <ArrowDownCircle className="size-3.5" /> Deduct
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
            placeholder="Why is bonus being changed?"
            className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-900"
          />
        </label>
        <button
          type="button"
          onClick={submit}
          disabled={saving || !(Number(amount) > 0) || !note.trim()}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
            action === "add" ? "bg-violet-600" : "bg-red-600"
          }`}
        >
          {saving && <Loader2 className="size-4 animate-spin" />}
          {action === "add" ? "Add bonus" : "Deduct bonus"}
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      {success && <p className="mt-2 text-xs font-medium text-emerald-600">{success}</p>}
      <p className="mt-2 text-[11px] text-zinc-400">
        Bonus is applied at order execution only (not withdrawable). Set usage % below or leave blank for global default.
      </p>
    </div>
  );
}

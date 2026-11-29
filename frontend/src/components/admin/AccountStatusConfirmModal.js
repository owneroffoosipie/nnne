"use client";

import { Loader2, X } from "lucide-react";
import { statusLabel } from "@/lib/userAccountStatus";

const ACTION_COPY = {
  approved: {
    title: "Approve account",
    body: "This user will be able to sign in and trade immediately.",
    confirm: "Approve",
    tone: "emerald",
  },
  rejected: {
    title: "Reject account",
    body: "Signup will be rejected. The user cannot sign in until re-approved.",
    confirm: "Reject",
    tone: "red",
  },
  suspended: {
    title: "Suspend / stop account",
    body: "The user will be logged out immediately and blocked from signing in until re-approved.",
    confirm: "Suspend",
    tone: "orange",
  },
  pending: {
    title: "Mark as pending",
    body: "The account will wait for admin approval again and cannot sign in.",
    confirm: "Set pending",
    tone: "amber",
  },
};

export default function AccountStatusConfirmModal({
  open,
  user,
  nextStatus,
  loading = false,
  onCancel,
  onConfirm,
}) {
  if (!open || !user || !nextStatus) return null;
  const copy = ACTION_COPY[nextStatus] || {
    title: `Set status to ${statusLabel(nextStatus)}`,
    body: `Change this account to ${statusLabel(nextStatus)}.`,
    confirm: "Confirm",
    tone: "zinc",
  };
  const btnClass =
    copy.tone === "emerald"
      ? "bg-emerald-600 text-white"
      : copy.tone === "orange"
        ? "bg-orange-600 text-white"
        : copy.tone === "amber"
          ? "bg-amber-600 text-white"
          : "bg-red-600 text-white";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-border dark:bg-zinc-950">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">{copy.title}</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Target: <span className="font-semibold text-zinc-800 dark:text-zinc-200">{user.name || user.email}</span>
              {user.id != null ? ` (#${user.id})` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="Close"
          >
            <X className="size-5" />
          </button>
        </div>

        <p className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-700 dark:border-border dark:bg-zinc-900 dark:text-zinc-300">
          {copy.body}
        </p>
        <p className="mt-2 text-xs text-zinc-500">
          Current status: <span className="font-semibold">{statusLabel(user.status)}</span>
          {" → "}
          <span className="font-semibold">{statusLabel(nextStatus)}</span>
        </p>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-semibold dark:border-border"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50 ${btnClass}`}
          >
            {loading ? <Loader2 className="size-4 animate-spin" /> : null}
            {copy.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}

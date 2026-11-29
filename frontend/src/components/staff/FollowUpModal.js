"use client";

import { useEffect, useState } from "react";
import { CalendarDays, Clock, Loader2, X } from "lucide-react";

function todayIst() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export default function FollowUpModal({
  open,
  title = "Schedule follow-up",
  submitLabel = "Schedule follow-up",
  initialDate = "",
  initialTime = "",
  initialNote = "",
  requireNote = true,
  onClose,
  onSubmit,
}) {
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setDate(initialDate || todayIst());
    setTime(initialTime || "");
    setNote(initialNote || "");
    setError("");
  }, [open, initialDate, initialTime, initialNote]);

  if (!open) return null;

  const submit = async (e) => {
    e.preventDefault();
    if (!date || (requireNote && !note.trim()) || saving) return;
    setSaving(true);
    setError("");
    try {
      await onSubmit({
        scheduledDate: date,
        scheduledTime: time || null,
        note: note.trim(),
        summary: note.trim(),
      });
      onClose();
    } catch (err) {
      setError(err.message || "Could not save follow-up");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
      <button type="button" aria-label="Close" className="absolute inset-0" onClick={onClose} />
      <form
        onSubmit={submit}
        className="relative z-10 w-full max-w-lg rounded-t-2xl border border-zinc-200 bg-card p-5 shadow-2xl sm:rounded-2xl dark:border-border"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800">
            <X className="size-5" />
          </button>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium text-zinc-600 dark:text-zinc-300">
            <span className="mb-1.5 flex items-center gap-1.5"><CalendarDays className="size-4" /> Date</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 outline-none focus:border-primary dark:border-border dark:bg-zinc-900"
            />
          </label>
          <label className="text-sm font-medium text-zinc-600 dark:text-zinc-300">
            <span className="mb-1.5 flex items-center gap-1.5"><Clock className="size-4" /> Time (optional)</span>
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 outline-none focus:border-primary dark:border-border dark:bg-zinc-900"
            />
          </label>
        </div>

        <label className="mt-4 block text-sm font-medium text-zinc-600 dark:text-zinc-300">
          Follow-up note{requireNote ? "" : " (optional)"}
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 500))}
            required={requireNote}
            rows={4}
            placeholder="What should you discuss with this client?"
            className="mt-1.5 w-full resize-none rounded-xl border border-zinc-200 bg-white p-3 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-900"
          />
          <span className="mt-1 block text-right text-[11px] text-zinc-400">{note.length}/500</span>
        </label>

        {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-semibold dark:border-border">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !date || (requireNote && !note.trim())}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {saving && <Loader2 className="size-4 animate-spin" />}
            {submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}

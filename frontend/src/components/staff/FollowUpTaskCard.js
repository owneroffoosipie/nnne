"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  RotateCcw,
  X,
} from "lucide-react";
import { getClientApiBase } from "@/lib/apiBase";
import FollowUpModal from "./FollowUpModal";

const STATUS_CLASS = {
  pending: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
  completed: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
  cancelled: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300",
};

function formatActivityDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function FollowUpTaskCard({ task, role, onChanged, compact = false }) {
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [activity, setActivity] = useState([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const apiBase = getClientApiBase();

  const request = async (path, options = {}) => {
    const token = localStorage.getItem("token");
    const res = await fetch(`${apiBase}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Request failed");
    return data;
  };

  const mutate = async (action, body = {}) => {
    setBusy(action);
    try {
      await request(`/api/staff/follow-ups/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action, ...body }),
      });
      await onChanged?.();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy("");
    }
  };

  const addNote = async (e) => {
    e.preventDefault();
    if (!note.trim()) return;
    setBusy("note");
    try {
      await request(`/api/staff/follow-ups/${task.id}/notes`, {
        method: "POST",
        body: JSON.stringify({ note: note.trim() }),
      });
      setNote("");
      setNoteOpen(false);
      await onChanged?.();
      if (activityOpen) await loadActivity();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy("");
    }
  };

  const loadActivity = async () => {
    setActivityLoading(true);
    try {
      const data = await request(`/api/staff/follow-ups/${task.id}/activity`);
      setActivity(data.activity || []);
    } catch (err) {
      alert(err.message);
    } finally {
      setActivityLoading(false);
    }
  };

  const toggleActivity = async () => {
    const next = !activityOpen;
    setActivityOpen(next);
    if (next) await loadActivity();
  };

  return (
    <article className={`rounded-2xl border p-4 shadow-sm ${
      task.isOverdue
        ? "border-red-200 bg-red-50/40 dark:border-red-900 dark:bg-red-950/10"
        : "border-zinc-200 bg-card dark:border-border"
    }`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-zinc-900 dark:text-foreground">{task.userName}</h3>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${STATUS_CLASS[task.status] || STATUS_CLASS.pending}`}>
              {task.status}
            </span>
            {!!task.isOverdue && (
              <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700 dark:bg-red-950/50 dark:text-red-300">
                Overdue
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-zinc-500">{task.userEmail || task.userPhone || `Client #${task.userId}`}</p>
        </div>
        <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
          <CalendarClock className="size-4 text-primary" />
          {task.scheduledDate}
          {task.scheduledTime && <><Clock className="ml-1 size-3.5" />{task.scheduledTime}</>}
        </div>
      </div>

      <p className={`mt-3 whitespace-pre-wrap text-sm text-zinc-800 dark:text-zinc-200 ${compact ? "line-clamp-3" : ""}`}>
        {task.summary}
      </p>
      {task.latestNote && task.latestNote !== task.summary && (
        <p className="mt-2 rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-600 dark:bg-zinc-900/60 dark:text-zinc-300">
          Latest note: {task.latestNote}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Link
          href={`/${role}-panel/users/${task.userId}`}
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-semibold hover:bg-zinc-50 dark:border-border dark:hover:bg-zinc-800"
        >
          <ExternalLink className="size-3.5" /> User
        </Link>
        <button type="button" onClick={() => setNoteOpen((v) => !v)} className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-semibold dark:border-border">
          <MessageSquarePlus className="size-3.5" /> Note
        </button>
        {task.status === "pending" && (
          <>
            <button type="button" onClick={() => mutate("complete")} disabled={!!busy} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
              {busy === "complete" ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />} Complete
            </button>
            <button type="button" onClick={() => setRescheduleOpen(true)} disabled={!!busy} className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
              <RefreshCw className="size-3.5" /> Reschedule
            </button>
            <button type="button" onClick={() => mutate("cancel")} disabled={!!busy} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
              <X className="size-3.5" /> Cancel
            </button>
          </>
        )}
        {(task.status === "completed" || task.status === "cancelled") && (
          <button type="button" onClick={() => mutate("reopen")} disabled={!!busy} className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
            <RotateCcw className="size-3.5" /> Reopen
          </button>
        )}
        <button type="button" onClick={toggleActivity} className="ml-auto inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-zinc-500">
          History {activityOpen ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
        </button>
      </div>

      {noteOpen && (
        <form onSubmit={addNote} className="mt-3 flex gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add interaction note…"
            className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-900"
          />
          <button disabled={!note.trim() || busy === "note"} className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
            Save
          </button>
        </form>
      )}

      {activityOpen && (
        <div className="mt-4 space-y-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
          {activityLoading ? (
            <Loader2 className="mx-auto size-5 animate-spin text-primary" />
          ) : activity.length === 0 ? (
            <p className="text-xs text-zinc-400">No history yet.</p>
          ) : activity.map((item) => (
            <div key={item.id} className="rounded-lg bg-zinc-50 px-3 py-2 text-xs dark:bg-zinc-900/60">
              <div className="flex justify-between gap-2 text-zinc-500">
                <span className="font-semibold capitalize">{item.action} · {item.actorName}</span>
                <span>{formatActivityDate(item.createdAt)}</span>
              </div>
              {item.note && <p className="mt-1 whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">{item.note}</p>}
              {item.action === "rescheduled" && (
                <p className="mt-1 text-zinc-500">
                  {item.fromScheduledDate} {item.fromScheduledTime || ""} → {item.toScheduledDate} {item.toScheduledTime || ""}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      <FollowUpModal
        open={rescheduleOpen}
        title="Reschedule follow-up"
        submitLabel="Save new schedule"
        initialDate={task.scheduledDate}
        initialTime={task.scheduledTime || ""}
        requireNote={false}
        onClose={() => setRescheduleOpen(false)}
        onSubmit={(values) => mutate("reschedule", values)}
      />
    </article>
  );
}

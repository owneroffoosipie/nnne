"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Loader2, RefreshCw } from "lucide-react";
import { getClientApiBase } from "@/lib/apiBase";
import FollowUpTaskCard from "./FollowUpTaskCard";

function istDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addDays(date, amount) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + amount);
  return d.toISOString().slice(0, 10);
}

function labelFor(date) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export default function StaffCalendarPage({ role }) {
  const today = useMemo(() => istDate(), []);
  const [rangeStart, setRangeStart] = useState(() => addDays(today, -3));
  const [selectedDate, setSelectedDate] = useState(today);
  const [counts, setCounts] = useState({});
  const [overdueCount, setOverdueCount] = useState(0);
  const [tasks, setTasks] = useState([]);
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const apiBase = getClientApiBase();
  const dates = useMemo(
    () => Array.from({ length: 14 }, (_, i) => addDays(rangeStart, i)),
    [rangeStart]
  );

  const auth = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

  const loadCounts = useCallback(async () => {
    const from = rangeStart;
    const to = addDays(rangeStart, 13);
    const res = await fetch(`${apiBase}/api/staff/follow-ups/counts?from=${from}&to=${to}`, {
      headers: auth(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Failed to load calendar");
    setCounts(Object.fromEntries((data.counts || []).map((item) => [item.date, item])));
    setOverdueCount(Number(data.overdueCount) || 0);
  }, [apiBase, rangeStart]);

  const loadTasks = useCallback(async () => {
    const res = await fetch(
      `${apiBase}/api/staff/follow-ups?date=${selectedDate}&status=${status}`,
      { headers: auth() }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Failed to load follow-ups");
    setTasks(data.followUps || []);
  }, [apiBase, selectedDate, status]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      await Promise.all([loadCounts(), loadTasks()]);
    } catch (err) {
      setError(err.message || "Could not load calendar");
    } finally {
      setLoading(false);
    }
  }, [loadCounts, loadTasks]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const jumpToday = () => {
    setRangeStart(addDays(today, -3));
    setSelectedDate(today);
  };

  return (
    <div className="space-y-5 pb-16">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-zinc-900 dark:text-foreground">
            <CalendarDays className="size-6 text-primary" /> Follow-up calendar
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Plan client interactions and keep all notes with each task.
            {overdueCount > 0 && <span className="ml-1 font-semibold text-red-600">· {overdueCount} overdue</span>}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={jumpToday} className="rounded-lg border border-zinc-200 px-3 py-2 text-xs font-semibold dark:border-border">
            Today
          </button>
          <button onClick={refresh} disabled={loading} className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-2 text-xs font-semibold disabled:opacity-50 dark:border-border">
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </div>

      <section className="rounded-2xl border border-zinc-200 bg-card p-3 shadow-sm dark:border-border">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setRangeStart((d) => addDays(d, -7))}
            className="shrink-0 rounded-lg border border-zinc-200 p-2 dark:border-border"
            aria-label="Previous dates"
          >
            <ChevronLeft className="size-4" />
          </button>
          <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1">
            {dates.map((date) => {
              const count = counts[date]?.total || 0;
              const active = selectedDate === date;
              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => setSelectedDate(date)}
                  className={`min-w-[92px] rounded-xl border px-3 py-2 text-left transition ${
                    active
                      ? "border-primary bg-primary text-white shadow-sm"
                      : date === today
                        ? "border-primary/40 bg-primary/5"
                        : "border-zinc-200 bg-white hover:border-primary/30 dark:border-border dark:bg-zinc-900"
                  }`}
                >
                  <span className={`block text-[11px] font-medium ${active ? "text-white/80" : "text-zinc-500"}`}>
                    {labelFor(date)}
                  </span>
                  <span className="mt-1 flex items-center justify-between gap-2 text-sm font-bold">
                    {date === today ? "Today" : date.slice(5)}
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${active ? "bg-white/20" : "bg-zinc-100 dark:bg-zinc-800"}`}>
                      {count}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setRangeStart((d) => addDays(d, 7))}
            className="shrink-0 rounded-lg border border-zinc-200 p-2 dark:border-border"
            aria-label="Next dates"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">{labelFor(selectedDate)}</h2>
          <p className="text-xs text-zinc-500">{tasks.length} task{tasks.length === 1 ? "" : "s"}</p>
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold dark:border-border dark:bg-zinc-900"
        >
          <option value="all">All statuses</option>
          <option value="pending">Pending</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      {loading && tasks.length === 0 ? (
        <div className="flex justify-center py-16"><Loader2 className="size-7 animate-spin text-primary" /></div>
      ) : tasks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 py-16 text-center dark:border-border">
          <CalendarDays className="mx-auto size-8 text-zinc-300" />
          <p className="mt-2 text-sm text-zinc-500">No follow-ups scheduled for this date.</p>
        </div>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {tasks.map((task) => (
            <FollowUpTaskCard key={task.id} task={task} role={role} onChanged={refresh} />
          ))}
        </div>
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarOff, Loader2, Plus, Trash2 } from "lucide-react";
import { safeJson } from "@/lib/safeJson";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

function fmtDate(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(`${String(dateStr).slice(0, 10)}T12:00:00+05:30`);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export default function MarketHolidaysPage() {
  const [holidays, setHolidays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState("");
  const [year, setYear] = useState(new Date().getFullYear());
  const [form, setForm] = useState({ holidayDate: "", name: "", note: "" });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/admin/market-holidays?year=${year}`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await safeJson(res, { holidays: [], error: "Request failed" });
      if (!res.ok) {
        setError(data.error || "Failed to load holidays");
        setHolidays([]);
        return;
      }
      setHolidays(data.holidays || []);
    } catch {
      setError("Network error");
      setHolidays([]);
    } finally {
      setLoading(false);
    }
  }, [year]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e) => {
    e.preventDefault();
    const holidayDate = form.holidayDate.trim();
    const name = form.name.trim();
    if (!holidayDate || !name) {
      setError("Date and holiday name are required");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/admin/market-holidays`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token()}`,
        },
        body: JSON.stringify({
          holidayDate,
          name,
          note: form.note.trim() || null,
        }),
      });
      const data = await safeJson(res, { error: "Request failed" });
      if (!res.ok) {
        setError(data.error || "Failed to add holiday");
        return;
      }
      setForm({ holidayDate: "", name: "", note: "" });
      await load();
    } catch {
      setError("Network error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm("Remove this holiday?")) return;
    setDeletingId(id);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/admin/market-holidays/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await safeJson(res, { error: "Request failed" });
      if (!res.ok) {
        setError(data.error || "Failed to delete");
        return;
      }
      setHolidays((prev) => prev.filter((h) => h.id !== id));
    } catch {
      setError("Network error");
    } finally {
      setDeletingId(null);
    }
  };

  const years = [year - 1, year, year + 1];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-zinc-900 sm:text-2xl">Market Holidays</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Add special holidays like Holi, Diwali, Republic Day, etc. Stored for future use — does not
          affect current market open/close settings.
        </p>
      </div>

      <form
        onSubmit={handleAdd}
        className="rounded-xl border border-zinc-200 dark:border-border bg-card p-4 shadow-sm sm:p-5"
      >
        <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-zinc-800">
          <Plus className="size-4" />
          Add holiday
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Date</span>
            <input
              type="date"
              required
              value={form.holidayDate}
              onChange={(e) => setForm((f) => ({ ...f, holidayDate: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Name</span>
            <input
              type="text"
              required
              placeholder="e.g. Holi, Diwali"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Note <span className="font-normal normal-case text-zinc-400">(optional)</span>
            </span>
            <input
              type="text"
              placeholder="e.g. NSE / MCX closed"
              value={form.note}
              onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="mt-4 flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          {saving ? "Saving…" : "Add holiday"}
        </button>
      </form>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-zinc-200 dark:border-border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 px-4 py-3 sm:px-5">
          <h2 className="text-sm font-semibold text-zinc-800">Scheduled holidays</h2>
          <div className="flex gap-1">
            {years.map((y) => (
              <button
                key={y}
                type="button"
                onClick={() => setYear(y)}
                className={`rounded-md px-3 py-1 text-xs font-semibold ${
                  year === y ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                }`}
              >
                {y}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="size-7 animate-spin text-zinc-400" />
          </div>
        ) : holidays.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-12 text-zinc-400">
            <CalendarOff className="size-10" />
            <p className="text-sm">No holidays for {year}</p>
          </div>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {holidays.map((h) => (
              <li
                key={h.id}
                className="flex items-start justify-between gap-3 px-4 py-3 sm:px-5"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-zinc-900">{h.name}</p>
                  <p className="text-sm text-zinc-500">{fmtDate(h.holidayDate)}</p>
                  {h.note && <p className="mt-0.5 text-xs text-zinc-400">{h.note}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(h.id)}
                  disabled={deletingId === h.id}
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                  aria-label="Delete holiday"
                >
                  {deletingId === h.id ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

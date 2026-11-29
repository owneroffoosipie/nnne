"use client";

import { useEffect, useState } from "react";
import { Save, RotateCcw } from "lucide-react";

const API_URL = "";

const SEGMENTS = [
  { id: "stocks", label: "Indian Stocks" },
  { id: "options", label: "Options (CE/PE)" },
  { id: "futures", label: "Futures" },
  { id: "nfo_index", label: "NFO Index (IDX)" },
  { id: "mcx", label: "MCX" },
  { id: "crypto", label: "Crypto" },
  { id: "forex", label: "Forex" },
  { id: "comex", label: "Comex" },
  { id: "indices", label: "Global Indices" },
  { id: "us_stocks", label: "US Stocks" },
];

function defaultSegmentState() {
  return Object.fromEntries(
    SEGMENTS.map((s) => [s.id, { intraday: "", carry: "", useGlobal: true }])
  );
}

function applyLeverageConfig(leverage, setSegmentState) {
  if (!leverage) return;
  const next = defaultSegmentState();
  for (const row of leverage.segments || []) {
    const id = row.segment;
    if (!next[id]) continue;
    next[id] = {
      intraday: row.leverageIntraday != null ? String(row.leverageIntraday) : "",
      carry: row.leverageCarry != null ? String(row.leverageCarry) : "",
      useGlobal: !row.hasOverride,
      globalIntraday: row.globalIntraday,
      globalCarry: row.globalCarry,
    };
  }
  setSegmentState(next);
}

export default function AdminLeverageEditor({ userId, token, compact = false }) {
  const [segmentState, setSegmentState] = useState(defaultSegmentState);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!userId || !token) return undefined;
    let cancelled = false;
    setLoading(true);
    fetch(`${API_URL}/api/admin/users/${userId}/leverage`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) applyLeverageConfig(d.leverage, setSegmentState);
      })
      .catch(() => {
        if (!cancelled) setErr("Failed to load leverage");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [userId, token]);

  const updateSegment = (segmentId, patch) => {
    setSegmentState((prev) => ({
      ...prev,
      [segmentId]: { ...prev[segmentId], ...patch },
    }));
  };

  const save = async () => {
    setSaving(true);
    setErr("");
    try {
      const segments = SEGMENTS.map(({ id, label }) => {
        const row = segmentState[id] || { intraday: "", carry: "", useGlobal: true };
        if (row.useGlobal && !row.intraday && !row.carry) {
          return { segment: id, leverageIntraday: null, leverageCarry: null };
        }
        const body = { segment: id };
        if (row.intraday !== "" && row.intraday != null) {
          const v = Number(row.intraday);
          if (!Number.isFinite(v) || v < 1) {
            throw new Error(`${label}: intraday leverage must be at least 1`);
          }
          body.leverageIntraday = v;
        } else {
          body.leverageIntraday = null;
        }
        if (row.carry !== "" && row.carry != null) {
          const v = Number(row.carry);
          if (!Number.isFinite(v) || v < 1) {
            throw new Error(`${label}: carry leverage must be at least 1`);
          }
          body.leverageCarry = v;
        } else {
          body.leverageCarry = null;
        }
        return body;
      });

      const res = await fetch(`${API_URL}/api/admin/users/${userId}/leverage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ segments }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      applyLeverageConfig(data.leverage, setSegmentState);
    } catch (e) {
      setErr(e.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const resetAll = async () => {
    if (!window.confirm("Clear all per-user leverage overrides? Global defaults will apply.")) return;
    setSaving(true);
    setErr("");
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/leverage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ clear: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Reset failed");
      applyLeverageConfig(data.leverage, setSegmentState);
    } catch (e) {
      setErr(e.message || "Reset failed");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p className="text-xs text-zinc-400">Loading leverage…</p>;
  }

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      {!compact && (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Override global leverage per market for this user. Leave blank to use Admin → Settings defaults.
          Instrument-level overrides (MCX / futures / index) still take priority when set.
        </p>
      )}

      <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-border">
        <table className="min-w-full text-xs">
          <thead className="bg-zinc-50 dark:bg-zinc-900/60 text-zinc-500 uppercase tracking-wide">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">Market</th>
              <th className="px-3 py-2 text-left font-semibold">Intraday (×)</th>
              <th className="px-3 py-2 text-left font-semibold">Carry (×)</th>
              <th className="px-3 py-2 text-left font-semibold">Global</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-border">
            {SEGMENTS.map(({ id, label }) => {
              const row = segmentState[id] || { intraday: "", carry: "", useGlobal: true };
              const globalHint = row.globalIntraday != null
                ? `${row.globalIntraday}× / ${row.globalCarry}×`
                : "—";
              return (
                <tr key={id} className="bg-white dark:bg-zinc-900/30">
                  <td className="px-3 py-2 font-medium text-zinc-800 dark:text-zinc-200 whitespace-nowrap">{label}</td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      placeholder="Global"
                      value={row.intraday}
                      onChange={(e) => updateSegment(id, { intraday: e.target.value, useGlobal: false })}
                      className="w-24 rounded border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900/80 px-2 py-1.5"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      placeholder="Global"
                      value={row.carry}
                      onChange={(e) => updateSegment(id, { carry: e.target.value, useGlobal: false })}
                      className="w-24 rounded border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900/80 px-2 py-1.5"
                    />
                  </td>
                  <td className="px-3 py-2 text-zinc-400 tabular-nums">{globalHint}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 dark:bg-primary px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
        >
          <Save className="size-3.5" />
          {saving ? "Saving…" : "Save leverage"}
        </button>
        <button
          type="button"
          onClick={resetAll}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-border px-4 py-2 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-60"
        >
          <RotateCcw className="size-3.5" />
          Reset to global
        </button>
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  );
}

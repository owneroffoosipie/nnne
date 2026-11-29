"use client";

import { useEffect, useState } from "react";
import { Save } from "lucide-react";

const API_URL = "";

const SEGMENTS = [
  { id: "stocks", label: "Indian Stocks" },
  { id: "options", label: "Options (CE/PE)" },
  { id: "futures", label: "Futures / Index" },
  { id: "mcx", label: "MCX" },
  { id: "crypto", label: "Crypto" },
  { id: "forex", label: "Forex" },
  { id: "comex", label: "Comex" },
  { id: "indices", label: "Indices" },
  { id: "us_stocks", label: "US Stocks" },
];

const FEE_TYPES = [
  { id: "global", label: "Global default" },
  { id: "fixed", label: "Fixed ₹" },
  { id: "percent", label: "% of turnover" },
  { id: "disabled", label: "No brokerage" },
];

function fmt(n) {
  if (n == null || Number.isNaN(Number(n))) return "0.00";
  return Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function defaultSegmentState() {
  return Object.fromEntries(
    SEGMENTS.map((s) => [s.id, { feeType: "global", feeValue: "", feeCap: "" }])
  );
}

function applyBrokerageConfig(brokerage, setSegmentState, setMeta) {
  if (!brokerage) return;
  const next = defaultSegmentState();
  for (const row of brokerage.segments || []) {
    const id = row.segment;
    if (!next[id]) continue;
    next[id] = {
      feeType: row.feeType || "global",
      feeValue: row.feeValue != null ? String(row.feeValue) : "",
      feeCap: row.feeCap != null ? String(row.feeCap) : "",
    };
  }
  setSegmentState(next);
  setMeta({
    globalEnabled: !!brokerage.globalEnabled,
    globalFlatAmount: Number(brokerage.globalFlatAmount) || 0,
  });
}

export default function AdminBrokerageEditor({ userId, token, compact = false }) {
  const [segmentState, setSegmentState] = useState(defaultSegmentState);
  const [meta, setMeta] = useState({ globalEnabled: true, globalFlatAmount: 0 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!userId || !token) return undefined;
    let cancelled = false;
    setLoading(true);
    fetch(`${API_URL}/api/admin/users/${userId}/brokerage`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) applyBrokerageConfig(d.brokerage, setSegmentState, setMeta);
      })
      .catch(() => {
        if (!cancelled) setErr("Failed to load brokerage");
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

  const applyAll = (feeType, feeValue = "", feeCap = "") => {
    setSegmentState((prev) => {
      const next = { ...prev };
      for (const s of SEGMENTS) {
        next[s.id] = { feeType, feeValue, feeCap };
      }
      return next;
    });
  };

  const save = async () => {
    setSaving(true);
    setErr("");
    try {
      const segments = SEGMENTS.map(({ id }) => {
        const row = segmentState[id] || { feeType: "global", feeValue: "", feeCap: "" };
        const feeType = row.feeType || "global";
        const body = { segment: id, feeType };
        if (feeType === "fixed" || feeType === "percent") {
          const v = Number(row.feeValue);
          if (!Number.isFinite(v) || v < 0) {
            throw new Error(`${SEGMENTS.find((s) => s.id === id)?.label || id}: enter a valid value`);
          }
          body.feeValue = v;
        }
        if (feeType === "percent" && row.feeCap !== "" && row.feeCap != null) {
          const cap = Number(row.feeCap);
          if (!Number.isFinite(cap) || cap < 0) {
            throw new Error(`${SEGMENTS.find((s) => s.id === id)?.label || id}: enter a valid cap`);
          }
          body.feeCap = cap;
        }
        return body;
      });

      const res = await fetch(`${API_URL}/api/admin/users/${userId}/brokerage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ segments }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      applyBrokerageConfig(data.brokerage, setSegmentState, setMeta);
    } catch (e) {
      setErr(e.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p className="text-xs text-zinc-400">Loading brokerage…</p>;
  }

  const globalHint = meta.globalEnabled
    ? `Global default: ₹${fmt(meta.globalFlatAmount)} flat per order/exit`
    : "Global brokerage is disabled";

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      {!compact && (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Set brokerage separately for each market. {globalHint}.
        </p>
      )}
      {compact && (
        <p className="text-[11px] text-zinc-400 dark:text-zinc-500">{globalHint}.</p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => applyAll("global")}
          className="rounded-md border border-zinc-200 dark:border-border px-2 py-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300"
        >
          All → global
        </button>
        <button
          type="button"
          onClick={() => {
            const v = window.prompt("Fixed ₹ amount for all markets", "20");
            if (v == null) return;
            applyAll("fixed", v);
          }}
          className="rounded-md border border-zinc-200 dark:border-border px-2 py-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300"
        >
          Same fixed ₹ for all
        </button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-border">
        <table className="min-w-full text-xs">
          <thead className="bg-zinc-50 dark:bg-zinc-900/60 text-zinc-500 uppercase tracking-wide">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">Market</th>
              <th className="px-3 py-2 text-left font-semibold">Mode</th>
              <th className="px-3 py-2 text-left font-semibold">Value</th>
              <th className="px-3 py-2 text-left font-semibold">Cap (₹)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-border">
            {SEGMENTS.map(({ id, label }) => {
              const row = segmentState[id] || { feeType: "global", feeValue: "", feeCap: "" };
              return (
                <tr key={id} className="bg-white dark:bg-zinc-900/30">
                  <td className="px-3 py-2 font-medium text-zinc-800 dark:text-zinc-200 whitespace-nowrap">{label}</td>
                  <td className="px-3 py-2">
                    <select
                      value={row.feeType}
                      onChange={(e) => updateSegment(id, { feeType: e.target.value })}
                      className="w-full min-w-[8rem] rounded border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900/80 px-2 py-1.5"
                    >
                      {FEE_TYPES.map((t) => (
                        <option key={t.id} value={t.id}>{t.label}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    {(row.feeType === "fixed" || row.feeType === "percent") ? (
                      <input
                        type="number"
                        min="0"
                        step={row.feeType === "percent" ? "0.01" : "1"}
                        placeholder={row.feeType === "percent" ? "e.g. 0.03" : "e.g. 20"}
                        value={row.feeValue}
                        onChange={(e) => updateSegment(id, { feeValue: e.target.value })}
                        className="w-24 rounded border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900/80 px-2 py-1.5"
                      />
                    ) : (
                      <span className="text-zinc-400">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {row.feeType === "percent" ? (
                      <input
                        type="number"
                        min="0"
                        step="1"
                        placeholder="Optional"
                        value={row.feeCap}
                        onChange={(e) => updateSegment(id, { feeCap: e.target.value })}
                        className="w-24 rounded border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900/80 px-2 py-1.5"
                      />
                    ) : (
                      <span className="text-zinc-400">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <button
        type="button"
        onClick={save}
        disabled={saving}
        className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 dark:bg-primary px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
      >
        <Save className="size-3.5" />
        {saving ? "Saving…" : "Save brokerage"}
      </button>
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  );
}

export { fmt as fmtBrokerage };

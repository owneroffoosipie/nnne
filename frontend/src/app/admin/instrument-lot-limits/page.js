"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Save, Search, SlidersHorizontal } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

const MARKET_ORDER = [
  "stocks",
  "options",
  "futures",
  "mcx",
  "indices",
  "forex",
  "comex",
  "crypto",
  "us_stocks",
];

const MARKET_HINTS = {
  options: "Nifty / Bank Nifty etc. — CE & PE strikes only (option chain).",
  futures: "Nifty Future, Bank Nifty Future, stock futures — trade the index/contract directly, not CE/PE.",
  indices: "US30, NAS100, SP500 etc. — direct index CFDs (Admin → Indices Instruments).",
};

export default function GlobalInstrumentLotLimitsPage() {
  const [markets, setMarkets] = useState([]);
  const [activeMarket, setActiveMarket] = useState("options");
  const [instruments, setInstruments] = useState([]);
  const [lotLimitsDraft, setLotLimitsDraft] = useState({});
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadSummary = useCallback(async () => {
    const res = await fetch(`${API_URL}/api/admin/instrument-lot-limits`, {
      headers: { Authorization: `Bearer ${token()}` },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load markets");
    const list = (data.markets || []).sort(
      (a, b) => MARKET_ORDER.indexOf(a.id) - MARKET_ORDER.indexOf(b.id)
    );
    setMarkets(list);
    return list;
  }, []);

  const loadMarket = useCallback(async (marketId) => {
    const res = await fetch(`${API_URL}/api/admin/instrument-lot-limits?market=${encodeURIComponent(marketId)}`, {
      headers: { Authorization: `Bearer ${token()}` },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load instruments");
    setInstruments(data.instruments || []);
    setLotLimitsDraft(
      Object.fromEntries(
        (data.instruments || [])
          .filter((i) => i.maxLots != null && i.maxLots !== "")
          .map((i) => [i.id, String(i.maxLots)])
      )
    );
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const list = await loadSummary();
        const first = list[0]?.id || "options";
        if (!cancelled) {
          setActiveMarket(first);
          await loadMarket(first);
        }
      } catch (e) {
        if (!cancelled) setError(e.message || "Load failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [loadSummary, loadMarket]);

  const switchMarket = async (marketId) => {
    setActiveMarket(marketId);
    setSearch("");
    setMessage("");
    setError("");
    setLoading(true);
    try {
      await loadMarket(marketId);
    } catch (e) {
      setError(e.message || "Load failed");
    } finally {
      setLoading(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return instruments;
    return instruments.filter((i) => String(i.name || "").toLowerCase().includes(q));
  }, [instruments, search]);

  const activeLabel = markets.find((m) => m.id === activeMarket)?.label || activeMarket;

  const save = async () => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch(`${API_URL}/api/admin/instrument-lot-limits`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ market: activeMarket, lotLimits: lotLimitsDraft }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      setInstruments(data.instruments || []);
      setLotLimitsDraft(
        Object.fromEntries(
          (data.instruments || [])
            .filter((i) => i.maxLots != null && i.maxLots !== "")
            .map((i) => [i.id, String(i.maxLots)])
        )
      );
      setMessage(`${activeLabel} global limits saved.`);
      await loadSummary();
    } catch (e) {
      setError(e.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  if (loading && markets.length === 0) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl">
      <div className="mb-6">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="size-5 text-primary" />
          <h1 className="text-xl font-bold text-zinc-900 dark:text-foreground">Global max open lots</h1>
        </div>
        <p className="mt-1 text-sm text-zinc-500">
          Default lot cap per script for all users. Per-user overrides on a user&apos;s Instruments tab take priority.
        </p>
        <ul className="mt-3 space-y-1 text-xs text-zinc-500 dark:text-zinc-400">
          <li><span className="font-semibold text-zinc-700 dark:text-zinc-300">Index Options (CE/PE)</span> — option strikes on Nifty, Bank Nifty, etc.</li>
          <li><span className="font-semibold text-zinc-700 dark:text-zinc-300">Index &amp; Stock Futures</span> — Nifty Future, Bank Nifty Future, and other futures (index itself, not CE/PE).</li>
          <li><span className="font-semibold text-zinc-700 dark:text-zinc-300">Global Indices (direct)</span> — US30, NAS100, SP500 and similar direct index trades.</li>
        </ul>
      </div>

      {error && (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}
      {message && (
        <p className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          {message}
        </p>
      )}

      <div className="flex flex-wrap gap-2 mb-2">
        {markets.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => switchMarket(m.id)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeMarket === m.id
                ? "bg-primary text-white"
                : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
            }`}
          >
            {m.label}
            {m.limitedCount > 0 && <span className="ml-1 opacity-80">({m.limitedCount} capped)</span>}
          </button>
        ))}
      </div>

      {MARKET_HINTS[activeMarket] && (
        <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400 rounded-lg bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-border px-3 py-2">
          {MARKET_HINTS[activeMarket]}
        </p>
      )}

      <div className="relative mb-3">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-zinc-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Search ${activeLabel} instruments…`}
          className="w-full rounded-lg border border-zinc-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-900/80"
        />
      </div>

      <div className="max-h-[28rem] overflow-y-auto divide-y divide-zinc-100 dark:divide-border rounded-lg border border-zinc-200 dark:border-border mb-4">
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="size-6 animate-spin text-zinc-400" />
          </div>
        ) : filtered.length === 0 ? (
          <p className="p-4 text-sm text-zinc-400 text-center">No instruments</p>
        ) : (
          filtered.map((inst) => {
            const val = lotLimitsDraft[inst.id] ?? "";
            return (
              <div key={inst.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                <p className="min-w-0 flex-1 text-sm font-medium text-zinc-900 dark:text-foreground">{inst.name}</p>
                <label className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] font-bold uppercase text-zinc-400 whitespace-nowrap">Max lots</span>
                  <input
                    type="number"
                    min="0.1"
                    step="0.1"
                    value={val}
                    onChange={(e) => {
                      const v = e.target.value;
                      setLotLimitsDraft((prev) => ({ ...prev, [inst.id]: v }));
                    }}
                    placeholder="∞"
                    className="w-20 rounded border border-zinc-200 bg-white px-2 py-1 text-xs tabular-nums dark:border-border dark:bg-zinc-900"
                  />
                </label>
              </div>
            );
          })
        )}
      </div>

      <button
        type="button"
        onClick={save}
        disabled={saving || loading}
        className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
      >
        <Save className="size-4" />
        {saving ? "Saving…" : `Save ${activeLabel} limits`}
      </button>
    </div>
  );
}

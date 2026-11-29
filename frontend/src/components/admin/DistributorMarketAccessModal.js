"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { safeJson } from "@/lib/safeJson";

const API_BASE = "";

/**
 * Admin UI: assign markets (+ optional instrument allowlists) to a distributor.
 * Linked referral users inherit this access at request time (no account rewrite).
 */
export default function DistributorMarketAccessModal({ distributor, token, onClose, onSaved }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [restricted, setRestricted] = useState(false);
  const [markets, setMarkets] = useState([]);
  const [activeMarketId, setActiveMarketId] = useState(null);
  const [search, setSearch] = useState("");
  const [enabledMarkets, setEnabledMarkets] = useState({});
  const [allowedDraft, setAllowedDraft] = useState({});

  const load = async () => {
    setLoading(true);
    setError("");
    setSuccess("");
    try {
      const res = await fetch(`${API_BASE}/api/admin/distributors/${distributor.id}/market-access`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Failed to load market access");
      const ma = data.marketAccess || {};
      const list = ma.markets || [];
      setRestricted(!!ma.restricted);
      setMarkets(list);
      setEnabledMarkets(
        Object.fromEntries(list.map((m) => [m.id, !!m.segmentEnabled || !ma.restricted]))
      );
      const draft = {};
      for (const m of list) {
        const set = new Set(
          (m.instruments || []).filter((i) => i.allowed).map((i) => Number(i.id))
        );
        // If unrestricted or market uses full book (no allowlist), start with all checked.
        if (!ma.restricted || !m.hasInstrumentAllowlist) {
          draft[m.id] = new Set((m.instruments || []).map((i) => Number(i.id)));
        } else {
          draft[m.id] = set;
        }
      }
      setAllowedDraft(draft);
      setActiveMarketId(list[0]?.id || null);
    } catch (err) {
      setError(err.message || "Failed to load");
      setMarkets([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (distributor?.id) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [distributor?.id]);

  const activeMarket = useMemo(
    () => markets.find((m) => m.id === activeMarketId) || markets[0] || null,
    [markets, activeMarketId]
  );

  const filteredInstruments = useMemo(() => {
    if (!activeMarket) return [];
    const q = search.trim().toLowerCase();
    const list = activeMarket.instruments || [];
    if (!q) return list;
    return list.filter((i) => String(i.name || "").toLowerCase().includes(q));
  }, [activeMarket, search]);

  const toggleMarket = (marketId, checked) => {
    setEnabledMarkets((prev) => ({ ...prev, [marketId]: checked }));
    if (checked && !allowedDraft[marketId]) {
      const m = markets.find((x) => x.id === marketId);
      setAllowedDraft((prev) => ({
        ...prev,
        [marketId]: new Set((m?.instruments || []).map((i) => Number(i.id))),
      }));
    }
  };

  const toggleInstrument = (marketId, instrumentId) => {
    setAllowedDraft((prev) => {
      const next = new Set(prev[marketId] || []);
      const id = Number(instrumentId);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { ...prev, [marketId]: next };
    });
  };

  const selectAllInstruments = (marketId) => {
    const m = markets.find((x) => x.id === marketId);
    setAllowedDraft((prev) => ({
      ...prev,
      [marketId]: new Set((m?.instruments || []).map((i) => Number(i.id))),
    }));
  };

  const clearInstruments = (marketId) => {
    setAllowedDraft((prev) => ({ ...prev, [marketId]: new Set() }));
  };

  const handleSave = async () => {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const selectedMarkets = markets
        .map((m) => m.id)
        .filter((id) => !!enabledMarkets[id]);

      if (restricted && selectedMarkets.length === 0) {
        setError("Select at least one market, or turn off restricted access.");
        setSaving(false);
        return;
      }

      const instrumentsByMarket = {};
      for (const marketId of selectedMarkets) {
        const m = markets.find((x) => x.id === marketId);
        const total = (m?.instruments || []).length;
        const allowed = [...(allowedDraft[marketId] || [])];
        if (total > 0 && allowed.length === 0) {
          setError(`Select at least one instrument for ${m?.label || marketId}, or disable that market.`);
          setSaving(false);
          return;
        }
        // Only send an allowlist when a subset is selected; full book = no instrument rows.
        if (total > 0 && allowed.length < total) {
          instrumentsByMarket[marketId] = allowed;
        }
      }

      const res = await fetch(`${API_BASE}/api/admin/distributors/${distributor.id}/market-access`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          restricted,
          markets: restricted ? selectedMarkets : [],
          instrumentsByMarket: restricted ? instrumentsByMarket : {},
        }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Save failed");
      setSuccess(
        `Saved. ${data.linkedUsers ?? 0} linked user(s) notified` +
          (data.notified ? ` (${data.notified} online rooms).` : ".")
      );
      onSaved?.(data.marketAccess);
      await load();
    } catch (err) {
      setError(err.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-3xl max-h-[92vh] overflow-hidden rounded-2xl bg-white shadow-2xl flex flex-col">
        <div className="flex items-center justify-between border-b border-zinc-100 px-6 py-4 shrink-0">
          <div>
            <h2 className="text-base font-bold text-zinc-900">Market access</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              {distributor?.name || "Distributor"}
              {distributor?.code ? ` · ${distributor.code}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="px-6 py-4 space-y-4 overflow-y-auto flex-1">
          {error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</div>
          ) : null}
          {success ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
              {success}
            </div>
          ) : null}

          {loading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="size-8 animate-spin text-primary" />
            </div>
          ) : (
            <>
              <label className="flex items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={restricted}
                  onChange={(e) => setRestricted(e.target.checked)}
                  className="mt-1 rounded accent-primary"
                />
                <span>
                  <span className="block text-sm font-semibold text-zinc-800">
                    Restrict referred users to assigned markets
                  </span>
                  <span className="text-xs text-zinc-500">
                    When on, users who signed up with this broker’s referral code only see and trade the
                    markets/instruments below. Changes apply immediately without editing user accounts.
                    When off, linked users keep normal platform market access (still subject to per-user toggles).
                  </span>
                </span>
              </label>

              <div className={`space-y-3 ${restricted ? "" : "opacity-50 pointer-events-none"}`}>
                <p className="text-xs font-bold uppercase tracking-wide text-zinc-500">Markets</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {markets.map((m) => (
                    <label
                      key={m.id}
                      className="flex items-center gap-3 rounded-lg border border-zinc-200 px-3 py-2.5 cursor-pointer hover:bg-zinc-50"
                    >
                      <input
                        type="checkbox"
                        checked={!!enabledMarkets[m.id]}
                        onChange={(e) => toggleMarket(m.id, e.target.checked)}
                        className="rounded accent-primary"
                      />
                      <span className="text-sm font-semibold text-zinc-800">{m.label}</span>
                    </label>
                  ))}
                </div>

                <div className="pt-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-zinc-500 mb-2">
                    Instruments (optional subset)
                  </p>
                  <p className="text-xs text-zinc-500 mb-3">
                    Leave all selected to allow every instrument in an assigned market. Uncheck scripts to
                    limit the broker’s book.
                  </p>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {markets
                      .filter((m) => enabledMarkets[m.id])
                      .map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setActiveMarketId(m.id);
                            setSearch("");
                          }}
                          className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                            activeMarket?.id === m.id
                              ? "bg-primary text-white"
                              : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                          }`}
                        >
                          {m.label}
                          <span className="ml-1 opacity-80">
                            ({allowedDraft[m.id]?.size ?? 0}/{m.instruments?.length ?? 0})
                          </span>
                        </button>
                      ))}
                  </div>

                  {activeMarket && enabledMarkets[activeMarket.id] ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        <div className="relative flex-1 min-w-[180px]">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-zinc-400" />
                          <input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={`Search ${activeMarket.label}…`}
                            className="w-full rounded-lg border border-zinc-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-primary"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => selectAllInstruments(activeMarket.id)}
                          className="text-xs font-semibold text-primary hover:underline"
                        >
                          Select all
                        </button>
                        <button
                          type="button"
                          onClick={() => clearInstruments(activeMarket.id)}
                          className="text-xs font-medium text-zinc-500 hover:underline"
                        >
                          Clear
                        </button>
                      </div>
                      <div className="max-h-64 overflow-y-auto divide-y divide-zinc-100 rounded-lg border border-zinc-200">
                        {filteredInstruments.length === 0 ? (
                          <p className="p-4 text-center text-sm text-zinc-400">No instruments</p>
                        ) : (
                          filteredInstruments.map((inst) => {
                            const allowed = allowedDraft[activeMarket.id]?.has(Number(inst.id));
                            return (
                              <label
                                key={inst.id}
                                className="flex items-center gap-3 px-4 py-2.5 cursor-pointer hover:bg-zinc-50"
                              >
                                <input
                                  type="checkbox"
                                  checked={!!allowed}
                                  onChange={() => toggleInstrument(activeMarket.id, inst.id)}
                                  className="rounded accent-primary"
                                />
                                <span
                                  className={`text-sm font-medium ${
                                    allowed ? "text-zinc-900" : "text-zinc-400 line-through"
                                  }`}
                                >
                                  {inst.name}
                                </span>
                              </label>
                            );
                          })
                        )}
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-zinc-400">Enable a market to manage its instruments.</p>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="flex gap-3 border-t border-zinc-100 px-6 py-4 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-lg border border-zinc-200 py-2.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || loading}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            Save market access
          </button>
        </div>
      </div>
    </div>
  );
}

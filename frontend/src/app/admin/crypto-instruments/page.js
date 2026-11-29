"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Plus, X, Upload, ImageIcon, Loader2,
  Search, Trash2, ToggleLeft, ToggleRight, Coins, Settings,
} from "lucide-react";
import { getImageUrl } from "@/lib/imageUrl";
import { safeJson } from "@/lib/safeJson";
import { Toast, useToast } from "@/components/Toast";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

function defaultTv(symbol) {
  const sym = String(symbol || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return sym ? `BINANCE:${sym}` : "";
}

function Toggle({ active, onClick, loading }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase transition-colors ${
        active ? "bg-emerald-100 text-emerald-700" : "bg-zinc-100 text-zinc-500"
      } disabled:opacity-50`}
    >
      {loading ? (
        <Loader2 className="size-4 animate-spin" />
      ) : active ? (
        <ToggleRight className="size-4" />
      ) : (
        <ToggleLeft className="size-4" />
      )}
      {active ? "Active" : "Off"}
    </button>
  );
}

function LogoUploader({ value, onChange }) {
  const [preview, setPreview] = useState(value || "");
  const inputRef = useRef();

  useEffect(() => {
    setPreview(value || "");
  }, [value]);

  const pick = (file) => {
    if (!file) return;
    setPreview(URL.createObjectURL(file));
    onChange(file);
  };

  return (
    <div className="flex items-center gap-3">
      <div
        onClick={() => inputRef.current?.click()}
        className="flex size-16 shrink-0 cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 bg-zinc-50 hover:border-primary hover:bg-primary/5 transition-colors overflow-hidden"
      >
        {preview ? (
          <img
            src={preview.startsWith("blob:") ? preview : getImageUrl(preview)}
            alt="logo"
            className="size-full object-contain"
          />
        ) : (
          <ImageIcon className="size-6 text-zinc-300" />
        )}
      </div>
      <div className="flex flex-col gap-1">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
        >
          <Upload className="size-3.5" /> Upload logo
        </button>
        {preview && (
          <button
            type="button"
            onClick={() => { setPreview(""); onChange(null); }}
            className="text-xs text-red-500 hover:underline text-left"
          >
            Remove
          </button>
        )}
        <p className="text-[10px] text-zinc-400">PNG, JPG, SVG · max 4 MB</p>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => pick(e.target.files?.[0])}
      />
    </div>
  );
}

function CryptoModal({ existing, onClose, onSaved }) {
  const isEdit = !!existing;
  const [name, setName] = useState(existing?.name || "");
  const [symbol, setSymbol] = useState(existing?.symbol || "");
  const [tradingviewSymbol, setTradingviewSymbol] = useState(
    existing?.tradingviewSymbol || defaultTv(existing?.symbol)
  );
  const [tvManual, setTvManual] = useState(!!existing?.tradingviewSymbol);
  const [sortOrder, setSortOrder] = useState(String(existing?.sortOrder ?? 0));
  const [lotSize, setLotSize] = useState(String(existing?.lotSize ?? 0.001));
  const [spreadDeviation, setSpreadDeviation] = useState(String(existing?.spreadDeviation ?? existing?.spread_deviation ?? 0));
  const [logoFile, setLogoFile] = useState(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [meta, setMeta] = useState({
    baseAsset: existing?.baseAsset,
    quoteAsset: existing?.quoteAsset,
    pricePrecision: existing?.pricePrecision,
    qtyPrecision: existing?.qtyPrecision,
    minQty: existing?.minQty,
  });

  const lookupSymbol = async () => {
    const sym = symbol.trim();
    if (!sym) {
      setError("Enter a Binance symbol first (e.g. BTCUSDT)");
      return;
    }
    setLookupLoading(true);
    setError("");
    try {
      const res = await fetch(
        `${API_URL}/api/crypto-instruments/binance-lookup?symbol=${encodeURIComponent(sym)}`,
        { headers: { Authorization: `Bearer ${token()}` } }
      );
      const data = await safeJson(res, {});
      if (!res.ok) {
        const fallback = res.status === 404
          ? "Verify API unavailable — restart the backend server"
          : res.status === 401
            ? "Session expired — log in again"
            : "Symbol not found on Binance";
        setError(data?.error || fallback);
        return;
      }
      setSymbol(data.symbol);
      if (!name.trim()) setName(data.baseAsset || data.symbol);
      setTradingviewSymbol(data.tradingviewSymbol || defaultTv(data.symbol));
      setTvManual(false);
      setMeta({
        baseAsset: data.baseAsset,
        quoteAsset: data.quoteAsset,
        pricePrecision: data.pricePrecision,
        qtyPrecision: data.qtyPrecision,
        minQty: data.minQty,
      });
    } catch {
      setError("Binance lookup failed");
    } finally {
      setLookupLoading(false);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) { setError("Display name is required"); return; }
    if (!symbol.trim()) { setError("Binance symbol is required"); return; }

    setSaving(true);
    setError("");
    const form = new FormData();
    form.append("name", name.trim());
    form.append("symbol", symbol.trim().toUpperCase());
    form.append("tradingview_symbol", (tradingviewSymbol || defaultTv(symbol)).trim());
    form.append("sort_order", String(parseInt(sortOrder, 10) || 0));
    form.append("lot_size", String(parseFloat(lotSize) || 0.001));
    form.append("spread_deviation", String(Math.max(0, Number(spreadDeviation) || 0)));
    if (meta.baseAsset) form.append("base_asset", meta.baseAsset);
    if (meta.quoteAsset) form.append("quote_asset", meta.quoteAsset);
    if (meta.pricePrecision != null) form.append("price_precision", String(meta.pricePrecision));
    if (meta.qtyPrecision != null) form.append("qty_precision", String(meta.qtyPrecision));
    if (meta.minQty != null) form.append("min_qty", String(meta.minQty));
    if (logoFile) form.append("logo", logoFile);

    try {
      const url = isEdit
        ? `${API_URL}/api/crypto-instruments/${existing.id}`
        : `${API_URL}/api/crypto-instruments`;
      const method = isEdit ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${token()}` },
        body: form,
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        setError(data?.error || "Save failed");
        return;
      }
      onSaved(data.instrument, isEdit);
    } catch {
      setError("Network error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
      <div className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl bg-white shadow-xl max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 flex items-center justify-between border-b border-zinc-100 bg-white px-5 py-4">
          <h2 className="text-base font-bold text-zinc-900">
            {isEdit ? "Edit cryptocurrency" : "Add cryptocurrency"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div>
            <label className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Logo</label>
            <div className="mt-2">
              <LogoUploader value={existing?.logoUrl} onChange={setLogoFile} />
            </div>
          </div>

          <label className="block">
            <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Display name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Bitcoin"
              className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Binance symbol</span>
            <div className="mt-1 flex gap-2">
              <input
                value={symbol}
                onChange={(e) => {
                  const sym = e.target.value.toUpperCase();
                  setSymbol(sym);
                  if (!tvManual) setTradingviewSymbol(defaultTv(sym));
                }}
                placeholder="BTCUSDT"
                className="flex-1 rounded-lg border border-zinc-200 px-3 py-2.5 text-sm font-mono outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
              />
              <button
                type="button"
                onClick={lookupSymbol}
                disabled={lookupLoading}
                className="shrink-0 flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
              >
                {lookupLoading ? <Loader2 className="size-3.5 animate-spin" /> : <Search className="size-3.5" />}
                Verify
              </button>
            </div>
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">TradingView widget symbol</span>
            <input
              value={tradingviewSymbol}
              onChange={(e) => {
                setTradingviewSymbol(e.target.value);
                setTvManual(true);
              }}
              placeholder="BINANCE:BTCUSDT"
              className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm font-mono outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
            <p className="mt-1 text-[11px] text-zinc-400">Used for the TradingView chart widget on the user side.</p>
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Lot size (base asset per 1 lot)</span>
            <input
              type="number"
              min="0"
              step="any"
              value={lotSize}
              onChange={(e) => setLotSize(e.target.value)}
              placeholder="0.001"
              className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
            <p className="mt-1 text-[11px] text-zinc-400">Qty = lots × lot size. Users can trade fractional lots.</p>
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Spread deviation</span>
            <input
              type="number"
              min="0"
              step="any"
              value={spreadDeviation}
              onChange={(e) => setSpreadDeviation(e.target.value)}
              placeholder="0.10"
              className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
            <p className="mt-1 text-[11px] text-zinc-400">Bid = LTP − spread, Ask = LTP + spread</p>
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Sort order</span>
            <input
              type="number"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
          </label>

          {error && <p className="text-xs text-red-600">{error}</p>}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              {isEdit ? "Save changes" : "Add crypto"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-200 px-4 py-2.5 text-sm font-semibold text-zinc-600 hover:bg-zinc-50"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CryptoInstrumentsPage() {
  const [instruments, setInstruments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [toggling, setToggling] = useState({});
  const [deleting, setDeleting] = useState({});
  const { toast, showToast, clearToast } = useToast();

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/crypto-instruments/all`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        const fallback = res.status === 404
          ? "Crypto API unavailable — restart the backend server"
          : res.status === 401
            ? "Session expired — log in again"
            : "Failed to load crypto instruments";
        showToast("error", data?.error || fallback);
        return;
      }
      setInstruments(data.instruments || []);
    } catch {
      showToast("error", "Network error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSaved = (instrument, isEdit) => {
    setInstruments((prev) =>
      isEdit
        ? prev.map((i) => (i.id === instrument.id ? instrument : i))
        : [...prev, instrument].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    );
    setShowModal(false);
    setEditItem(null);
    showToast("success", isEdit ? "Crypto updated" : "Crypto added");
  };

  const handleToggle = async (id) => {
    setToggling((p) => ({ ...p, [id]: true }));
    try {
      const res = await fetch(`${API_URL}/api/crypto-instruments/${id}/toggle`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await safeJson(res, {});
      if (res.ok) {
        setInstruments((prev) => prev.map((i) => (i.id === id ? data.instrument : i)));
      } else {
        showToast("error", data?.error || "Toggle failed");
      }
    } catch {
      showToast("error", "Network error");
    } finally {
      setToggling((p) => ({ ...p, [id]: false }));
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this cryptocurrency? This cannot be undone.")) return;
    setDeleting((p) => ({ ...p, [id]: true }));
    try {
      const res = await fetch(`${API_URL}/api/crypto-instruments/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        showToast("error", data?.error || "Delete failed");
        return;
      }
      setInstruments((prev) => prev.filter((i) => i.id !== id));
      showToast("success", "Removed");
    } catch {
      showToast("error", "Network error");
    } finally {
      setDeleting((p) => ({ ...p, [id]: false }));
    }
  };

  const filtered = instruments.filter((i) =>
    i.name.toLowerCase().includes(search.toLowerCase()) ||
    i.symbol.toLowerCase().includes(search.toLowerCase()) ||
    (i.tradingviewSymbol || "").toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      <Toast msg={toast} onClear={clearToast} />

      <div className="mb-6 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex-1">
          <h1 className="text-xl font-bold text-zinc-900">Crypto Instruments</h1>
          <p className="text-sm text-zinc-500 mt-0.5">
            {instruments.length} Binance pairs · manage TradingView chart symbols per coin
          </p>
        </div>

        <Link
          href="/admin/settings?tab=binance"
          className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-50"
        >
          <Settings className="size-3.5" />
          Binance settings
        </Link>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-zinc-400" />
          <input
            type="text"
            placeholder="Search name, symbol, TV…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full sm:w-56 rounded-lg border border-zinc-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
          />
        </div>

        <button
          type="button"
          onClick={() => { setEditItem(null); setShowModal(true); }}
          className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 transition-opacity"
        >
          <Plus className="size-4" />
          Add crypto
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-20">
          <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-200 bg-white py-24 text-zinc-400">
          <Coins className="size-12 opacity-20" />
          <p className="mt-3 text-sm font-medium">No crypto instruments found</p>
          <p className="text-xs mt-1">Add BTCUSDT, ETHUSDT, etc. and verify on Binance</p>
        </div>
      ) : (
        <div className="rounded-xl border border-zinc-200 dark:border-border bg-card shadow-sm overflow-hidden">
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200">
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase tracking-wide">#</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase tracking-wide">Instrument</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase tracking-wide">Symbol</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase tracking-wide">TradingView</th>
                  <th className="px-5 py-3 text-center text-xs font-semibold text-zinc-500 uppercase tracking-wide">Status</th>
                  <th className="px-5 py-3 text-center text-xs font-semibold text-zinc-500 uppercase tracking-wide">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filtered.map((inst, idx) => (
                  <tr key={inst.id} className="hover:bg-zinc-50 transition-colors">
                    <td className="px-5 py-3.5 text-xs text-zinc-400">{idx + 1}</td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        {inst.logoUrl ? (
                          <img
                            src={getImageUrl(inst.logoUrl)}
                            alt={inst.name}
                            className="size-9 rounded-lg object-contain border border-zinc-100 bg-zinc-50 p-1"
                          />
                        ) : (
                          <div className="flex size-9 items-center justify-center rounded-lg bg-amber-100 text-amber-700 text-xs font-bold">
                            {inst.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <span className="font-semibold text-zinc-900">{inst.name}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-zinc-500">{inst.symbol}</td>
                    <td className="px-5 py-3.5 font-mono text-xs text-zinc-400 max-w-[200px] truncate">
                      {inst.tradingviewSymbol || "—"}
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <Toggle
                        active={!!inst.isActive}
                        onClick={() => handleToggle(inst.id)}
                        loading={toggling[inst.id]}
                      />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => { setEditItem(inst); setShowModal(true); }}
                          className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 transition-colors"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(inst.id)}
                          disabled={deleting[inst.id]}
                          className="flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-100 transition-colors disabled:opacity-50"
                        >
                          {deleting[inst.id] ? <Loader2 className="size-3 animate-spin" /> : <Trash2 className="size-3" />}
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="md:hidden divide-y divide-zinc-100">
            {filtered.map((inst) => (
              <div key={inst.id} className="flex items-center gap-3 px-4 py-3.5">
                {inst.logoUrl ? (
                  <img
                    src={getImageUrl(inst.logoUrl)}
                    alt={inst.name}
                    className="size-11 rounded-xl object-contain border border-zinc-100 bg-zinc-50 p-1 shrink-0"
                  />
                ) : (
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 text-sm font-bold">
                    {inst.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-zinc-900 truncate">{inst.name}</p>
                  <p className="text-xs font-mono text-zinc-400 mt-0.5">{inst.symbol}</p>
                  <p className="text-[10px] font-mono text-zinc-400 truncate">{inst.tradingviewSymbol}</p>
                </div>
                <div className="flex flex-col items-end gap-2 shrink-0">
                  <Toggle
                    active={!!inst.isActive}
                    onClick={() => handleToggle(inst.id)}
                    loading={toggling[inst.id]}
                  />
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => { setEditItem(inst); setShowModal(true); }}
                      className="rounded-lg border border-zinc-200 px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-50"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(inst.id)}
                      disabled={deleting[inst.id]}
                      className="rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-600 hover:bg-red-100 disabled:opacity-50"
                    >
                      {deleting[inst.id] ? "…" : "Del"}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {showModal && (
        <CryptoModal
          existing={editItem}
          onClose={() => { setShowModal(false); setEditItem(null); }}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
}

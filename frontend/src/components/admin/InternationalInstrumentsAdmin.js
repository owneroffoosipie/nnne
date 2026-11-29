"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Plus, X, Upload, ImageIcon, Loader2,
  Trash2, ToggleLeft, ToggleRight, Settings, Search, Pencil,
} from "lucide-react";
import { getImageUrl } from "@/lib/imageUrl";
import { safeJson } from "@/lib/safeJson";
import { Toast, useToast } from "@/components/Toast";
import { formatInstrumentHours } from "@/lib/marketStatusClient";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

const API_SLUG = {
  forex: "forex",
  comex: "comex",
  indices: "indices",
  stocks: "us-stocks",
};

function instrumentsApiBase(market) {
  const slug = API_SLUG[market] || market;
  return `${API_URL}/api/${slug}-instruments`;
}

const MARKET_LABELS = {
  forex: "Forex",
  comex: "COMEX",
  indices: "Indices",
  stocks: "US Stocks",
};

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
      {loading ? <Loader2 className="size-4 animate-spin" /> : active ? <ToggleRight className="size-4" /> : <ToggleLeft className="size-4" />}
      {active ? "Active" : "Off"}
    </button>
  );
}

function LogoUploader({ value, onChange }) {
  const [preview, setPreview] = useState(value || "");
  const inputRef = useRef();

  useEffect(() => { setPreview(value || ""); }, [value]);

  return (
    <div className="flex items-center gap-3">
      <div
        onClick={() => inputRef.current?.click()}
        className="flex size-16 shrink-0 cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 bg-zinc-50 hover:border-primary hover:bg-primary/5 transition-colors overflow-hidden"
      >
        {preview ? (
          <img src={preview.startsWith("blob:") ? preview : getImageUrl(preview)} alt="logo" className="size-full object-contain" />
        ) : (
          <ImageIcon className="size-6 text-zinc-300" />
        )}
      </div>
      <div className="flex flex-col gap-1">
        <button type="button" onClick={() => inputRef.current?.click()}
          className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50">
          <Upload className="size-3.5" /> Upload logo
        </button>
        {preview && (
          <button type="button" onClick={() => { setPreview(""); onChange(null); }}
            className="text-xs text-red-500 hover:underline text-left">Remove</button>
        )}
      </div>
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={(e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setPreview(URL.createObjectURL(file));
        onChange(file);
      }} />
    </div>
  );
}

function InstrumentModal({ market, existing, onClose, onSaved, defaultTv }) {
  const isEdit = !!existing;
  const [name, setName] = useState(existing?.name || "");
  const [symbol, setSymbol] = useState(existing?.symbol || "");
  const [tradingviewSymbol, setTradingviewSymbol] = useState(existing?.tradingviewSymbol || defaultTv(existing?.symbol));
  const [sortOrder, setSortOrder] = useState(String(existing?.sortOrder ?? 0));
  const [lotSize, setLotSize] = useState(String(existing?.lotSize ?? (market === "forex" ? 1000 : 1)));
  const [minLots, setMinLots] = useState(String(existing?.minLots ?? 1));
  const [spreadDeviation, setSpreadDeviation] = useState(String(existing?.spreadDeviation ?? existing?.spread_deviation ?? (market === "stocks" ? 0.5 : 0)));
  const [pricePrecision, setPricePrecision] = useState(String(existing?.pricePrecision ?? (market === "forex" ? 5 : 2)));
  const [useCustomHours, setUseCustomHours] = useState(!!existing?.useCustomHours);
  const [marketStart, setMarketStart] = useState(String(existing?.marketStart || "").slice(0, 5));
  const [marketEnd, setMarketEnd] = useState(String(existing?.marketEnd || "").slice(0, 5));
  const [newTradeCutoff, setNewTradeCutoff] = useState(String(existing?.newTradeCutoff || "").slice(0, 5));
  const [logoFile, setLogoFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    if (!name.trim()) { setError("Name is required"); return; }
    if (!symbol.trim()) { setError("Symbol is required"); return; }
    if (useCustomHours && (!marketStart.trim() || !marketEnd.trim())) {
      setError("Custom hours require start and end times (IST)");
      return;
    }
    setSaving(true);
    setError("");
    const fd = new FormData();
    fd.append("name", name.trim());
    fd.append("symbol", symbol.trim());
    fd.append("tradingview_symbol", tradingviewSymbol.trim() || defaultTv(symbol));
    fd.append("sort_order", sortOrder);
    fd.append("lot_size", lotSize);
    fd.append("min_lots", minLots);
    fd.append("spread_deviation", String(Math.max(0, Number(spreadDeviation) || 0)));
    fd.append("price_precision", pricePrecision);
    fd.append("use_custom_hours", useCustomHours ? "1" : "0");
    if (useCustomHours) {
      fd.append("market_start", marketStart.trim());
      fd.append("market_end", marketEnd.trim());
      if (newTradeCutoff.trim()) fd.append("new_trade_cutoff", newTradeCutoff.trim());
    }
    if (logoFile) fd.append("logo", logoFile);

    try {
      const url = isEdit
        ? `${instrumentsApiBase(market)}/${existing.id}`
        : instrumentsApiBase(market);
      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: { Authorization: `Bearer ${token()}` },
        body: fd,
      });
      const data = await safeJson(res, {});
      if (!res.ok) { setError(data?.error || "Save failed"); return; }
      onSaved(data.instrument);
      onClose();
    } catch {
      setError("Network error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
      <div className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl bg-white dark:bg-card border border-zinc-200 dark:border-border shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-zinc-100 dark:border-border px-5 py-4">
          <h2 className="text-base font-bold">{isEdit ? "Edit" : "Add"} {MARKET_LABELS[market] || market} instrument</h2>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-zinc-600"><X className="size-5" /></button>
        </div>
        <div className="space-y-4 p-5">
          <div>
            <label className="text-xs font-semibold text-zinc-500 uppercase">Logo</label>
            <div className="mt-1"><LogoUploader value={existing?.logoUrl} onChange={setLogoFile} /></div>
          </div>
          <div>
            <label className="text-xs font-semibold text-zinc-500 uppercase">Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Euro / US Dollar"
              className="mt-1 w-full rounded-lg border border-zinc-200 dark:border-border px-3 py-2.5 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold text-zinc-500 uppercase">LSE symbol</label>
            <input value={symbol} onChange={(e) => {
              setSymbol(e.target.value);
              if (!tradingviewSymbol.trim()) setTradingviewSymbol(defaultTv(e.target.value));
            }} placeholder="EUR/USD"
              className="mt-1 w-full rounded-lg border border-zinc-200 dark:border-border px-3 py-2.5 text-sm font-mono" />
          </div>
          <div>
            <label className="text-xs font-semibold text-zinc-500 uppercase">TradingView symbol</label>
            <input value={tradingviewSymbol} onChange={(e) => setTradingviewSymbol(e.target.value)} placeholder="FX:EURUSD"
              className="mt-1 w-full rounded-lg border border-zinc-200 dark:border-border px-3 py-2.5 text-sm font-mono" />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div>
              <label className="text-xs font-semibold text-zinc-500 uppercase">Lot size</label>
              <input type="number" step="any" value={lotSize} onChange={(e) => setLotSize(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-200 dark:border-border px-3 py-2.5 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-zinc-500 uppercase">Min lots</label>
              <input type="number" step="any" min="0.01" value={minLots} onChange={(e) => setMinLots(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-200 dark:border-border px-3 py-2.5 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-zinc-500 uppercase">Spread</label>
              <input type="number" step="any" min="0" value={spreadDeviation} onChange={(e) => setSpreadDeviation(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-200 dark:border-border px-3 py-2.5 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-zinc-500 uppercase">Decimals</label>
              <input type="number" value={pricePrecision} onChange={(e) => setPricePrecision(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-200 dark:border-border px-3 py-2.5 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-zinc-500 uppercase">Sort</label>
              <input type="number" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-200 dark:border-border px-3 py-2.5 text-sm" />
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200 p-4 dark:border-border">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-zinc-700 dark:text-foreground">
              <input
                type="checkbox"
                checked={useCustomHours}
                onChange={(e) => setUseCustomHours(e.target.checked)}
                className="size-4 rounded border-zinc-300"
              />
              Custom trading hours (IST)
            </label>
            <p className="mt-1 text-xs text-zinc-500">
              Override segment default hours for this instrument only (e.g. Nikkei vs US indices).
            </p>
            {useCustomHours && (
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <label className="text-xs font-semibold text-zinc-500 uppercase">Start</label>
                  <input type="time" value={marketStart} onChange={(e) => setMarketStart(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-200 dark:border-border px-3 py-2.5 text-sm" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-zinc-500 uppercase">End</label>
                  <input type="time" value={marketEnd} onChange={(e) => setMarketEnd(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-200 dark:border-border px-3 py-2.5 text-sm" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-zinc-500 uppercase">New trade cutoff</label>
                  <input type="time" value={newTradeCutoff} onChange={(e) => setNewTradeCutoff(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-200 dark:border-border px-3 py-2.5 text-sm" />
                </div>
              </div>
            )}
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button type="button" onClick={save} disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-white disabled:opacity-60">
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {saving ? "Saving…" : isEdit ? "Update" : "Create"}
          </button>
        </div>
      </div>
    </div>
  );
}

function matchesSearch(inst, query) {
  if (!query) return true;
  const q = query.trim().toLowerCase();
  const hay = [inst.name, inst.symbol, inst.tradingviewSymbol].filter(Boolean).join(" ").toLowerCase();
  return hay.includes(q);
}

function InstrumentCard({ inst, Icon, toggling, onToggle, onEdit, onRemove }) {
  return (
    <div className={`flex flex-col rounded-xl border bg-card p-3 shadow-sm transition-colors ${
      inst.isActive ? "border-zinc-200 dark:border-border" : "border-zinc-200/80 opacity-75 dark:border-border"
    }`}>
      <div className="flex items-start gap-2.5">
        {inst.logoUrl ? (
          <img src={getImageUrl(inst.logoUrl)} alt="" className="size-10 shrink-0 rounded-lg object-contain bg-zinc-50 dark:bg-zinc-900" />
        ) : (
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
            <Icon className="size-5 text-primary" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-zinc-900 dark:text-foreground" title={inst.name}>{inst.name}</p>
          <p className="truncate font-mono text-[11px] text-zinc-500" title={inst.symbol}>{inst.symbol}</p>
        </div>
        <Toggle active={inst.isActive} loading={toggling === inst.id} onClick={() => onToggle(inst.id)} />
      </div>
      <p className="mt-2 truncate font-mono text-[10px] text-zinc-400" title={inst.tradingviewSymbol}>
        TV: {inst.tradingviewSymbol || "—"}
      </p>
      <p className="text-[10px] text-zinc-400">Lot {inst.lotSize} · #{inst.sortOrder}</p>
      {formatInstrumentHours(inst) && (
        <p className="text-[10px] font-medium text-blue-600 dark:text-blue-400">{formatInstrumentHours(inst)}</p>
      )}
      <div className="mt-2 flex items-center gap-1 border-t border-zinc-100 pt-2 dark:border-border">
        <button
          type="button"
          onClick={() => onEdit(inst)}
          className="flex flex-1 items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-semibold text-primary hover:bg-primary/5"
        >
          <Pencil className="size-3" /> Edit
        </button>
        <button
          type="button"
          onClick={() => onRemove(inst.id)}
          className="flex size-8 items-center justify-center rounded-md text-zinc-400 hover:bg-red-50 hover:text-red-600"
          title="Delete"
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>
    </div>
  );
}

export default function InternationalInstrumentsAdmin({
  market,
  title,
  subtitle,
  settingsHref,
  defaultTv,
  Icon,
}) {
  const { toast, showToast, clearToast } = useToast();
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [toggling, setToggling] = useState(null);
  const [search, setSearch] = useState("");

  const filteredList = useMemo(
    () => list.filter((inst) => matchesSearch(inst, search)),
    [list, search]
  );

  const load = () => {
    setLoading(true);
    fetch(`${instrumentsApiBase(market)}/all`, { headers: { Authorization: `Bearer ${token()}` } })
      .then((r) => safeJson(r, {}))
      .then((d) => setList(d.instruments || []))
      .catch(() => showToast("error", "Failed to load instruments"))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [market]);

  const toggle = async (id) => {
    setToggling(id);
    try {
      const res = await fetch(`${instrumentsApiBase(market)}/${id}/toggle`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await safeJson(res, {});
      if (!res.ok) { showToast("error", data?.error || "Toggle failed"); return; }
      setList((prev) => prev.map((i) => (i.id === id ? data.instrument : i)));
    } finally {
      setToggling(null);
    }
  };

  const remove = async (id) => {
    if (!confirm("Delete this instrument?")) return;
    const res = await fetch(`${instrumentsApiBase(market)}/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token()}` },
    });
    if (!res.ok) { showToast("error", "Delete failed"); return; }
    setList((prev) => prev.filter((i) => i.id !== id));
    showToast("success", "Deleted");
  };

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-8">
      <Toast msg={toast} onClear={clearToast} />
      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-xl font-bold text-zinc-900 dark:text-foreground">
            <Icon className="size-6 shrink-0 text-primary" /> {title}
          </h1>
          <p className="mt-1 text-sm text-zinc-500">{subtitle}</p>
          {!loading && list.length > 0 && (
            <p className="mt-1 text-xs text-zinc-400">
              {search.trim()
                ? `${filteredList.length} of ${list.length} instruments`
                : `${list.length} instruments`}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Link href={settingsHref}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-50 dark:border-border">
            <Settings className="size-4" /> Settings
          </Link>
          <button type="button" onClick={() => setModal({})}
            className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">
            <Plus className="size-4" /> Add
          </button>
        </div>
      </div>

      {!loading && list.length > 0 && (
        <div className="relative mb-5 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, symbol, or TradingView…"
            className="w-full rounded-xl border border-zinc-200 bg-white py-2.5 pl-10 pr-9 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 dark:border-border dark:bg-zinc-900/80"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
              aria-label="Clear search"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-20"><Loader2 className="size-8 animate-spin text-primary" /></div>
      ) : list.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 p-12 text-center text-zinc-500">
          No instruments yet. Add your top pairs/contracts above.
        </div>
      ) : filteredList.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 p-12 text-center text-zinc-500">
          No instruments match &ldquo;{search}&rdquo;
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredList.map((inst) => (
            <InstrumentCard
              key={inst.id}
              inst={inst}
              Icon={Icon}
              toggling={toggling}
              onToggle={toggle}
              onEdit={setModal}
              onRemove={remove}
            />
          ))}
        </div>
      )}

      {modal && (
        <InstrumentModal
          market={market}
          existing={modal.id ? modal : null}
          defaultTv={defaultTv}
          onClose={() => setModal(null)}
          onSaved={(inst) => {
            setList((prev) => {
              const idx = prev.findIndex((i) => i.id === inst.id);
              if (idx >= 0) { const next = [...prev]; next[idx] = inst; return next; }
              return [...prev, inst].sort((a, b) => a.sortOrder - b.sortOrder);
            });
            showToast("success", "Saved");
          }}
        />
      )}
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import {
  Plus, X, Upload, ImageIcon, Loader2,
  Search, Trash2, ToggleLeft, ToggleRight,
} from "lucide-react";
import { getImageUrl } from "@/lib/imageUrl";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

/* ─── Image Uploader (inline) ────────────────────────────── */
function LogoUploader({ value, onChange }) {
  const [preview, setPreview] = useState(value || "");
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef();

  const pick = (file) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    onChange(file); // pass File object up
  };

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
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
        >
          <Upload className="size-3.5" /> Upload logo
        </button>
        {preview && (
          <button type="button" onClick={() => { setPreview(""); onChange(null); }}
            className="text-xs text-red-500 hover:underline text-left">Remove</button>
        )}
        <p className="text-[10px] text-zinc-400">PNG, JPG, SVG · max 4 MB</p>
      </div>
      <input ref={inputRef} type="file" accept="image/*" className="hidden"
        onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}

/* ─── Add / Edit Modal ────────────────────────────────────── */
function InstrumentModal({ onClose, onSaved, existing }) {
  const [name,   setName]   = useState(existing?.name || "");
  const [token_val, setToken] = useState(existing?.instrument_token || "");
  const [minQty, setMinQty] = useState(String(existing?.minQty ?? existing?.min_qty ?? 1));
  const [spreadDeviation, setSpreadDeviation] = useState(String(existing?.spreadDeviation ?? existing?.spread_deviation ?? 0.5));
  const [logoFile, setLogoFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error,  setError]  = useState("");

  const isEdit = !!existing;

  const handleSave = async () => {
    if (!name.trim()) { setError("Name is required"); return; }
    if (!token_val.trim()) { setError("Instrument token is required"); return; }

    setSaving(true); setError("");
    const form = new FormData();
    form.append("name", name.trim());
    form.append("instrument_token", token_val.trim());
    form.append("min_qty", String(Math.max(1, parseInt(minQty, 10) || 1)));
    form.append("spread_deviation", String(Math.max(0, Number(spreadDeviation) || 0)));
    if (logoFile) form.append("logo", logoFile);

    try {
      const url    = isEdit ? `${API_URL}/api/instruments/${existing.id}` : `${API_URL}/api/instruments`;
      const method = isEdit ? "PATCH" : "POST";
      const res    = await fetch(url, { method, headers: { Authorization: `Bearer ${token()}` }, body: form });
      const data   = await res.json();
      if (!res.ok) { setError(data.error || "Save failed"); return; }
      onSaved(data.instrument, isEdit);
    } catch { setError("Network error"); }
    finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-100 px-6 py-4">
          <h2 className="text-base font-bold text-zinc-900">
            {isEdit ? "Edit instrument" : "Add stock / instrument"}
          </h2>
          <button onClick={onClose}
            className="flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600">
            <X className="size-5" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          {/* Logo */}
          <div>
            <p className="mb-2 text-xs font-semibold text-zinc-500 uppercase tracking-wide">Logo <span className="font-normal text-zinc-400">(optional)</span></p>
            <LogoUploader value={existing?.logo_url || ""} onChange={setLogoFile} />
          </div>

          {/* Name */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">
              Stock / Instrument name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. NIFTY 50, RELIANCE, GOLD"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
          </div>

          {/* Instrument Token */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">
              Instrument token <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={token_val}
              onChange={(e) => setToken(e.target.value)}
              placeholder="e.g. 256265"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm font-mono outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
            <p className="mt-1 text-xs text-zinc-400">
              Find this on <span className="font-medium">Kite Connect</span> instruments list
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">
              Minimum buy quantity
            </label>
            <input
              type="number"
              min="1"
              step="1"
              value={minQty}
              onChange={(e) => setMinQty(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
            <p className="mt-1 text-xs text-zinc-400">Minimum shares per buy order (default 1)</p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">
              Spread deviation
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={spreadDeviation}
              onChange={(e) => setSpreadDeviation(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
            <p className="mt-1 text-xs text-zinc-400">Bid = LTP − spread, Ask = LTP + spread (e.g. 0.10)</p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-zinc-100 px-6 py-4">
          <button onClick={onClose}
            className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-50">
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving}
            className="flex items-center gap-2 rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {saving ? "Saving…" : isEdit ? "Update" : "Add instrument"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Toggle switch ───────────────────────────────────────── */
function Toggle({ active, onClick, loading }) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      title={active ? "Click to deactivate" : "Click to activate"}
      className={`relative flex items-center gap-2 rounded-full px-2 py-1 text-xs font-semibold transition-colors ${
        active ? "bg-emerald-100 text-emerald-700" : "bg-zinc-100 text-zinc-500"
      } ${loading ? "opacity-50 pointer-events-none" : ""}`}
    >
      {active
        ? <ToggleRight className="size-5 text-emerald-600" />
        : <ToggleLeft  className="size-5 text-zinc-400"    />}
      {active ? "Active" : "Inactive"}
    </button>
  );
}

/* ─── Main Page ───────────────────────────────────────────── */
export default function InstrumentsPage() {
  const [instruments, setInstruments] = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [search,   setSearch]   = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editItem,  setEditItem]  = useState(null);
  const [toggling,  setToggling]  = useState({});
  const [deleting,  setDeleting]  = useState({});

  const load = async () => {
    setLoading(true);
    try {
      const res  = await fetch(`${API_URL}/api/instruments`);
      const data = await res.json();
      setInstruments(data.instruments || []);
    } catch {}
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const handleSaved = (instrument, isEdit) => {
    setInstruments((prev) =>
      isEdit
        ? prev.map((i) => (i.id === instrument.id ? instrument : i))
        : [instrument, ...prev]
    );
    setShowModal(false);
    setEditItem(null);
  };

  const handleToggle = async (id) => {
    setToggling((p) => ({ ...p, [id]: true }));
    try {
      const res  = await fetch(`${API_URL}/api/instruments/${id}/toggle`, {
        method: "PATCH", headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await res.json();
      if (res.ok) setInstruments((prev) => prev.map((i) => (i.id === id ? data.instrument : i)));
    } catch {}
    setToggling((p) => ({ ...p, [id]: false }));
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this instrument? This cannot be undone.")) return;
    setDeleting((p) => ({ ...p, [id]: true }));
    try {
      await fetch(`${API_URL}/api/instruments/${id}`, {
        method: "DELETE", headers: { Authorization: `Bearer ${token()}` },
      });
      setInstruments((prev) => prev.filter((i) => i.id !== id));
    } catch {}
    setDeleting((p) => ({ ...p, [id]: false }));
  };

  const filtered = instruments.filter((i) =>
    i.name.toLowerCase().includes(search.toLowerCase()) ||
    String(i.instrument_token).includes(search)
  );

  return (
    <div>
      {/* Page header */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex-1">
          <h1 className="text-xl font-bold text-zinc-900">Instruments</h1>
          <p className="text-sm text-zinc-500 mt-0.5">{instruments.length} stocks / instruments</p>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-zinc-400" />
          <input
            type="text"
            placeholder="Search name or token…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full sm:w-56 rounded-lg border border-zinc-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
          />
        </div>

        {/* Add button */}
        <button
          onClick={() => { setEditItem(null); setShowModal(true); }}
          className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 transition-opacity"
        >
          <Plus className="size-4" />
          Add stock
        </button>
      </div>

      {/* Instrument list */}
      {loading ? (
        <div className="flex justify-center py-20">
          <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-200 bg-white py-24 text-zinc-400">
          <CandlestickChartIcon />
          <p className="mt-3 text-sm font-medium">No instruments found</p>
          <p className="text-xs mt-1">Click "Add stock" to add your first instrument</p>
        </div>
      ) : (
        <div className="rounded-xl border border-zinc-200 dark:border-border bg-card shadow-sm overflow-hidden">
          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200">
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase tracking-wide">#</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase tracking-wide">Instrument</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase tracking-wide">Token</th>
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
                        {inst.logo_url ? (
                          <img src={getImageUrl(inst.logo_url)} alt={inst.name}
                            className="size-9 rounded-lg object-contain border border-zinc-100 bg-zinc-50 p-1" />
                        ) : (
                          <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary text-xs font-bold">
                            {inst.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <span className="font-semibold text-zinc-900">{inst.name}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-zinc-500">{inst.instrument_token}</td>
                    <td className="px-5 py-3.5 text-center">
                      <Toggle active={!!inst.is_active} onClick={() => handleToggle(inst.id)} loading={toggling[inst.id]} />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          onClick={() => { setEditItem(inst); setShowModal(true); }}
                          className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 transition-colors"
                        >
                          Edit
                        </button>
                        <button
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

          {/* Mobile cards */}
          <div className="md:hidden divide-y divide-zinc-100">
            {filtered.map((inst) => (
              <div key={inst.id} className="flex items-center gap-3 px-4 py-3.5">
                {inst.logo_url ? (
                  <img src={getImageUrl(inst.logo_url)} alt={inst.name}
                    className="size-11 rounded-xl object-contain border border-zinc-100 bg-zinc-50 p-1 shrink-0" />
                ) : (
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary text-sm font-bold">
                    {inst.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-zinc-900 truncate">{inst.name}</p>
                  <p className="text-xs font-mono text-zinc-400 mt-0.5">{inst.instrument_token}</p>
                </div>
                <div className="flex flex-col items-end gap-2 shrink-0">
                  <Toggle active={!!inst.is_active} onClick={() => handleToggle(inst.id)} loading={toggling[inst.id]} />
                  <div className="flex gap-1.5">
                    <button onClick={() => { setEditItem(inst); setShowModal(true); }}
                      className="rounded-lg border border-zinc-200 px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-50">Edit</button>
                    <button onClick={() => handleDelete(inst.id)} disabled={deleting[inst.id]}
                      className="rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-600 hover:bg-red-100 disabled:opacity-50">
                      {deleting[inst.id] ? "…" : "Del"}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <InstrumentModal
          existing={editItem}
          onClose={() => { setShowModal(false); setEditItem(null); }}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
}

function CandlestickChartIcon() {
  return (
    <svg className="size-12 opacity-20" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round"
        d="M3 3v18h18M7 16v-4M7 8V6m10 10v-2m0-6V6M12 14V9m0-3V4M5 16h4M5 8h4m8 6h2m-2-8h2M10 9h4m-4 5h4" />
    </svg>
  );
}

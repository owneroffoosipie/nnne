"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft, Plus, Trash2, Loader2, Zap, Hash, FileJson, RefreshCw,
} from "lucide-react";
const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

export default function ManageStrikesPage() {
  const params = useParams();
  const router = useRouter();
  const instrumentId = params?.instrumentId;
  const [instrument, setInstrument] = useState(null);
  const [expires, setExpires] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeExpireId, setActiveExpireId] = useState(null);

  useEffect(() => {
    if (!instrumentId) return;
    (async () => {
      setLoading(true);
      try {
        const res = await fetch(`${API_BASE}/api/option-instruments`);
        const data = await res.json();
        const inst = data.instruments?.find((i) => String(i.id) === String(instrumentId));
        if (!inst) {
          router.replace("/admin/option-instruments");
          return;
        }
        setInstrument(inst);
        setExpires(inst.expires || []);
        if (inst.expires?.length) setActiveExpireId(inst.expires[0].id);
      } catch {
        router.replace("/admin/option-instruments");
      } finally {
        setLoading(false);
      }
    })();
  }, [instrumentId, router]);

  if (loading || !instrument) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center gap-3">
        <Link href="/admin/option-instruments" className="flex items-center gap-2 text-sm font-medium text-zinc-600 hover:text-zinc-900 self-start shrink-0">
          <ArrowLeft className="size-4" /> Back
        </Link>
        <div className="flex-1 min-w-0">
          <h1 className="text-lg sm:text-xl font-bold text-zinc-900 break-words">Manage strikes — {instrument.name}</h1>
          <p className="text-sm text-zinc-500 mt-0.5">Add strikes per expiry. CE/PE tokens can be filled later.</p>
        </div>
      </div>

      {expires.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-zinc-200 bg-white py-16 text-center text-zinc-500">
          <p className="font-medium">No expiry dates yet</p>
          <p className="text-sm mt-1">Add expiry dates first from the Option Instruments page.</p>
          <Link href="/admin/option-instruments" className="mt-4 inline-block rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
            Go to Option Instruments
          </Link>
        </div>
      ) : (
        <div>
          {/* Expiry tabs */}
          <div className="flex gap-1 border-b border-zinc-200 mb-6 overflow-x-auto">
            {expires.map((e) => (
              <button
                key={e.id}
                onClick={() => setActiveExpireId(e.id)}
                className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                  activeExpireId === e.id
                    ? "border-b-2 border-primary text-primary"
                    : "text-zinc-500 hover:text-zinc-800"
                }`}
              >
                {e.expiryDate}
              </button>
            ))}
          </div>

          {activeExpireId && (
            <StrikesTab
              instrumentId={instrumentId}
              expireId={activeExpireId}
              expiryDate={expires.find((e) => e.id === activeExpireId)?.expiryDate}
            />
          )}
        </div>
      )}
    </div>
  );
}

function StrikeRow({ strike, onSaveToken, onDelete, saving, deleting, variant = "row" }) {
  const [ceVal, setCeVal] = useState(strike.ceToken ?? "");
  const [peVal, setPeVal] = useState(strike.peToken ?? "");
  useEffect(() => {
    setCeVal(strike.ceToken ?? "");
    setPeVal(strike.peToken ?? "");
  }, [strike.ceToken, strike.peToken]);

  const blurCe = () => {
    const v = String(ceVal).trim();
    if (v !== String(strike.ceToken ?? "")) onSaveToken(strike.id, "ce", v || null);
  };
  const blurPe = () => {
    const v = String(peVal).trim();
    if (v !== String(strike.peToken ?? "")) onSaveToken(strike.id, "pe", v || null);
  };

  if (variant === "card") {
    return (
      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <p className="font-mono font-bold text-zinc-900">{Number(strike.strikePrice).toLocaleString()}</p>
          <button onClick={() => onDelete(strike.id)} disabled={deleting} className="rounded p-1.5 text-red-500 hover:bg-red-50 disabled:opacity-50">
            {deleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
          </button>
        </div>
        <label className="block text-xs text-zinc-500">CE token
          <input type="text" value={ceVal} onChange={(e) => setCeVal(e.target.value)} onBlur={blurCe} placeholder="CE token"
            className="mt-1 w-full rounded border border-zinc-200 px-2 py-2 text-sm font-mono outline-none focus:border-primary" />
        </label>
        <label className="block text-xs text-zinc-500">PE token
          <input type="text" value={peVal} onChange={(e) => setPeVal(e.target.value)} onBlur={blurPe} placeholder="PE token"
            className="mt-1 w-full rounded border border-zinc-200 px-2 py-2 text-sm font-mono outline-none focus:border-primary" />
        </label>
      </div>
    );
  }

  return (
    <tr className="hover:bg-zinc-50">
      <td className="px-5 py-2.5 font-mono font-semibold text-zinc-900 w-28">{Number(strike.strikePrice).toLocaleString()}</td>
      <td className="px-5 py-2">
        <input
          type="text"
          value={ceVal}
          onChange={(e) => setCeVal(e.target.value)}
          onBlur={blurCe}
          onKeyDown={(e) => e.key === "Enter" && blurCe()}
          placeholder="CE token"
          className="w-full min-w-0 sm:w-28 rounded border border-zinc-200 px-2 py-1.5 text-sm font-mono outline-none focus:border-primary"
        />
      </td>
      <td className="px-5 py-2">
        <input
          type="text"
          value={peVal}
          onChange={(e) => setPeVal(e.target.value)}
          onBlur={blurPe}
          onKeyDown={(e) => e.key === "Enter" && blurPe()}
          placeholder="PE token"
          className="w-full min-w-0 sm:w-28 rounded border border-zinc-200 px-2 py-1.5 text-sm font-mono outline-none focus:border-primary"
        />
      </td>
      <td className="px-5 py-2 w-12">
        <button
          onClick={() => onDelete(strike.id)}
          disabled={deleting}
          className="rounded p-1.5 text-red-500 hover:bg-red-50 disabled:opacity-50"
        >
          {deleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
        </button>
      </td>
    </tr>
  );
}

function StrikesTab({ instrumentId, expireId, expiryDate }) {
  const [strikes, setStrikes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [startPrice, setStartPrice] = useState("");
  const [endPrice, setEndPrice] = useState("");
  const [step, setStep] = useState("");
  const [manualPrice, setManualPrice] = useState("");
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState({});
  const [saving, setSaving] = useState({});
  const [importJson, setImportJson] = useState("");
  const [importing, setImporting] = useState(false);
  const [deletingEmpty, setDeletingEmpty] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/option-instruments/${instrumentId}/strikes?expireId=${expireId}`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await res.json();
      setStrikes(data.strikes || []);
    } catch {
      setStrikes([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [instrumentId, expireId]);

  const handleBulkGenerate = async () => {
    const start = parseFloat(startPrice);
    const end = parseFloat(endPrice);
    const stepVal = parseFloat(step);
    if (isNaN(start) || isNaN(end) || isNaN(stepVal) || stepVal <= 0 || start > end) {
      alert("Enter valid start price, end price, and step (e.g. 50 or 100)");
      return;
    }
    setAdding(true);
    try {
      const res = await fetch(`${API_BASE}/api/option-instruments/${instrumentId}/strikes`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ expireId, startPrice: start, endPrice: end, step: stepVal }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Failed to generate");
        return;
      }
      setStrikes(data.strikes || []);
      setStartPrice("");
      setEndPrice("");
      setStep("");
    } catch {
      alert("Network error");
    } finally {
      setAdding(false);
    }
  };

  const handleAddManual = async () => {
    const price = parseFloat(manualPrice);
    if (isNaN(price) || price <= 0) {
      alert("Enter a valid strike price");
      return;
    }
    setAdding(true);
    try {
      const res = await fetch(`${API_BASE}/api/option-instruments/${instrumentId}/strikes`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ expireId, strikePrice: price }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Failed to add");
        return;
      }
      setStrikes(data.strikes || []);
      setManualPrice("");
    } catch {
      alert("Network error");
    } finally {
      setAdding(false);
    }
  };

  const handleDelete = async (strikeId) => {
    if (!confirm("Delete this strike?")) return;
    setDeleting((p) => ({ ...p, [strikeId]: true }));
    try {
      const res = await fetch(`${API_BASE}/api/option-instruments/${instrumentId}/strikes/${strikeId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token()}` },
      });
      if (res.ok) setStrikes((prev) => prev.filter((s) => s.id !== strikeId));
    } catch {}
    setDeleting((p) => ({ ...p, [strikeId]: false }));
  };

  const handleSaveToken = async (strikeId, field, value) => {
    setSaving((p) => ({ ...p, [strikeId]: true }));
    try {
      const body = field === "ce" ? { ceToken: value || null } : { peToken: value || null };
      const res = await fetch(`${API_BASE}/api/option-instruments/${instrumentId}/strikes/${strikeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.ok && data.strike) setStrikes((prev) => prev.map((s) => (s.id === strikeId ? data.strike : s)));
    } catch {}
    setSaving((p) => ({ ...p, [strikeId]: false }));
  };

  const handleImportJson = async () => {
    let tokens;
    try {
      tokens = JSON.parse(importJson);
      if (!Array.isArray(tokens)) throw new Error("Must be an array");
    } catch (e) {
      alert("Invalid JSON. Expected array of { strike, instrument_token, type }");
      return;
    }
    setImporting(true);
    try {
      const res = await fetch(`${API_BASE}/api/option-instruments/${instrumentId}/strikes/import-tokens`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ expireId, tokens }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Import failed");
        return;
      }
      setStrikes(data.strikes || []);
      setImportJson("");
    } catch {
      alert("Network error");
    } finally {
      setImporting(false);
    }
  };

  const emptyTokenStrikes = strikes.filter((s) => !(s.ceToken || "").trim() && !(s.peToken || "").trim());

  const handleSyncTokens = async () => {
    setSyncing(true);
    try {
      const res = await fetch(`${API_BASE}/api/option-instruments/${instrumentId}/strikes/sync-tokens`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ expireId }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Sync failed");
        return;
      }
      setStrikes(data.strikes || []);
      if (data.updated != null) alert(`Synced ${data.updated} strike(s) from Kite instruments${data.fromCache ? " (cached)" : ""}.`);
    } catch {
      alert("Network error");
    } finally {
      setSyncing(false);
    }
  };

  const handleDeleteEmptyStrikes = async () => {
    if (emptyTokenStrikes.length === 0) return;
    if (!confirm(`Delete ${emptyTokenStrikes.length} strike(s) with no CE/PE tokens?`)) return;
    setDeletingEmpty(true);
    try {
      await Promise.all(
        emptyTokenStrikes.map((s) =>
          fetch(`${API_BASE}/api/option-instruments/${instrumentId}/strikes/${s.id}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token()}` },
          })
        )
      );
      await load();
    } finally {
      setDeletingEmpty(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Bulk generate + Add manual — single row on desktop */}
      <div className="rounded-xl border border-zinc-200 dark:border-border bg-card p-5">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:gap-8">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex items-center gap-2 mb-1 md:mb-0">
              <Zap className="size-4 text-primary" />
              <span className="font-semibold text-zinc-900 text-sm">Bulk generate</span>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1">Start</label>
                <input
                  type="number"
                  value={startPrice}
                  onChange={(e) => setStartPrice(e.target.value)}
                  onWheel={(e) => e.target.blur()}
                  placeholder="25000"
                  className="w-full min-w-[5.5rem] sm:w-24 rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1">End</label>
                <input
                  type="number"
                  value={endPrice}
                  onChange={(e) => setEndPrice(e.target.value)}
                  onWheel={(e) => e.target.blur()}
                  placeholder="26000"
                  className="w-full min-w-[5.5rem] sm:w-24 rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1">Step</label>
                <input
                  type="number"
                  value={step}
                  onChange={(e) => setStep(e.target.value)}
                  onWheel={(e) => e.target.blur()}
                  placeholder="50"
                  className="w-20 rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
                />
              </div>
              <button
                onClick={handleBulkGenerate}
                disabled={adding || !startPrice || !endPrice || !step}
                className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {adding ? <Loader2 className="size-4 animate-spin" /> : <Zap className="size-4" />}
                Generate
              </button>
            </div>
          </div>
          <div className="h-px bg-zinc-200 md:h-10 md:w-px md:min-h-0" aria-hidden />
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex items-center gap-2 mb-1 md:mb-0">
              <Hash className="size-4 text-primary" />
              <span className="font-semibold text-zinc-900 text-sm">Add manually</span>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1">Strike price</label>
                <input
                  type="number"
                  value={manualPrice}
                  onChange={(e) => setManualPrice(e.target.value)}
                  onWheel={(e) => e.target.blur()}
                  placeholder="25500"
                  className="w-full min-w-[6rem] sm:w-28 rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
                />
              </div>
              <button
                onClick={handleAddManual}
                disabled={adding || !manualPrice}
                className="flex items-center gap-2 rounded-lg border border-primary px-4 py-2 text-sm font-semibold text-primary hover:bg-primary/5 disabled:opacity-50"
              >
                {adding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                Add
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Import from JSON */}
      <div className="rounded-xl border border-zinc-200 dark:border-border bg-card p-5">
        <div className="flex items-center gap-2 mb-4">
          <FileJson className="size-4 text-primary" />
          <h2 className="font-semibold text-zinc-900">Import tokens from JSON</h2>
        </div>
        <p className="text-xs text-zinc-500 mb-3">Paste JSON array: {`[{ strike, instrument_token, type: "CE"|"PE" }...]`}</p>
        <textarea
          value={importJson}
          onChange={(e) => setImportJson(e.target.value)}
          placeholder={`[\n  { "strike": 60600, "instrument_token": 12835586, "type": "CE" },\n  { "strike": 60600, "instrument_token": 12836098, "type": "PE" }\n]`}
          rows={6}
          className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm font-mono outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
        />
        <button
          onClick={handleImportJson}
          disabled={importing || !importJson.trim()}
          className="mt-3 flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          {importing ? <Loader2 className="size-4 animate-spin" /> : <FileJson className="size-4" />}
          Import
        </button>
      </div>

      {/* Strikes list */}
      <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-semibold text-zinc-900">Strikes for {expiryDate}</h2>
            <p className="text-sm text-zinc-500 mt-0.5">{strikes.length} strike(s). CE/PE tokens can be filled later.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleSyncTokens}
              disabled={syncing || strikes.length === 0}
              className="flex items-center gap-2 rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {syncing ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              Sync tokens
            </button>
            {emptyTokenStrikes.length > 0 && (
              <button
                onClick={handleDeleteEmptyStrikes}
                disabled={deletingEmpty}
                className="flex items-center gap-2 rounded-lg border border-red-200 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                {deletingEmpty ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                Delete {emptyTokenStrikes.length} empty
              </button>
            )}
          </div>
        </div>
        {loading ? (
          <div className="flex justify-center py-12">
            <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : strikes.length === 0 ? (
          <div className="py-12 text-center text-zinc-400 text-sm">No strikes yet. Use bulk generate or add manually above.</div>
        ) : (
          <>
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200">
                  <th className="px-5 py-2.5 text-left text-xs font-semibold text-zinc-500 uppercase">Strike</th>
                  <th className="px-5 py-2.5 text-left text-xs font-semibold text-zinc-500 uppercase">CE token</th>
                  <th className="px-5 py-2.5 text-left text-xs font-semibold text-zinc-500 uppercase">PE token</th>
                  <th className="px-5 py-2.5 w-12" />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {strikes.map((s) => (
                  <StrikeRow
                    key={s.id}
                    strike={s}
                    onSaveToken={handleSaveToken}
                    onDelete={handleDelete}
                    saving={saving[s.id]}
                    deleting={deleting[s.id]}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <div className="md:hidden divide-y divide-zinc-100">
            {strikes.map((s) => (
              <StrikeRow
                key={s.id}
                strike={s}
                onSaveToken={handleSaveToken}
                onDelete={handleDelete}
                saving={saving[s.id]}
                deleting={deleting[s.id]}
                variant="card"
              />
            ))}
          </div>
          </>
        )}
      </div>
    </div>
  );
}

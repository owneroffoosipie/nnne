"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Plus, X, Upload, ImageIcon, Loader2,
  Search, Trash2, ToggleLeft, ToggleRight, Layers, Calendar, Target, RefreshCw, Eraser,
} from "lucide-react";
import { getImageUrl } from "@/lib/imageUrl";

// Use relative URLs so Next.js rewrites proxy to backend (avoids 404 when request hits frontend)
const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

/* ─── Logo uploader ───────────────────────────────────────── */
function LogoUploader({ value, onChange }) {
  const [preview, setPreview] = useState(value || "");
  const inputRef = useRef();
  useEffect(() => { setPreview(value || ""); }, [value]);

  const pick = (file) => {
    if (!file) return;
    setPreview(URL.createObjectURL(file));
    onChange(file);
  };

  return (
    <div className="flex items-center gap-3">
      <div
        onClick={() => inputRef.current?.click()}
        className="flex size-16 shrink-0 cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 bg-zinc-50 hover:border-primary hover:bg-primary/5 overflow-hidden"
      >
        {preview ? (
          <img src={preview.startsWith("blob:") ? preview : getImageUrl(preview)} alt="logo" className="size-full object-contain" />
        ) : (
          <ImageIcon className="size-6 text-zinc-300" />
        )}
      </div>
      <div>
        <button type="button" onClick={() => inputRef.current?.click()}
          className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50">
          <Upload className="size-3.5" /> Upload logo
        </button>
        {preview && (
          <button type="button" onClick={() => { setPreview(""); onChange(null); }} className="block mt-1 text-xs text-red-500 hover:underline">Remove</button>
        )}
      </div>
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}

/* ─── Add/Edit Modal ──────────────────────────────────────── */
function OptionModal({ onClose, onSaved, existing, defaultMcx = false, defaultFuture = false }) {
  const isEdit = !!existing;
  const [is_mcx, setIsMcx] = useState(isEdit ? !!existing?.is_mcx : defaultMcx);
  const [is_future, setIsFuture] = useState(isEdit ? !!existing?.is_future : defaultFuture);
  const [expiryDate, setExpiryDate] = useState("");
  const [name, setName] = useState(String(existing?.name || "").trim());
  const [kite_search_name, setKiteSearchName] = useState(String(existing?.kite_search_name || "").trim());
  const [lot_size, setLotSize] = useState(existing?.lot_size > 0 ? existing.lot_size : "");
  const [option_lot_size, setOptionLotSize] = useState(
    existing?.optionLotSize ?? existing?.option_lot_size ?? existing?.lot_size ?? ""
  );
  const [future_lot_size, setFutureLotSize] = useState(
    existing?.futureLotSize ?? existing?.future_lot_size ?? existing?.lot_size ?? ""
  );
  const [min_lots, setMinLots] = useState(existing?.min_lots > 0 ? existing.min_lots : "1");
  const [spread_deviation, setSpreadDeviation] = useState(
    existing?.spreadDeviation ?? existing?.spread_deviation ?? 0
  );
  const [option_spread_percent, setOptionSpreadPercent] = useState(
    existing?.optionSpreadPercent ?? existing?.option_spread_percent ?? ""
  );
  const [option_spread_cap_rs, setOptionSpreadCapRs] = useState(
    existing?.optionSpreadCapRs ?? existing?.option_spread_cap_rs ?? ""
  );
  const [instrument_token, setInstrumentToken] = useState(
    (existing?.instrument_token && existing.instrument_token !== "0" && existing.instrument_token !== 0)
      ? String(Number(existing.instrument_token))
      : ""
  );
  const [step_range, setStepRange] = useState((existing?.step_range != null && existing?.step_range !== "" && existing?.step_range !== 0) ? existing.step_range : "");
  const [strike_step, setStrikeStep] = useState(
    (existing?.strikeStep ?? existing?.strike_step) != null && (existing?.strikeStep ?? existing?.strike_step) !== "" && (existing?.strikeStep ?? existing?.strike_step) !== 0
      ? (existing?.strikeStep ?? existing?.strike_step)
      : ""
  );
  const [sell_margin_atm, setSellMarginAtm] = useState((existing?.sell_margin_atm != null && existing?.sell_margin_atm !== "" && existing?.sell_margin_atm !== 0) ? existing.sell_margin_atm : "");
  const [increase_per_step, setIncreasePerStep] = useState((existing?.increase_per_step != null && existing?.increase_per_step !== "" && existing?.increase_per_step !== 0) ? existing.increase_per_step : "");
  const [leverage_intraday, setLeverageIntraday] = useState(
    existing?.leverageIntraday ?? existing?.leverage_intraday ?? ""
  );
  const [leverage_carry, setLeverageCarry] = useState(
    existing?.leverageCarry ?? existing?.leverage_carry ?? ""
  );
  const [max_expiries, setMaxExpiries] = useState(() => {
    const v = existing?.maxExpiries ?? existing?.max_expiries;
    if (v != null && v !== "") return v;
    if (!isEdit && defaultFuture) return "1";
    return "";
  });
  const [strike_count, setStrikeCount] = useState(
    existing?.strikeCount ?? existing?.strike_count ?? ""
  );
  const [futures_auto_renew, setFuturesAutoRenew] = useState(() => {
    if (isEdit) return !!(existing?.futuresAutoRenew ?? existing?.futures_auto_renew);
    if (defaultFuture) return true;
    return false;
  });
  const [logoFile, setLogoFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isNfoIndex = !is_mcx && !is_future;

  const submit = async () => {
    if (!name.trim()) { setError("Name is required"); return; }
    const minLots = parseFloat(min_lots);
    if (isNaN(minLots) || minLots <= 0) { setError("Minimum lots must be > 0"); return; }

    let lot = null;
    let optLot = null;
    let futLot = null;
    if (isNfoIndex) {
      optLot = parseFloat(option_lot_size);
      futLot = parseFloat(future_lot_size);
      if (isNaN(optLot) || optLot <= 0) { setError("Option lot size (CE/PE) is required and must be > 0"); return; }
      if (isNaN(futLot) || futLot <= 0) { setError("Index/Future lot size is required and must be > 0"); return; }
      lot = optLot;
    } else {
      lot = parseFloat(lot_size);
      if (isNaN(lot) || lot <= 0) { setError("Lot size is required and must be > 0"); return; }
    }
    const sr = is_future ? 0 : parseFloat(step_range);
    if (!is_future && (isNaN(sr) || sr <= 0)) { setError("Step range is required and must be > 0"); return; }
    const sm = is_future ? 0 : parseFloat(sell_margin_atm);
    if (!is_future && (isNaN(sm) || sm < 0)) { setError("Sell margin at ATM is required"); return; }
    const inc = is_future ? 0 : parseFloat(increase_per_step);
    if (!is_future && (isNaN(inc) || inc < 0)) { setError("Increase per step is required"); return; }
    if (!is_mcx && !is_future && !instrument_token?.trim()) { setError("Instrument token is required for index options"); return; }
    if (!isEdit && is_future && !expiryDate.trim()) { setError("Expiry date is required for Futures"); return; }

    setSaving(true); setError("");
    const form = new FormData();
    form.append("name", name.trim());
    form.append("kite_search_name", kite_search_name.trim());
    form.append("lot_size", String(lot));
    if (isNfoIndex) {
      form.append("option_lot_size", String(optLot));
      form.append("future_lot_size", String(futLot));
    }
    form.append("min_lots", String(minLots));
    form.append("spread_deviation", String((is_mcx && !is_future) ? 0 : Math.max(0, Number(spread_deviation) || 0)));
    if (!is_future) {
      form.append("option_spread_percent", String(option_spread_percent ?? "").trim());
      form.append("option_spread_cap_rs", String(option_spread_cap_rs ?? "").trim());
    }
    form.append("is_mcx", is_mcx ? "1" : "0");
    form.append("is_future", is_future ? "1" : "0");
    if (!isEdit && is_future) form.append("expiryDate", expiryDate.trim());
    if (logoFile) form.append("logo", logoFile);

    form.append("step_range", String(sr));
    if (!is_future) {
      const ss = parseFloat(strike_step);
      if (!isNaN(ss) && ss > 0) form.append("strike_step", String(ss));
    }
    form.append("sell_margin_atm", String(sm));
    form.append("increase_per_step", String(inc));
    if (is_mcx || is_future) {
      form.append("leverage_intraday", String(leverage_intraday ?? "").trim());
      form.append("leverage_carry", String(leverage_carry ?? "").trim());
    }
    if (!is_mcx && !is_future) form.append("instrument_token", instrument_token.trim());

    form.append("max_expiries", String(max_expiries ?? "").trim());
    if (!is_future) form.append("strike_count", String(strike_count ?? "").trim());
    form.append("futures_auto_renew", futures_auto_renew ? "1" : "0");

    try {
      const url = isEdit ? `${API_BASE}/api/option-instruments/${existing.id}` : `${API_BASE}/api/option-instruments`;
      const method = isEdit ? "PATCH" : "POST";
      const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token()}` }, body: form });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Save failed"); return; }
      onSaved(data.instrument, isEdit);
    } catch { setError("Network error"); }
    finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl my-8">
        <div className="flex items-center justify-between border-b border-zinc-100 px-6 py-4">
          <h2 className="text-base font-bold text-zinc-900">{isEdit ? "Edit option instrument" : "Add option index"}</h2>
          <button onClick={onClose} className="flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600">
            <X className="size-5" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5 max-h-[70vh] overflow-y-auto">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</div>
          )}

          {/* Logo */}
          <div>
            <p className="mb-2 text-xs font-semibold text-zinc-500 uppercase tracking-wide">Logo <span className="font-normal text-zinc-400">(optional)</span></p>
            <LogoUploader value={existing?.logo_url || ""} onChange={setLogoFile} />
          </div>

          {/* Name */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Name <span className="text-red-500">*</span></label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)}
              placeholder="e.g. NIFTY 50, BANK NIFTY, GOLD"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20" />
          </div>

          {/* Kite search name */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Kite search name <span className="font-normal text-zinc-400">(optional)</span></label>
            <input type="text" value={kite_search_name} onChange={(e) => setKiteSearchName(e.target.value)}
              placeholder="e.g. NIFTY BANK, NIFTY 50 — for Kite search"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20" />
            <p className="mt-1 text-xs text-zinc-400">Name used when searching in Kite. Leave empty to use the display name.</p>
          </div>

          {/* Lot size */}
          {isNfoIndex ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                  Option lot size (CE/PE) <span className="text-red-500">*</span>
                </label>
                <input type="number" min="0" step="any" value={option_lot_size} onChange={(e) => setOptionLotSize(e.target.value)}
                  onWheel={(e) => e.target.blur()}
                  placeholder="e.g. 65"
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20" />
                <p className="mt-1 text-xs text-zinc-400">Used when buying/selling index options</p>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                  Index/Future lot size <span className="text-red-500">*</span>
                </label>
                <input type="number" min="0" step="any" value={future_lot_size} onChange={(e) => setFutureLotSize(e.target.value)}
                  onWheel={(e) => e.target.blur()}
                  placeholder="e.g. 75"
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20" />
                <p className="mt-1 text-xs text-zinc-400">Used when buying/selling Nifty, Sensex, etc. futures</p>
              </div>
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Lot size <span className="text-red-500">*</span></label>
              <input type="number" min="0" step="any" value={lot_size} onChange={(e) => setLotSize(e.target.value)}
                onWheel={(e) => e.target.blur()}
                placeholder="e.g. 25, 50"
                className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20" />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Minimum buy lots</label>
            <input type="number" min="0.01" step="any" value={min_lots} onChange={(e) => setMinLots(e.target.value)}
              onWheel={(e) => e.target.blur()}
              placeholder="1"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20" />
            <p className="mt-1 text-xs text-zinc-400">Minimum lots per buy order</p>
          </div>

          {!is_future && (
            <div className="rounded-lg border border-primary/25 bg-primary/[0.04] px-3 py-3 space-y-3">
              <div>
                <p className="text-xs font-semibold text-zinc-800">CE/PE strike spread (this script)</p>
                <p className="mt-1 text-xs text-zinc-500 leading-relaxed">
                  Override spread for this instrument&apos;s option chain only (e.g. Crude vs Natural Gas, Nifty vs Sensex).
                  Leave blank to use the global {is_mcx ? "MCX" : "NFO"} default from{" "}
                  <Link href="/admin/settings?tab=trading&section=option-spread" className="font-semibold text-primary hover:underline">
                    Settings → Trading &amp; Risk
                  </Link>
                  .
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                    Spread percent (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={option_spread_percent}
                    onChange={(e) => setOptionSpreadPercent(e.target.value)}
                    onWheel={(e) => e.target.blur()}
                    placeholder={is_mcx ? "Blank = global MCX" : "Blank = global NFO"}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                    Max spread cap (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={option_spread_cap_rs}
                    onChange={(e) => setOptionSpreadCapRs(e.target.value)}
                    onWheel={(e) => e.target.blur()}
                    placeholder={is_mcx ? "Blank = global MCX" : "Blank = global NFO"}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
                  />
                </div>
              </div>
              <p className="text-[11px] text-zinc-400">Half-spread = min(LTP × % / 100, cap). Applies to all CE/PE strikes on this script.</p>
            </div>
          )}

          {is_future && !is_mcx && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Future spread deviation (₹)</label>
              <input type="number" min="0" step="any" value={spread_deviation} onChange={(e) => setSpreadDeviation(e.target.value)}
                onWheel={(e) => e.target.blur()}
                placeholder="0.10"
                className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20" />
              <p className="mt-1 text-xs text-zinc-400">Bid = LTP − spread, Ask = LTP + spread (futures only)</p>
            </div>
          )}

          {!is_future && !is_mcx && (
            <div className="rounded-lg border border-zinc-100 bg-zinc-50 px-3 py-2.5">
              <p className="text-xs font-semibold text-zinc-600">Index / spot token</p>
              <p className="mt-1 text-xs text-zinc-400">Fixed spread deviation below applies to the index LTP on this instrument, not CE/PE strikes.</p>
              <label className="mb-1.5 mt-2 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Index spread deviation (₹)</label>
              <input type="number" min="0" step="any" value={spread_deviation} onChange={(e) => setSpreadDeviation(e.target.value)}
                onWheel={(e) => e.target.blur()}
                placeholder="0.10"
                className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20" />
            </div>
          )}

          {is_mcx && is_future && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Future spread deviation (₹)</label>
              <input type="number" min="0" step="any" value={spread_deviation} onChange={(e) => setSpreadDeviation(e.target.value)}
                onWheel={(e) => e.target.blur()}
                placeholder="0.10"
                className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20" />
            </div>
          )}
          {is_mcx && !is_future && (
            <p className="text-[11px] text-zinc-400 -mt-2">MCX CE/PE use the per-script percent + cap above, or global MCX defaults when blank.</p>
          )}

          {/* Instrument Type Checkboxes */}
          <div className="space-y-3 bg-zinc-50 rounded-xl p-3 border border-zinc-100">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={is_future}
                onChange={(e) => {
                  const on = e.target.checked;
                  setIsFuture(on);
                  if (on && !isEdit) {
                    if (!String(max_expiries).trim()) setMaxExpiries("1");
                    if (!futures_auto_renew) setFuturesAutoRenew(true);
                  }
                }}
                className="rounded border-zinc-300 text-primary focus:ring-primary"
              />
              <div>
                <span className="text-sm font-semibold text-zinc-800">Future instrument</span>
                <p className="text-xs text-zinc-400 mt-0.5">Check if this is a Future contract (no strikes, only future tokens).</p>
              </div>
            </label>

            <hr className="border-zinc-200" />

            <label className="flex items-center gap-3 cursor-pointer">
              <input type="checkbox" checked={is_mcx} onChange={(e) => setIsMcx(e.target.checked)}
                className="rounded border-zinc-300 text-primary focus:ring-primary" />
              <div>
                <span className="text-sm font-semibold text-zinc-800">MCX instrument</span>
                <p className="text-xs text-zinc-400 mt-0.5">MCX commodities do not have a spot/index instrument token.</p>
              </div>
            </label>
          </div>

          {(is_mcx || is_future) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-amber-100 bg-amber-50/50 p-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                  Intraday leverage override
                </label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={leverage_intraday}
                  onChange={(e) => setLeverageIntraday(e.target.value)}
                  onWheel={(e) => e.target.blur()}
                  placeholder={is_mcx ? "Blank = global MCX" : "Blank = global Futures"}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                  Carry leverage override
                </label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={leverage_carry}
                  onChange={(e) => setLeverageCarry(e.target.value)}
                  onWheel={(e) => e.target.blur()}
                  placeholder={is_mcx ? "Blank = global MCX" : "Blank = global Futures"}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
                />
              </div>
              <p className="sm:col-span-2 text-xs text-zinc-500">
                {is_mcx
                  ? "Set intraday and carry leverage for this MCX commodity (e.g. Gold vs Crude). Applies to its futures and options. Leave blank to use global MCX leverage."
                  : "Set intraday and carry leverage for this future (e.g. NIFTY vs BANKNIFTY). Leave blank to use global Futures leverage."}
              </p>
            </div>
          )}

          {/* Instrument token — index options only */}
          {!is_mcx && !is_future && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Instrument token (index) <span className="text-red-500">*</span></label>
              <input type="text" value={instrument_token} onChange={(e) => setInstrumentToken(e.target.value)}
                placeholder="e.g. 256265"
                className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm font-mono outline-none focus:border-primary focus:ring-1 focus:ring-primary/20" />
              <p className="mt-1 text-xs text-zinc-400">Index instrument token from Kite (e.g. Nifty 50, Bank Nifty).</p>
            </div>
          )}

          {/* Initial Expiry Date — Futures creation only */}
          {!isEdit && is_future && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Initial Expiry Date <span className="text-red-500">*</span></label>
              <input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20" />
              <p className="mt-1 text-xs text-zinc-400">Specify the expiry date for this future contract to resolve its token.</p>
            </div>
          )}

          {/* Step range, sell margin at ATM, increase per step — options only */}
          {!is_future && (
            <div className="space-y-4 pt-1">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Step range (between 2 strikes) <span className="text-red-500">*</span></label>
                <input type="number" min="0" step="any" value={step_range} onChange={(e) => setStepRange(e.target.value)}
                  onWheel={(e) => e.target.blur()}
                  placeholder="e.g. 50, 100"
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20" />
                <p className="mt-1 text-xs text-zinc-400">Used for sell margin calculation between strikes</p>
              </div>
              <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 px-3 py-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300 uppercase tracking-wide">Strike generation step</label>
                <input type="number" min="0" step="any" value={strike_step} onChange={(e) => setStrikeStep(e.target.value)}
                  onWheel={(e) => e.target.blur()}
                  placeholder="e.g. 50, 100"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 dark:border-zinc-700 dark:bg-zinc-900 dark:text-foreground" />
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  {isNfoIndex
                    ? "Used for quick expiry setup and nightly ATM strike maintain."
                    : "Required for nightly ATM strike maintain on MCX options."}
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Sell margin at ATM <span className="text-red-500">*</span></label>
                <input type="number" min="0" step="any" value={sell_margin_atm} onChange={(e) => setSellMarginAtm(e.target.value)}
                  onWheel={(e) => e.target.blur()}
                  placeholder="e.g. 50000"
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20" />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Increase per step amount <span className="text-red-500">*</span></label>
                <input type="number" min="0" step="any" value={increase_per_step} onChange={(e) => setIncreasePerStep(e.target.value)}
                  onWheel={(e) => e.target.blur()}
                  placeholder="e.g. 5000"
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20" />
              </div>
            </div>
          )}

          <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 px-3 py-3 space-y-3 dark:border-indigo-900/40 dark:bg-indigo-950/20">
            <div>
              <p className="text-xs font-semibold text-zinc-800 dark:text-foreground">Auto-maintain rules</p>
              <p className="mt-1 text-xs text-zinc-500 leading-relaxed">
                Nightly job (default 23:50 IST) cleans expiries due today, keeps the expiry count, rebuilds ATM strikes, and refreshes future tokens.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Max expiries</label>
                <input type="number" min="0" step="1" value={max_expiries} onChange={(e) => setMaxExpiries(e.target.value)}
                  onWheel={(e) => e.target.blur()}
                  placeholder={is_future ? "1" : "e.g. 3"}
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 dark:border-zinc-700 dark:bg-zinc-900" />
                <p className="mt-1 text-[11px] text-zinc-400">
                  {is_future ? "Dedicated futures default to 1 on save if left blank." : "Blank = do not auto-add expiries"}
                </p>
              </div>
              {!is_future && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Strike count (around ATM)</label>
                  <input type="number" min="0" step="1" value={strike_count} onChange={(e) => setStrikeCount(e.target.value)}
                    onWheel={(e) => e.target.blur()}
                    placeholder="e.g. 20"
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 dark:border-zinc-700 dark:bg-zinc-900" />
                  <p className="mt-1 text-[11px] text-zinc-400">20 → 10 down + 10 up from ATM</p>
                </div>
              )}
            </div>
            <label className="flex items-center gap-3 cursor-pointer">
              <input type="checkbox" checked={futures_auto_renew} onChange={(e) => setFuturesAutoRenew(e.target.checked)}
                className="rounded border-zinc-300 text-primary focus:ring-primary" />
              <div>
                <span className="text-sm font-semibold text-zinc-800 dark:text-foreground">Futures auto-renew</span>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {is_future
                    ? "Add next future expiry after cleanup and refresh future tokens."
                    : "Refresh linked future tokens on expiries (MCX/index futures on option chain)."}
                </p>
              </div>
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-zinc-100 px-6 py-4">
          <button onClick={onClose} className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-50">Cancel</button>
          <button onClick={submit} disabled={saving}
            className="flex items-center gap-2 rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {saving ? "Saving…" : isEdit ? "Update" : "Add option instrument"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Manage Expires Modal ───────────────────────────────────── */
function ExpiresModal({ instrument, onClose, onUpdated }) {
  const [expires, setExpires] = useState(instrument?.expires || []);
  const [newDate, setNewDate] = useState("");
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState({});
  const [error, setError] = useState("");
  const isQuickSetup = !instrument?.is_mcx && !instrument?.is_future;
  const savedStrikeStep = instrument?.strikeStep ?? instrument?.strike_step;
  const [nextExpiry, setNextExpiry] = useState(null);
  const [fetchingNext, setFetchingNext] = useState(false);
  const [quickStart, setQuickStart] = useState("");
  const [quickEnd, setQuickEnd] = useState("");
  const [quickSettingUp, setQuickSettingUp] = useState(false);
  const [quickSuccess, setQuickSuccess] = useState("");
  const [cleaning, setCleaning] = useState(false);

  useEffect(() => {
    setExpires(instrument?.expires || []);
  }, [instrument?.id, instrument?.expires]);

  const cleanupExpiredForInstrument = async () => {
    if (!window.confirm("Remove expired expiries (and future tokens) for this instrument? Open positions on those contracts will be closed.")) {
      return;
    }
    setCleaning(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/option-instruments/cleanup-expired`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ instrumentId: instrument.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Cleanup failed");
        return;
      }
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      const next = (expires || []).filter((e) => String(e.expiryDate || "") > today);
      setExpires(next);
      onUpdated?.();
      setQuickSuccess(data.message || "Expired expiries removed");
    } catch {
      setError("Network error during cleanup");
    } finally {
      setCleaning(false);
    }
  };

  const fetchNextExpiry = async () => {
    setFetchingNext(true); setError(""); setQuickSuccess("");
    try {
      const res = await fetch(`${API_BASE}/api/option-instruments/${instrument.id}/next-expiry`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Failed to fetch next expiry"); return; }
      setNextExpiry(data.expiryDate || null);
      if (!data.expiryDate) setError(data.message || "No upcoming expiry found in Kite");
    } catch { setError("Network error"); }
    setFetchingNext(false);
  };

  const quickSetup = async () => {
    const start = parseFloat(quickStart);
    const end = parseFloat(quickEnd);
    if (!nextExpiry) { setError("Fetch next expiry first"); return; }
    if (!savedStrikeStep || savedStrikeStep <= 0) {
      setError("Save strike generation step on the instrument first (Edit instrument)");
      return;
    }
    if (isNaN(start) || isNaN(end) || start <= 0 || end <= 0) {
      setError("Enter valid start and end strike prices");
      return;
    }
    if (start > end) { setError("Start strike must be <= end strike"); return; }
    setQuickSettingUp(true); setError(""); setQuickSuccess("");
    try {
      const res = await fetch(`${API_BASE}/api/option-instruments/${instrument.id}/expires/quick-setup`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ startPrice: start, endPrice: end, expiryDate: nextExpiry }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Quick setup failed"); return; }
      setExpires((prev) => [...prev, {
        id: data.expire.id,
        expiryDate: data.expire.expiryDate,
        futureToken: data.expire.futureToken || null,
      }].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)));
      setQuickSuccess(data.message || "Expiry created successfully");
      setNextExpiry(null);
      setQuickStart("");
      setQuickEnd("");
      onUpdated?.();
    } catch { setError("Network error"); }
    setQuickSettingUp(false);
  };

  const addExpiry = async () => {
    const d = newDate.trim().split("T")[0];
    if (!d) { setError("Select a date"); return; }
    setAdding(true); setError("");
    try {
      const res = await fetch(`${API_BASE}/api/option-instruments/${instrument.id}/expires`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ expiryDate: d }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Failed to add"); return; }
      setExpires((prev) => [...prev, { id: data.expire.id, expiryDate: data.expire.expiryDate, futureToken: data.expire.futureToken || null }].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)));
      setNewDate("");
      onUpdated?.();
    } catch { setError("Network error"); }
    setAdding(false);
  };

  const removeExpiry = async (expireId) => {
    if (!window.confirm("Delete this expiry? All strikes for this expiry will also be deleted.")) return;
    setDeleting((p) => ({ ...p, [expireId]: true }));
    try {
      const res = await fetch(`${API_BASE}/api/option-instruments/${instrument.id}/expires/${expireId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setExpires((prev) => prev.filter((e) => e.id !== expireId));
        onUpdated?.();
      } else {
        setError(data.error || "Failed to delete expiry");
      }
    } catch {
      setError("Network error while deleting expiry");
    }
    setDeleting((p) => ({ ...p, [expireId]: false }));
  };

  const updateFutureTokenState = (expireId, value) => {
    setExpires((prev) => prev.map((e) => e.id === expireId ? { ...e, futureToken: value } : e));
  };

  const saveFutureToken = async (expireId, value) => {
    try {
      const res = await fetch(`${API_BASE}/api/option-instruments/${instrument.id}/expires/${expireId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ futureToken: value }),
      });
      if (res.ok) {
        onUpdated?.();
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Failed to update future token");
      }
    } catch {
      setError("Network error while updating future token");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl my-8 dark:bg-zinc-900 dark:border dark:border-zinc-800">
        <div className="flex items-center justify-between gap-2 border-b border-zinc-100 px-6 py-4 dark:border-zinc-800">
          <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">Manage expires — {instrument?.name}</h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={cleanupExpiredForInstrument}
              disabled={cleaning}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"
              title="Remove expired expiries and future tokens"
            >
              {cleaning ? <Loader2 className="size-3.5 animate-spin" /> : <Eraser className="size-3.5" />}
              Cleanup
            </button>
            <button onClick={onClose} className="flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-200">
              <X className="size-5" />
            </button>
          </div>
        </div>
        <div className="px-6 py-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">{error}</div>
          )}
          {quickSuccess && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">{quickSuccess}</div>
          )}

          {isQuickSetup && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3 dark:border-emerald-900/50 dark:bg-emerald-950/25">
              <div>
                <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 uppercase tracking-wide">Quick add next expiry</p>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">Fetch next date from Kite, enter strike range — step is saved on instrument, tokens sync automatically.</p>
              </div>
              {!savedStrikeStep ? (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2 dark:text-amber-300 dark:bg-amber-950/40 dark:border-amber-900/50">
                  Edit this instrument and save <strong>Strike generation step</strong> first.
                </p>
              ) : (
                <p className="text-xs text-zinc-600 dark:text-zinc-400">Saved strike step: <strong className="text-zinc-800 dark:text-zinc-200">{savedStrikeStep}</strong></p>
              )}
              <button onClick={fetchNextExpiry} disabled={fetchingNext}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-300 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-60 dark:border-emerald-800 dark:bg-zinc-900 dark:text-emerald-300 dark:hover:bg-emerald-950/40">
                {fetchingNext ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
                Fetch next expiry
              </button>
              {nextExpiry && (
                <div className="rounded-lg border border-emerald-200 bg-white px-3 py-2.5 text-sm dark:border-emerald-900/50 dark:bg-zinc-900/80">
                  <span className="text-zinc-500 dark:text-zinc-400">Next expiry:</span>{" "}
                  <span className="font-bold text-emerald-800 dark:text-emerald-300">{nextExpiry}</span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-500 dark:text-zinc-400">Start strike</label>
                  <input type="number" min="0" step="any" value={quickStart} onChange={(e) => setQuickStart(e.target.value)}
                    onWheel={(e) => e.target.blur()}
                    placeholder="e.g. 22000"
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 dark:border-zinc-700 dark:bg-zinc-900 dark:text-foreground" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-500 dark:text-zinc-400">End strike</label>
                  <input type="number" min="0" step="any" value={quickEnd} onChange={(e) => setQuickEnd(e.target.value)}
                    onWheel={(e) => e.target.blur()}
                    placeholder="e.g. 26000"
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 dark:border-zinc-700 dark:bg-zinc-900 dark:text-foreground" />
                </div>
              </div>
              <button onClick={quickSetup} disabled={quickSettingUp || !nextExpiry || !savedStrikeStep}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 dark:bg-emerald-700 dark:hover:bg-emerald-600">
                {quickSettingUp ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                Create expiry + strikes + sync tokens
              </button>
            </div>
          )}

          {isQuickSetup && (
            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-zinc-200 dark:bg-zinc-700" />
              <span className="text-xs font-semibold text-zinc-400 uppercase">Manual add</span>
              <div className="h-px flex-1 bg-zinc-200 dark:bg-zinc-700" />
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="date"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              className="flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 dark:border-zinc-700 dark:bg-zinc-900 dark:text-foreground"
            />
            <button onClick={addExpiry} disabled={adding || !newDate.trim()}
              className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
              {adding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              Add
            </button>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-zinc-500 uppercase tracking-wide">Expiry dates ({expires.length})</p>
            {expires.length === 0 ? (
              <p className="text-sm text-zinc-400 py-4 text-center">No expiry dates yet. Add one above.</p>
            ) : (
              <ul className="space-y-3 max-h-80 overflow-y-auto">
                {expires.map((e) => (
                  <li key={e.id} className="flex flex-col gap-2 rounded-lg border border-zinc-100 bg-zinc-50 px-3 py-2.5 text-sm dark:border-zinc-800 dark:bg-zinc-900/50">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-zinc-800 dark:text-zinc-200">{e.expiryDate}</span>
                      <button onClick={() => removeExpiry(e.id)} disabled={deleting[e.id]}
                        className="rounded p-1.5 text-red-500 hover:bg-red-50 disabled:opacity-50 dark:hover:bg-red-950/40">
                        {deleting[e.id] ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                      </button>
                    </div>
                    {(!!instrument?.is_future || !!instrument?.is_mcx) && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-zinc-500 font-semibold uppercase shrink-0">Future Token:</span>
                        <input
                          type="text"
                          value={e.futureToken || ""}
                          placeholder="e.g. 15639810 (or sync)"
                          onChange={(ev) => updateFutureTokenState(e.id, ev.target.value)}
                          onBlur={() => saveFutureToken(e.id, e.futureToken)}
                          onKeyDown={(ev) => ev.key === "Enter" && ev.target.blur()}
                          className="flex-1 rounded border border-zinc-200 bg-white px-2 py-1 text-xs font-mono outline-none focus:border-primary dark:border-zinc-700 dark:bg-zinc-900 dark:text-foreground"
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ExchangeBadge({ exchange, isFuture }) {
  const code = String(exchange || "NFO").toUpperCase();
  const futText = isFuture ? " FUT" : "";
  switch (code) {
    case "MCX":
      return <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">MCX{futText}</span>;
    case "BFO":
      return <span className="ml-2 rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-700">BFO{futText}</span>;
    case "CDS":
      return <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">CDS{futText}</span>;
    default:
      return <span className="ml-2 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">NFO{futText}</span>;
  }
}

function Toggle({ active, onClick, loading }) {
  return (
    <button onClick={onClick} disabled={loading}
      title={active ? "Deactivate" : "Activate"}
      className={`flex items-center gap-2 rounded-full px-2 py-1 text-xs font-semibold transition-colors ${active ? "bg-emerald-100 text-emerald-700" : "bg-zinc-100 text-zinc-500"} ${loading ? "opacity-50 pointer-events-none" : ""}`}>
      {active ? <ToggleRight className="size-5 text-emerald-600" /> : <ToggleLeft className="size-5 text-zinc-400" />}
      {active ? "Active" : "Inactive"}
    </button>
  );
}

export default function OptionInstrumentsPage() {
  const [instruments, setInstruments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [expiresInstrument, setExpiresInstrument] = useState(null);
  const [toggling, setToggling] = useState({});
  const [deleting, setDeleting] = useState({});
  const [activeTab, setActiveTab] = useState("equity-options"); // "equity-options", "mcx-options", "futures"
  const [syncingFuture, setSyncingFuture] = useState({});
  const [cleaningExpired, setCleaningExpired] = useState(false);

  const cleanupExpired = async (instrumentId = null) => {
    const scope = instrumentId ? "this instrument" : "all instruments";
    if (!window.confirm(`Remove expired expiries (and their future tokens) for ${scope}? Open positions on those contracts will be closed.`)) {
      return;
    }
    setCleaningExpired(true);
    try {
      const res = await fetch(`${API_BASE}/api/option-instruments/cleanup-expired`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(instrumentId ? { instrumentId } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.error || "Cleanup failed");
        return;
      }
      alert(data.message || "Cleanup done");
      await load();
      if (expiresInstrument) {
        setExpiresInstrument((prev) => {
          if (!prev) return prev;
          if (instrumentId && prev.id !== instrumentId) return prev;
          const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
          return {
            ...prev,
            expires: (prev.expires || []).filter((e) => String(e.expiryDate || "") > today),
          };
        });
      }
    } catch {
      alert("Network error during cleanup");
    } finally {
      setCleaningExpired(false);
    }
  };

  const syncFutureTokens = async (id) => {
    setSyncingFuture((p) => ({ ...p, [id]: true }));
    try {
      const res = await fetch(`${API_BASE}/api/option-instruments/${id}/sync-future-tokens`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token()}` }
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Failed to sync future tokens");
      } else {
        alert(data.message || "Successfully synced future tokens");
        if (data.expires) {
          setInstruments((prev) => prev.map((inst) => inst.id === id ? { ...inst, expires: data.expires } : inst));
        }
      }
    } catch {
      alert("Network error while syncing future tokens");
    }
    setSyncingFuture((p) => ({ ...p, [id]: false }));
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/option-instruments`);
      const data = await res.json();
      setInstruments(data.instruments || []);
    } catch {}
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const handleSaved = (instrument, isEdit) => {
    setInstruments((prev) => (isEdit ? prev.map((i) => (i.id === instrument.id ? instrument : i)) : [instrument, ...prev]));
    setExpiresInstrument((prev) => (prev?.id === instrument.id ? { ...instrument, expires: prev.expires } : prev));
    setShowModal(false);
    setEditItem(null);
  };

  const handleToggle = async (id) => {
    setToggling((p) => ({ ...p, [id]: true }));
    try {
      const res = await fetch(`${API_BASE}/api/option-instruments/${id}/toggle`, { method: "PATCH", headers: { Authorization: `Bearer ${token()}` } });
      const data = await res.json();
      if (res.ok) setInstruments((prev) => prev.map((i) => (i.id === id ? data.instrument : i)));
    } catch {}
    setToggling((p) => ({ ...p, [id]: false }));
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this option instrument?")) return;
    setDeleting((p) => ({ ...p, [id]: true }));
    try {
      await fetch(`${API_BASE}/api/option-instruments/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token()}` } });
      setInstruments((prev) => prev.filter((i) => i.id !== id));
    } catch {}
    setDeleting((p) => ({ ...p, [id]: false }));
  };

  const filtered = instruments.filter((i) => {
    const matchesSearch = i.name.toLowerCase().includes(search.toLowerCase()) || (i.instrument_token && String(i.instrument_token).includes(search));
    if (!matchesSearch) return false;

    if (activeTab === "futures") {
      return !!i.is_future;
    } else if (activeTab === "mcx-options") {
      return !!i.is_mcx && !i.is_future;
    } else { // "equity-options"
      return !i.is_mcx && !i.is_future;
    }
  });

  const defaultMcx = activeTab === "mcx-options";
  const defaultFuture = activeTab === "futures";

  return (
    <div>
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex-1">
          <h1 className="text-xl font-bold text-zinc-900">Option instruments</h1>
          <p className="text-sm text-zinc-500 mt-0.5">Manage tradeable indices, commodities, and futures. {instruments.length} total.</p>
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-zinc-400" />
          <input type="text" placeholder="Search name or token…" value={search} onChange={(e) => setSearch(e.target.value)}
            className="w-full sm:w-56 rounded-lg border border-zinc-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20" />
        </div>
        <button
          type="button"
          onClick={() => cleanupExpired(null)}
          disabled={cleaningExpired}
          className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
          title="Delete expiries with date ≤ today IST (options + futures tokens)"
        >
          {cleaningExpired ? <Loader2 className="size-4 animate-spin" /> : <Eraser className="size-4" />}
          Cleanup expired
        </button>
        <button onClick={() => { setEditItem(null); setShowModal(true); }}
          className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90">
          <Plus className="size-4" /> Add instrument
        </button>
      </div>

      {/* Tabs selector */}
      <div className="mb-6 flex border-b border-zinc-200">
        <button
          onClick={() => setActiveTab("equity-options")}
          className={`px-5 py-3 text-sm font-semibold border-b-2 transition-all ${
            activeTab === "equity-options"
              ? "border-primary text-primary"
              : "border-transparent text-zinc-500 hover:text-zinc-700 hover:border-zinc-300"
          }`}
        >
          Equity Options
        </button>
        <button
          onClick={() => setActiveTab("mcx-options")}
          className={`px-5 py-3 text-sm font-semibold border-b-2 transition-all ${
            activeTab === "mcx-options"
              ? "border-primary text-primary"
              : "border-transparent text-zinc-500 hover:text-zinc-700 hover:border-zinc-300"
          }`}
        >
          MCX Options
        </button>
        <button
          onClick={() => setActiveTab("futures")}
          className={`px-5 py-3 text-sm font-semibold border-b-2 transition-all ${
            activeTab === "futures"
              ? "border-primary text-primary"
              : "border-transparent text-zinc-500 hover:text-zinc-700 hover:border-zinc-300"
          }`}
        >
          Futures
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-20"><div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" /></div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-200 bg-white py-24 text-zinc-400">
          <Layers className="size-12 opacity-20" />
          <p className="mt-3 text-sm font-medium">No option instruments</p>
          <p className="text-xs mt-1">Click &quot;Add option index&quot; to add your first one</p>
        </div>
      ) : (
        <div className="rounded-xl border border-zinc-200 dark:border-border bg-card shadow-sm overflow-hidden">
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200">
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">#</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">Option</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">Lot / Token</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">Non-MCX fields</th>
                  <th className="px-5 py-3 text-center text-xs font-semibold text-zinc-500 uppercase">Status</th>
                  <th className="px-5 py-3 text-center text-xs font-semibold text-zinc-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filtered.map((inst, idx) => (
                  <tr key={inst.id} className="hover:bg-zinc-50">
                    <td className="px-5 py-3.5 text-xs text-zinc-400">{idx + 1}</td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        {inst.logo_url ? (
                          <img src={getImageUrl(inst.logo_url)} alt={inst.name} className="size-9 rounded-lg object-contain border border-zinc-100 bg-zinc-50 p-1" />
                        ) : (
                          <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary text-xs font-bold">{inst.name.slice(0, 2).toUpperCase()}</div>
                        )}
                        <div>
                          <span className="font-semibold text-zinc-900">{inst.name}</span>
                          <ExchangeBadge exchange={inst.exchange} isFuture={!!inst.is_future} />
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="font-mono text-zinc-700">
                        {(!inst.is_mcx && !inst.is_future && (inst.optionLotSize != null || inst.futureLotSize != null))
                          ? `Opt: ${Number(inst.optionLotSize ?? inst.lot_size)} · Fut: ${Number(inst.futureLotSize ?? inst.lot_size)}`
                          : `Lot: ${Number(inst.lot_size)}`}
                      </span>
                      {!inst.is_future && inst.instrument_token && <span className="block text-xs text-zinc-400 mt-0.5">Token: {inst.instrument_token}</span>}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-zinc-500">
                      {inst.step_range != null && <span>Step: {inst.step_range}</span>}
                      {inst.sell_margin_atm != null && <span className="block">ATM margin: {inst.sell_margin_atm}</span>}
                      {inst.increase_per_step != null && <span className="block">Per step: {inst.increase_per_step}</span>}
                      {inst.step_range == null && inst.sell_margin_atm == null && inst.increase_per_step == null && "—"}
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <Toggle active={!!inst.is_active} onClick={() => handleToggle(inst.id)} loading={toggling[inst.id]} />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-center gap-2 flex-wrap">
                        {!inst.is_future && (
                          <Link href={`/admin/option-instruments/${inst.id}/strikes`} title="Manage strikes"
                            className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50">
                            <Target className="size-3.5" /> Strikes
                          </Link>
                        )}
                        <button onClick={() => setExpiresInstrument(inst)} title="Manage expires"
                          className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50">
                          <Calendar className="size-3.5" /> Expires ({inst.expires?.length ?? 0})
                        </button>
                        {!!inst.is_future && (
                          <button onClick={() => syncFutureTokens(inst.id)} disabled={syncingFuture[inst.id]} title="Sync Future Tokens"
                            className="flex items-center gap-1.5 rounded-lg border border-primary/20 bg-primary/5 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10 disabled:opacity-50">
                            {syncingFuture[inst.id] ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} Sync now
                          </button>
                        )}
                        <button onClick={() => { setEditItem(inst); setShowModal(true); }} className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50">Edit</button>
                        <button onClick={() => handleDelete(inst.id)} disabled={deleting[inst.id]} className="flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-100 disabled:opacity-50">
                          {deleting[inst.id] ? <Loader2 className="size-3 animate-spin" /> : <Trash2 className="size-3" />} Delete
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
                {inst.logo_url ? (
                  <img src={getImageUrl(inst.logo_url)} alt={inst.name} className="size-11 rounded-xl object-contain border border-zinc-100 bg-zinc-50 p-1 shrink-0" />
                ) : (
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary text-sm font-bold">{inst.name.slice(0, 2).toUpperCase()}</div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-zinc-900 truncate flex items-center">{inst.name} <ExchangeBadge exchange={inst.exchange} isFuture={!!inst.is_future} /></p>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {(!inst.is_mcx && !inst.is_future && (inst.optionLotSize != null || inst.futureLotSize != null))
                      ? `Opt lot: ${Number(inst.optionLotSize ?? inst.lot_size)} · Fut lot: ${Number(inst.futureLotSize ?? inst.lot_size)}`
                      : `Lot: ${Number(inst.lot_size)}`}
                    {(!inst.is_future && inst.instrument_token) ? ` · Token: ${inst.instrument_token}` : ""}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2 shrink-0">
                  <Toggle active={!!inst.is_active} onClick={() => handleToggle(inst.id)} loading={toggling[inst.id]} />
                  <div className="flex gap-1.5 flex-wrap justify-end">
                    {!inst.is_future && <Link href={`/admin/option-instruments/${inst.id}/strikes`} className="rounded-lg border border-zinc-200 px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-50">Strikes</Link>}
                    <button onClick={() => setExpiresInstrument(inst)} className="rounded-lg border border-zinc-200 px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-50">Expires ({inst.expires?.length ?? 0})</button>
                    {!!inst.is_future && (
                      <button onClick={() => syncFutureTokens(inst.id)} disabled={syncingFuture[inst.id]}
                        className="rounded-lg border border-primary/20 bg-primary/5 px-2 py-1 text-xs font-semibold text-primary hover:bg-primary/10 disabled:opacity-50">
                        Sync
                      </button>
                    )}
                    <button onClick={() => { setEditItem(inst); setShowModal(true); }} className="rounded-lg border border-zinc-200 px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-50">Edit</button>
                    <button onClick={() => handleDelete(inst.id)} disabled={deleting[inst.id]} className="rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-600 hover:bg-red-100 disabled:opacity-50">{deleting[inst.id] ? "…" : "Del"}</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {showModal && (
        <OptionModal
          existing={editItem}
          defaultMcx={defaultMcx}
          defaultFuture={defaultFuture}
          onClose={() => { setShowModal(false); setEditItem(null); }}
          onSaved={handleSaved}
        />
      )}
      {expiresInstrument && (
        <ExpiresModal
          instrument={expiresInstrument}
          onClose={() => setExpiresInstrument(null)}
          onUpdated={async () => {
            try {
              const res = await fetch(`${API_BASE}/api/option-instruments`);
              const data = await res.json();
              const list = data.instruments || [];
              setInstruments(list);
              setExpiresInstrument((prev) => {
                if (!prev) return prev;
                const updated = list.find((i) => i.id === prev.id);
                return updated || prev;
              });
            } catch { /* ignore */ }
          }}
        />
      )}
    </div>
  );
}

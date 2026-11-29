"use client";

import { useCallback, useEffect, useState } from "react";
import { X, Loader2, Clock } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { amountColorClass, formatMarginReturnedLine, formatSignedAmount } from "@/lib/transactionAmount";
import ClientIdBadge from "@/components/ClientIdBadge";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

function fmtMoney(n, sym = "₹") {
  if (n == null || n === "") return "—";
  const num = Number(n);
  if (!Number.isFinite(num)) return "—";
  return sym + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDate(s) {
  if (!s) return "—";
  try {
    return new Date(s).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return String(s);
  }
}

function fmtPrice(n, refType) {
  if (n == null) return "—";
  const sym = refType?.includes("crypto") || refType?.includes("us_stock") ? "₹" : "₹";
  return sym + Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

function fmtLots(n) {
  if (n == null) return "—";
  const num = Number(n);
  if (!Number.isFinite(num)) return "—";
  return num.toLocaleString("en-IN", { maximumFractionDigits: 4 });
}

const KIND_STYLES = {
  open: "bg-emerald-100 text-emerald-800 border-emerald-200",
  adjust: "bg-blue-100 text-blue-800 border-blue-200",
  close: "bg-amber-100 text-amber-800 border-amber-200",
  gtt: "bg-sky-100 text-sky-800 border-sky-200",
  square_off: "bg-red-100 text-red-800 border-red-200",
  other: "bg-zinc-100 text-zinc-700 border-zinc-200",
};

function EventAmount({ ev }) {
  const formatted = formatSignedAmount(ev.walletAmount, ev.type, ev.description, ev.title);
  const colorClass = amountColorClass(ev.walletAmount, ev.type, ev.description, ev.title);
  const marginLine = ev.kind === "close" || ev.kind === "square_off" ? formatMarginReturnedLine(ev.description) : null;

  if (formatted === "Neutral") {
    if (ev.kind === "open" || ev.kind === "adjust") {
      if (ev.marginPaid != null) {
        return (
          <span className="text-xs font-semibold tabular-nums text-amber-700 dark:text-amber-400">
            Margin −{fmtMoney(ev.marginPaid)}
          </span>
        );
      }
      return <span className="text-xs font-medium text-zinc-400">Open</span>;
    }
    if (ev.kind === "close") {
      return (
        <div className="flex flex-col items-end gap-0.5">
          <span className={`text-xs font-semibold tabular-nums ${colorClass}`}>+₹0.00</span>
          {marginLine ? <span className="text-[10px] font-medium text-sky-700 dark:text-sky-400">{marginLine}</span> : null}
        </div>
      );
    }
    return <span className="text-xs font-medium text-zinc-400">Filled</span>;
  }

  if (formatted == null) {
    return marginLine ? (
      <span className="text-[10px] font-medium text-sky-700 dark:text-sky-400">{marginLine}</span>
    ) : (
      <span className="text-xs font-medium text-zinc-400">Filled</span>
    );
  }

  return (
    <div className="flex flex-col items-end gap-0.5">
      <span className={`text-xs font-semibold tabular-nums ${colorClass}`}>{formatted}</span>
      {marginLine ? <span className="text-[10px] font-medium text-sky-700 dark:text-sky-400">{marginLine}</span> : null}
    </div>
  );
}

function qtyLotsLabel(pos, refType) {
  const isShare = refType === "stock_position" || refType === "us_stock_position";
  if (isShare) {
    return pos.quantity != null ? `${Number(pos.quantity).toLocaleString("en-IN")} shares` : "—";
  }
  const lots = pos.lots != null ? Number(pos.lots) : null;
  const ls = pos.lotSize != null ? Number(pos.lotSize) : null;
  if (lots == null) return "—";
  const qty = pos.quantity != null ? Number(pos.quantity) : ls != null ? lots * ls : null;
  if (ls != null && qty != null) {
    return `${fmtLots(lots)} lot${lots === 1 ? "" : "s"} × ${ls} = ${qty.toLocaleString("en-IN")} qty`;
  }
  return `${fmtLots(lots)} lot${lots === 1 ? "" : "s"}`;
}

function EventMetrics({ ev, refType }) {
  const isShare = refType === "stock_position" || refType === "us_stock_position";
  const rows = [];

  if (!isShare && ev.lots != null) {
    rows.push({ label: "Lots", value: fmtLots(ev.lots) });
  }
  if (ev.quantity != null) {
    rows.push({
      label: isShare ? "Shares" : "Quantity",
      value: Number(ev.quantity).toLocaleString("en-IN"),
    });
  }
  if (ev.lotSize != null && !isShare) {
    rows.push({ label: "Lot size", value: String(ev.lotSize) });
  }
  if (ev.notional != null) {
    rows.push({ label: "Contract value", value: fmtMoney(ev.notional) });
  }
  if (ev.grossMarginNeeded != null && ev.leverage != null && ev.leverage > 1) {
    rows.push({ label: "Exposure (pre-leverage)", value: fmtMoney(ev.grossMarginNeeded) });
  }
  if (ev.leverage != null && ev.leverage > 1) {
    rows.push({ label: "Leverage", value: `${ev.leverage}x` });
  }
  if (ev.marginPaid != null) {
    rows.push({
      label: ev.isFixedMargin ? "Fixed margin blocked" : "Margin paid (after leverage)",
      value: fmtMoney(ev.marginPaid),
    });
  }

  if (rows.length === 0) return null;

  return (
    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-lg bg-zinc-50 px-2.5 py-2 dark:bg-zinc-900/50">
      {rows.map(({ label, value }) => (
        <div key={label} className="min-w-0">
          <p className="text-[10px] uppercase tracking-wide text-zinc-400">{label}</p>
          <p className="text-[11px] font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">{value}</p>
        </div>
      ))}
    </div>
  );
}

export default function PositionTimelineDrawer({
  open,
  onClose,
  refType,
  refId,
  userId,
  title,
  subtitle,
  clientId,
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState(null);

  const load = useCallback(async () => {
    if (!refType || !refId) return;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ refType, refId: String(refId) });
      if (userId) params.set("userId", String(userId));
      const res = await fetch(`${API_BASE}/api/admin/positions/timeline?${params}`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      const json = await safeJson(res, {});
      if (!res.ok) throw new Error(json.error || "Failed to load timeline");
      setData(json);
    } catch (err) {
      setError(err.message || "Failed to load timeline");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [refType, refId, userId]);

  useEffect(() => {
    if (open) load();
    else {
      setData(null);
      setError("");
    }
  }, [open, load]);

  if (!open) return null;

  const pos = data?.position;
  const events = data?.events || [];

  return (
    <div className="fixed inset-0 z-[10050] flex justify-end">
      <button type="button" className="absolute inset-0 bg-black/40" aria-label="Close timeline" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-lg flex-col bg-white shadow-xl dark:bg-card">
        <div className="flex items-start justify-between border-b border-zinc-200 px-4 py-4 dark:border-border">
          <div className="min-w-0 pr-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Position timeline</p>
            <h2 className="mt-1 truncate text-lg font-bold text-zinc-900 dark:text-foreground">
              {title || pos?.displayName || "Position"}
            </h2>
            {(subtitle || clientId) && (
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                {subtitle && <span>{subtitle}</span>}
                {clientId && <ClientIdBadge clientId={clientId} />}
              </div>
            )}
            {refType && refId && (
              <p className="mt-1 font-mono text-[10px] text-zinc-400">
                {refType} #{refId}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="size-5" />
          </button>
        </div>

        {pos && (
          <div className="border-b border-zinc-100 bg-zinc-50/80 px-4 py-3 text-xs dark:border-border dark:bg-zinc-900/40">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <p className="text-zinc-400">Status</p>
                <p className="font-semibold capitalize text-zinc-800 dark:text-zinc-200">{pos.status || "—"}</p>
              </div>
              <div>
                <p className="text-zinc-400">Side</p>
                <p className="font-semibold text-zinc-800 dark:text-zinc-200">{pos.side || "—"}</p>
              </div>
              <div className="col-span-2">
                <p className="text-zinc-400">Lots / quantity</p>
                <p className="font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">
                  {qtyLotsLabel(pos, refType)}
                </p>
              </div>
              <div>
                <p className="text-zinc-400">Avg price</p>
                <p className="font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">
                  {fmtPrice(pos.avgPrice, refType)}
                </p>
              </div>
              <div>
                <p className="text-zinc-400">Total margin used</p>
                <p className="font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">
                  {fmtMoney(pos.marginUsed)}
                </p>
              </div>
              <div>
                <p className="text-zinc-400">Opened</p>
                <p className="font-medium text-zinc-700 dark:text-zinc-300">{fmtDate(pos.createdAt)}</p>
              </div>
              {pos.lastAddedAt && pos.lastAddedAt !== pos.createdAt && (
                <div>
                  <p className="text-zinc-400">Last added</p>
                  <p className="font-medium text-zinc-700 dark:text-zinc-300">{fmtDate(pos.lastAddedAt)}</p>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-4 py-4">
          {loading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="size-6 animate-spin text-zinc-400" />
            </div>
          ) : error ? (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          ) : events.length === 0 ? (
            <p className="py-12 text-center text-sm text-zinc-400">No activity logged for this position yet.</p>
          ) : (
            <ol className="relative space-y-0 border-l-2 border-zinc-200 pl-5 dark:border-border">
              {events.map((ev, i) => (
                <li key={ev.id || i} className="relative pb-6 last:pb-0">
                  <span className="absolute -left-[1.35rem] top-1 flex size-3 rounded-full border-2 border-white bg-primary dark:border-card" />
                  <div className="rounded-xl border border-zinc-200 bg-white p-3 shadow-sm dark:border-border dark:bg-zinc-900/30">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                            KIND_STYLES[ev.kind] || KIND_STYLES.other
                          }`}
                        >
                          {ev.kind?.replace("_", " ") || "event"}
                        </span>
                        <p className="mt-1 text-sm font-semibold text-zinc-900 dark:text-foreground">{ev.label}</p>
                      </div>
                      <EventAmount ev={ev} />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" />
                        {fmtDate(ev.createdAt)}
                      </span>
                      {ev.price != null && <span>Price {fmtPrice(ev.price, refType)}</span>}
                    </div>
                    <EventMetrics ev={ev} refType={refType} />
                    {ev.description && (
                      <p className="mt-2 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">{ev.description}</p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </aside>
    </div>
  );
}

export { refTypeForPanelKind } from "@/lib/positionTimelineRef";

"use client";

import { useEffect, useState, useMemo } from "react";
import { LineChart, Pencil, RefreshCw, X, XCircle } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { useLtp, useLtpTokens } from "@/hooks/useLtp";
import { useAppSettings } from "@/context/AppSettingsContext";
import { computePositionPnl, positionMarkPrice } from "@/lib/positionMarkPrice";
import UserFilterBar from "@/components/admin/UserFilterBar";
import ClientIdBadge from "@/components/ClientIdBadge";
import {
  AdminPositionOpenedMeta,
  AdminPositionUserCell,
  AdminUserPresenceSummary,
  formatPositionDateTime,
} from "@/components/admin/AdminPositionCells";
import { MarginLevelCell, UserMarginSummary } from "@/components/admin/AdminMarginLevel";
import { useAdminLiveUserMargins } from "@/hooks/useAdminLiveUserMargins";
import SlTpCell from "@/components/admin/SlTpCell";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

export const MARKET_CONFIG = {
  crypto: {
    endpoint: "/api/admin/crypto-positions",
    patchBase: "/api/admin/crypto-positions",
    emptyLabel: "No open crypto positions",
    currency: "INR",
    kind: "crypto",
    qtyField: "lots",
  },
  international: {
    endpoint: "/api/admin/international-positions",
    patchBase: "/api/admin/international-positions",
    emptyLabel: "No open forex / COMEX / indices positions",
    currency: "INR",
    kind: "international",
    qtyField: "lots",
  },
  forex: {
    endpoint: "/api/admin/international-positions",
    patchBase: "/api/admin/international-positions",
    emptyLabel: "No open forex positions",
    currency: "INR",
    kind: "international",
    marketQuery: "forex",
    qtyField: "lots",
  },
  comex: {
    endpoint: "/api/admin/international-positions",
    patchBase: "/api/admin/international-positions",
    emptyLabel: "No open COMEX positions",
    currency: "INR",
    kind: "international",
    marketQuery: "comex",
    qtyField: "lots",
  },
  indices: {
    endpoint: "/api/admin/international-positions",
    patchBase: "/api/admin/international-positions",
    emptyLabel: "No open indices positions",
    currency: "INR",
    kind: "international",
    marketQuery: "indices",
    qtyField: "lots",
  },
  us_stock: {
    endpoint: "/api/admin/us-stock-positions",
    patchBase: "/api/admin/us-stock-positions",
    emptyLabel: "No open US stock positions",
    currency: "INR",
    kind: "us_stock",
    qtyField: "quantity",
  },
};

function fmtMoney(n, currency = "INR") {
  if (n == null || n === "") return "—";
  const num = Number(n);
  if (isNaN(num)) return "—";
  const symbol = currency === "USD" ? "$" : "₹";
  return (
    symbol +
    num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 })
  );
}

function fmtQty(pos) {
  if (pos.lots != null && pos.lotSize != null) {
    const lots = Number(pos.lots);
    const qty = Number(pos.quantity);
    if (Number.isFinite(lots) && Number.isFinite(qty)) {
      return `${lots} lot (${qty})`;
    }
  }
  return pos.quantity != null ? String(pos.quantity) : "—";
}

export function EditModal({ position, config, onClose, onSaved }) {
  const usesLots = config.qtyField === "lots";
  const [qty, setQty] = useState(String(usesLots ? position.lots ?? "" : position.quantity ?? ""));
  const [avgPrice, setAvgPrice] = useState(String(position.avgPrice ?? ""));
  const [marginUsed, setMarginUsed] = useState(String(position.marginUsed ?? 0));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async () => {
    setSubmitting(true);
    setError("");
    try {
      const qtyNum = Number(qty);
      const avgNum = Number(avgPrice);
      const marginNum = Number(marginUsed);

      if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
        setError(usesLots ? "Lots must be a positive number" : "Quantity must be a positive number");
        return;
      }
      if (!usesLots && (!Number.isInteger(qtyNum) || qtyNum !== Math.floor(qtyNum))) {
        setError("Quantity must be a positive integer");
        return;
      }
      if (avgNum <= 0 || !Number.isFinite(avgNum)) {
        setError("Avg price must be a positive number");
        return;
      }
      if (marginNum < 0 || !Number.isFinite(marginNum)) {
        setError("Margin used must be zero or positive");
        return;
      }

      const body = usesLots
        ? { lots: qtyNum, avgPrice: avgNum, marginUsed: marginNum }
        : { quantity: Math.floor(qtyNum), avgPrice: avgNum, marginUsed: marginNum };

      const res = await fetch(`${API_BASE}${config.patchBase}/${position.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify(body),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        setError(data.error || "Failed to update position");
        return;
      }
      onSaved();
      onClose();
    } catch {
      setError("Network error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-zinc-900">Edit Position</h3>
            <p className="text-sm text-zinc-500 mt-0.5">{position.displayName}</p>
            <div className="text-xs text-zinc-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span>{position.userName || position.userEmail}</span>
              <ClientIdBadge clientId={position.clientId} textClassName="font-mono text-[10px] font-semibold text-primary" />
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-zinc-600">
            <X className="size-5" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">
              {usesLots ? "Lots" : "Quantity"}
            </label>
            <input
              type="number"
              min={usesLots ? "0.0001" : "1"}
              step={usesLots ? "any" : "1"}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">Avg Price (₹)</label>
            <input
              type="number"
              min="0.0001"
              step="any"
              value={avgPrice}
              onChange={(e) => setAvgPrice(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">Margin Used (₹)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={marginUsed}
              onChange={(e) => setMarginUsed(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
            />
          </div>
        </div>

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={submitting}
            className="flex-1 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
          >
            {submitting ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function CloseModal({ position, config, onClose, onSaved }) {
  const usesLots = config.qtyField === "lots";
  const availableQty = Number(usesLots ? position.lots : position.quantity) || 0;
  const [qty, setQty] = useState(String(availableQty || ""));
  const [price, setPrice] = useState(position.ltp != null ? String(position.ltp) : "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const closeLabel = position.side === "SELL" ? "Cover short" : "Sell long";

  const handleClose = async () => {
    setSubmitting(true);
    setError("");
    try {
      const qtyNum = Number(qty);
      const priceNum = Number(price);

      if (usesLots) {
        if (!(qtyNum > 0) || !Number.isFinite(qtyNum) || qtyNum > availableQty + 1e-9) {
          setError(`Enter lots between 0 and ${availableQty}`);
          return;
        }
      } else {
        const qtyInt = Math.floor(qtyNum);
        if (!Number.isInteger(qtyInt) || qtyInt <= 0 || qtyInt > availableQty) {
          setError(`Enter quantity between 1 and ${availableQty}`);
          return;
        }
      }
      if (!(priceNum > 0) || !Number.isFinite(priceNum)) {
        setError("Price must be a positive number");
        return;
      }

      const body = usesLots
        ? { lots: qtyNum, price: priceNum }
        : { quantity: Math.floor(qtyNum), price: priceNum };

      const res = await fetch(`${API_BASE}${config.patchBase}/${position.id}/close`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify(body),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        setError(data.error || "Failed to close position");
        return;
      }
      onSaved();
      onClose();
    } catch {
      setError("Network error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-zinc-900">Close Position</h3>
            <p className="text-sm text-zinc-500 mt-0.5">{position.displayName}</p>
            <div className="text-xs text-zinc-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span>{position.userName || position.userEmail}</span>
              <ClientIdBadge clientId={position.clientId} textClassName="font-mono text-[10px] font-semibold text-primary" />
              <span>· {position.side}</span>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-zinc-600">
            <X className="size-5" />
          </button>
        </div>

        <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 mb-4">
          Admin close bypasses market hours. P&amp;L will be settled on the user&apos;s wallet ({closeLabel}).
        </p>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">
              {usesLots ? `Lots to close (max ${availableQty})` : `Quantity to close (max ${availableQty})`}
            </label>
            <input
              type="number"
              min={usesLots ? "0.0001" : "1"}
              max={availableQty}
              step={usesLots ? "any" : "1"}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">Exit price (₹)</label>
            <input
              type="number"
              min="0.0001"
              step="any"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder={position.ltp != null ? String(position.ltp) : "Enter price"}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
            />
            {position.ltp != null && (
              <button
                type="button"
                onClick={() => setPrice(String(position.ltp))}
                className="mt-1 text-xs text-primary hover:underline"
              >
                Use live LTP ({fmtMoney(position.ltp, config.currency)})
              </button>
            )}
          </div>
        </div>

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="flex-1 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
          >
            {submitting ? "Closing…" : "Close Position"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ActionButtons({ pos, onEdit, onClose }) {
  return (
    <div className="flex items-center justify-end gap-1.5">
      <button
        type="button"
        onClick={() => onEdit(pos)}
        className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
        title="Edit position"
      >
        <Pencil className="size-3.5" />
        Edit
      </button>
      <button
        type="button"
        onClick={() => onClose(pos)}
        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
        title="Close position"
      >
        <XCircle className="size-3.5" />
        Close
      </button>
    </div>
  );
}

export function MarketPositionsPanel({ market = "crypto", embedded = false, title }) {
  const config = MARKET_CONFIG[market] || MARKET_CONFIG.crypto;
  const [positions, setPositions] = useState([]);
  const [usersWithPositions, setUsersWithPositions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [editPosition, setEditPosition] = useState(null);
  const [closePosition, setClosePosition] = useState(null);
  const [marginRefreshKey, setMarginRefreshKey] = useState(0);
  const { getLtp, getBid, getAsk } = useLtp();
  const appSettings = useAppSettings();
  const priceDeps = { getLtp, getBid, getAsk, appSettings };

  const tokensList = useMemo(() => {
    return positions.map((p) => String(p.instrumentToken || "").trim()).filter(Boolean);
  }, [positions]);
  useLtpTokens(tokensList);

  const fetchPositions = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (selectedUserId) params.set("user_id", selectedUserId);
    if (config.marketQuery) params.set("market", config.marketQuery);
    const qs = params.toString();
    fetch(`${API_BASE}${config.endpoint}${qs ? `?${qs}` : ""}`, {
      headers: { Authorization: `Bearer ${token()}` },
    })
      .then((r) => safeJson(r, { positions: [], usersWithPositions: [] }))
      .then((d) => {
        setPositions(d.positions || []);
        setUsersWithPositions(d.usersWithPositions || []);
      })
      .catch(() => {
        setPositions([]);
        setUsersWithPositions([]);
      })
      .finally(() => setLoading(false));
  };

  const handlePositionsSaved = () => {
    fetchPositions();
    setMarginRefreshKey((k) => k + 1);
  };

  useEffect(() => {
    fetchPositions();
  }, [selectedUserId, market]);

  const positionsWithLivePnl = useMemo(() => {
    return positions.map((pos) => {
      const enriched = {
        ...pos,
        kind: pos.kind || config.kind,
        lots: pos.lots,
        lotSize: pos.lotSize,
      };
      const pnl = computePositionPnl(enriched, priceDeps);
      const ltp = positionMarkPrice(enriched, priceDeps);
      const ltpNum = ltp != null && !isNaN(Number(ltp)) ? Number(ltp) : pos.ltp ?? null;
      return { ...enriched, pnl: pnl ?? pos.pnl ?? null, ltp: ltpNum };
    });
  }, [positions, getLtp, getBid, getAsk, appSettings, config.kind]);

  const liveUsersWithPositions = useAdminLiveUserMargins(usersWithPositions, {
    positions: positionsWithLivePnl,
    fullBook: false,
    refreshKey: marginRefreshKey,
  });

  const selectedUser = selectedUserId
    ? liveUsersWithPositions.find((u) => u.userId === selectedUserId)
    : null;

  const totalPnl = useMemo(() => {
    let sum = 0;
    for (const pos of positionsWithLivePnl) {
      if (pos.pnl != null && !isNaN(pos.pnl)) sum += pos.pnl;
    }
    return sum;
  }, [positionsWithLivePnl]);

  const currency = config.currency;

  const userMarginById = useMemo(() => {
    const map = new Map();
    for (const u of liveUsersWithPositions) {
      map.set(Number(u.userId), u);
    }
    return map;
  }, [liveUsersWithPositions]);

  return (
    <div>
      {!embedded && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-zinc-900">{title || "Market Positions"}</h1>
            <p className="text-sm text-zinc-500 mt-1">Open positions across all users</p>
          </div>
          <button
            onClick={fetchPositions}
            disabled={loading}
            className="flex items-center gap-2 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      )}

      <UserFilterBar
        className="mb-6"
        users={liveUsersWithPositions}
        selectedUserId={selectedUserId}
        onSelect={setSelectedUserId}
        allLabel="All"
        emptyMessage="No users with open positions"
        loading={loading}
        showPresence
      />

      {(selectedUser || (selectedUserId == null && positionsWithLivePnl.length > 0)) && (
        <div className="mb-6 rounded-xl border border-zinc-200 bg-card p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">
                {selectedUser ? "Total PnL (Live)" : "Total PnL (All Users, Live)"}
              </p>
              <p className={`text-xl font-bold ${totalPnl >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                {fmtMoney(totalPnl, currency)}
              </p>
            </div>
            {selectedUser?.lossLimitPercent != null && selectedUser.lossLimitPercent > 0 && (
              <div>
                <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">Liquidation Level</p>
                <p className="text-xl font-bold text-zinc-900">{selectedUser.lossLimitPercent}%</p>
                <p className="text-xs text-zinc-500 mt-0.5">Margin level auto-close threshold</p>
              </div>
            )}
            {selectedUser && <UserMarginSummary user={selectedUser} />}
            {selectedUser && <AdminUserPresenceSummary user={selectedUser} />}
          </div>
        </div>
      )}

      <div className="rounded-xl bg-card border border-zinc-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : positionsWithLivePnl.length === 0 ? (
          <div className="py-16 text-center text-zinc-500">
            <LineChart className="size-12 mx-auto mb-3 text-zinc-300" />
            <p>{config.emptyLabel}</p>
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/80">
                    {selectedUserId == null && (
                      <th className="text-left px-4 py-3 font-semibold text-zinc-700">User</th>
                    )}
                    {selectedUserId == null && (
                      <th className="text-right px-4 py-3 font-semibold text-zinc-700">Margin lvl</th>
                    )}
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">Opened</th>
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">Instrument</th>
                    {config.kind === "international" && (
                      <th className="text-left px-4 py-3 font-semibold text-zinc-700">Market</th>
                    )}
                    <th className="text-center px-4 py-3 font-semibold text-zinc-700">Side</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">Qty</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">Avg Price</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">Margin</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">LTP</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">PnL</th>
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700 min-w-[120px]">SL / TP Status</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {positionsWithLivePnl.map((pos) => (
                    <tr key={pos.id} className="border-b border-zinc-100 last:border-b-0 hover:bg-zinc-50/50">
                      {selectedUserId == null && (
                        <td className="px-4 py-3 text-zinc-700">
                          <AdminPositionUserCell pos={pos} />
                        </td>
                      )}
                      {selectedUserId == null && (
                        <td className="px-4 py-3 text-right">
                          <MarginLevelCell user={userMarginById.get(Number(pos.userId))} compact />
                        </td>
                      )}
                      <td className="px-4 py-3 text-zinc-600 text-xs whitespace-nowrap">
                        {formatPositionDateTime(pos.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-medium text-zinc-900">{pos.displayName}</td>
                      {config.kind === "international" && (
                        <td className="px-4 py-3 text-zinc-600 uppercase text-xs font-medium">
                          {pos.market}
                        </td>
                      )}
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`rounded px-1.5 py-0.5 text-xs font-medium ${
                            pos.side === "BUY"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-red-100 text-red-700"
                          }`}
                        >
                          {pos.side}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmtQty(pos)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {fmtMoney(pos.avgPrice, currency)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {fmtMoney(pos.marginUsed, "INR")}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {fmtMoney(pos.ltp, currency)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right tabular-nums font-medium ${
                          pos.pnl != null
                            ? pos.pnl >= 0
                              ? "text-emerald-600"
                              : "text-red-600"
                            : "text-zinc-400"
                        }`}
                      >
                        {pos.pnl != null ? fmtMoney(pos.pnl, currency) : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <SlTpCell
                          pendingGtt={pos.pendingGtt}
                          slTpLabel={pos.slTpLabel}
                          slTpEnabled={pos.slTpEnabled}
                          slTpTypeLabel={pos.slTpTypeLabel}
                          hasTp={pos.hasTp}
                          hasSl={pos.hasSl}
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <ActionButtons pos={pos} onEdit={setEditPosition} onClose={setClosePosition} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-zinc-100">
              {positionsWithLivePnl.map((pos) => (
                <div key={pos.id} className="p-4 space-y-2">
                  {selectedUserId == null && (
                    <div className="text-xs text-zinc-500">
                      <AdminPositionUserCell pos={pos} nameClassName="font-medium text-zinc-700" />
                    </div>
                  )}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-zinc-900">{pos.displayName}</p>
                      <AdminPositionOpenedMeta createdAt={pos.createdAt} className="mt-0.5" />
                      <p className="text-xs text-zinc-500">
                        {pos.market ? String(pos.market).toUpperCase() + " · " : ""}
                        {pos.side} · {fmtQty(pos)}
                      </p>
                    </div>
                    <p
                      className={`text-sm font-semibold tabular-nums ${
                        pos.pnl != null
                          ? pos.pnl >= 0
                            ? "text-emerald-600"
                            : "text-red-600"
                          : "text-zinc-400"
                      }`}
                    >
                      {pos.pnl != null ? fmtMoney(pos.pnl, currency) : "—"}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
                    <span>Avg {fmtMoney(pos.avgPrice, currency)}</span>
                    <span>LTP {fmtMoney(pos.ltp, currency)}</span>
                    <ActionButtons pos={pos} onEdit={setEditPosition} onClose={setClosePosition} />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {editPosition && (
        <EditModal
          position={editPosition}
          config={config}
          onClose={() => setEditPosition(null)}
          onSaved={handlePositionsSaved}
        />
      )}
      {closePosition && (
        <CloseModal
          position={closePosition}
          config={config}
          onClose={() => setClosePosition(null)}
          onSaved={handlePositionsSaved}
        />
      )}
    </div>
  );
}

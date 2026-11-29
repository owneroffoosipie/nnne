"use client";

import { useEffect, useState, useMemo } from "react";
import { BarChart3, Pencil, RefreshCw, User, X, XCircle } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { useLtp, useLtpTokens } from "@/hooks/useLtp";
import { useAppSettings } from "@/context/AppSettingsContext";
import { computePositionPnl, positionMarkPrice } from "@/lib/positionMarkPrice";
import UserFilterBar from "@/components/admin/UserFilterBar";
import {
  OPTION_LOT_STEP,
  parseOptionLots,
  formatOptionLots,
  lotsWithinMax,
  isValidLotStep,
  isAllowedLotInput,
  LOT_STEP_ERROR,
} from "@/lib/optionLots";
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

function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num) ? "—" : "₹" + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function computePnl(pos, deps) {
  return computePositionPnl(pos, deps);
}

export function EditModal({ position, onClose, onSaved }) {
  const [lots, setLots] = useState(formatOptionLots(position.lots ?? ""));
  const [avgPrice, setAvgPrice] = useState(String(position.avgPrice ?? ""));
  const [brokerage, setBrokerage] = useState(String(position.brokerage ?? 0));
  const [marginUsed, setMarginUsed] = useState(String(position.marginUsed ?? 0));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const lotSize = Number(position.lotSize) || 1;

  const handleSave = async () => {
    setSubmitting(true);
    setError("");
    try {
      const lotsNum = parseOptionLots(lots);
      const avgNum = Number(avgPrice);
      const brokerageNum = Number(brokerage);
      const marginNum = Number(marginUsed);
      if (lotsNum <= 0) {
        setError("Lots must be a positive number (e.g. 0.1, 1, 2.5)");
        return;
      }
      if (avgNum <= 0 || !Number.isFinite(avgNum)) {
        setError("Avg price must be a positive number");
        return;
      }
      if (brokerageNum < 0 || !Number.isFinite(brokerageNum)) {
        setError("Brokerage must be zero or positive");
        return;
      }
      if (marginNum < 0 || !Number.isFinite(marginNum)) {
        setError("Margin used must be zero or positive");
        return;
      }

      const res = await fetch(`${API_BASE}/api/admin/option-positions/${position.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({
          lots: lotsNum,
          avgPrice: avgNum,
          brokerage: brokerageNum,
          marginUsed: marginNum,
        }),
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
          <button onClick={onClose} className="text-zinc-400 hover:text-zinc-600">
            <X className="size-5" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">Lots</label>
            <input
              type="text"
              inputMode="decimal"
              value={lots}
              onChange={(e) => {
                const val = e.target.value;
                if (isAllowedLotInput(val)) setLots(val);
              }}
              onBlur={() => setLots((prev) => formatOptionLots(prev))}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
            />
            {parseOptionLots(lots) > 0 && (
              <p className="mt-1 text-[11px] text-zinc-500">
                ≈ {(parseOptionLots(lots) * lotSize).toLocaleString("en-IN")} quantity (shares)
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">Avg Price (₹)</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={avgPrice}
              onChange={(e) => setAvgPrice(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">Brokerage (₹)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={brokerage}
              onChange={(e) => setBrokerage(e.target.value)}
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
            onClick={onClose}
            className="flex-1 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={submitting}
            className="flex-1 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90 disabled:opacity-60"
          >
            {submitting ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function CloseModal({ position, onClose, onSaved }) {
  const availableLots = Number(position.lots) || 0;
  const [lots, setLots] = useState(formatOptionLots(availableLots));
  const [price, setPrice] = useState(position.ltp != null ? String(position.ltp) : "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleClose = async () => {
    setSubmitting(true);
    setError("");
    try {
      const lotsNum = parseOptionLots(lots);
      const priceNum = Number(price);
      if (!isValidLotStep(lotsNum)) {
        setError(LOT_STEP_ERROR);
        return;
      }
      if (!lotsWithinMax(lotsNum, availableLots)) {
        setError(`Enter lots between ${OPTION_LOT_STEP} and ${formatOptionLots(availableLots)}`);
        return;
      }
      if (priceNum <= 0 || !Number.isFinite(priceNum)) {
        setError("Price must be a positive number");
        return;
      }

      const res = await fetch(`${API_BASE}/api/admin/option-positions/${position.id}/close`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ lots: lotsNum, price: priceNum }),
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
          <button onClick={onClose} className="text-zinc-400 hover:text-zinc-600">
            <X className="size-5" />
          </button>
        </div>

        <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 mb-4">
          Admin close bypasses market hours. P&amp;L and exit charges will be settled on the user&apos;s wallet.
        </p>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">
              Lots to close (max {formatOptionLots(availableLots)})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={lots}
              onChange={(e) => {
                const val = e.target.value;
                if (isAllowedLotInput(val)) setLots(val);
              }}
              onBlur={() => setLots((prev) => {
                const n = parseOptionLots(prev);
                if (n <= 0) return formatOptionLots(availableLots);
                if (n > availableLots) return formatOptionLots(availableLots);
                return formatOptionLots(n);
              })}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">Exit price (₹)</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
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
                Use live LTP ({fmt(position.ltp)})
              </button>
            )}
          </div>
        </div>

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

        <div className="mt-5 flex gap-2">
          <button
            onClick={onClose}
            className="flex-1 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          >
            Cancel
          </button>
          <button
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
        onClick={() => onEdit(pos)}
        className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
        title="Edit position"
      >
        <Pencil className="size-3.5" />
        Edit
      </button>
      <button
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

export function OptionPositionsPanel({ embedded = false }) {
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
    return positions.map((p) => String(p.instrumentToken).trim()).filter(Boolean);
  }, [positions]);
  useLtpTokens(tokensList);

  const fetchPositions = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (selectedUserId) params.set("user_id", selectedUserId);
    const qs = params.toString();
    fetch(`${API_BASE}/api/admin/option-positions${qs ? `?${qs}` : ""}`, {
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
  }, [selectedUserId]);

  const filteredPositions = positions;

  const positionsWithLivePnl = useMemo(() => {
    return filteredPositions.map((pos) => {
      const pnl = computePnl(pos, priceDeps);
      const ltp = positionMarkPrice(pos, priceDeps);
      const ltpNum = ltp != null && !isNaN(Number(ltp)) ? Number(ltp) : null;
      return { ...pos, pnl: pnl ?? pos.pnl ?? null, ltp: ltpNum ?? pos.ltp ?? null };
    });
  }, [filteredPositions, getLtp, getBid, getAsk, appSettings]);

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

  const lossLimitPercent = selectedUser?.lossLimitPercent ?? null;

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
            <h1 className="text-xl font-bold text-zinc-900">Option Positions</h1>
            <p className="text-sm text-zinc-500 mt-1">Active options positions across all users</p>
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

      {selectedUser && (
        <div className="mb-6 rounded-xl border border-zinc-200 dark:border-border bg-card p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">Total PnL (Live)</p>
              <p className={`text-xl font-bold ${totalPnl >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                {fmt(totalPnl)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">Liquidation Level</p>
              <p className="text-xl font-bold text-zinc-900">
                {lossLimitPercent > 0 ? `${lossLimitPercent}%` : "—"}
              </p>
              <p className="text-xs text-zinc-500 mt-0.5">Margin level auto-close threshold</p>
            </div>
            <UserMarginSummary user={selectedUser} />
            <AdminUserPresenceSummary user={selectedUser} />
          </div>
        </div>
      )}

      {selectedUserId == null && positionsWithLivePnl.length > 0 && (
        <div className="mb-6 rounded-xl border border-zinc-200 dark:border-border bg-card p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">Total PnL (All Users, Live)</p>
              <p className={`text-xl font-bold ${totalPnl >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                {fmt(totalPnl)}
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-xl bg-card border border-zinc-200 dark:border-border shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : positionsWithLivePnl.length === 0 ? (
          <div className="py-16 text-center text-zinc-500">
            <BarChart3 className="size-12 mx-auto mb-3 text-zinc-300" />
            <p>No open option positions</p>
          </div>
        ) : (
          <>
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/80">
                  {selectedUserId == null && <th className="text-left px-4 py-3 font-semibold text-zinc-700">User</th>}
                  {selectedUserId == null && (
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">Margin lvl</th>
                  )}
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">Opened</th>
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">Instrument</th>
                  <th className="text-center px-4 py-3 font-semibold text-zinc-700">Side</th>
                  <th className="text-right px-4 py-3 font-semibold text-zinc-700">Lots</th>
                  <th className="text-right px-4 py-3 font-semibold text-zinc-700">Avg Price</th>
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
                    <td className="px-4 py-3 text-center">
                      <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${
                        pos.side === "BUY" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
                      }`}>
                        {pos.side}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatOptionLots(pos.lots)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmt(pos.avgPrice)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmt(pos.ltp)}</td>
                    <td className={`px-4 py-3 text-right tabular-nums font-medium ${
                      pos.pnl != null ? (pos.pnl >= 0 ? "text-emerald-600" : "text-red-600") : "text-zinc-400"
                    }`}>
                      {pos.pnl != null ? fmt(pos.pnl) : "—"}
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
                    <td className="px-4 py-3">
                      <ActionButtons pos={pos} onEdit={setEditPosition} onClose={setClosePosition} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="md:hidden divide-y divide-zinc-100">
            {positionsWithLivePnl.map((pos) => (
              <div key={pos.id} className="p-4 space-y-2 text-sm">
                {selectedUserId == null && (
                  <div className="text-xs text-zinc-500">
                    <AdminPositionUserCell pos={pos} nameClassName="font-medium text-zinc-700" />
                  </div>
                )}
                <p className="font-semibold text-zinc-900">{pos.displayName}</p>
                <AdminPositionOpenedMeta createdAt={pos.createdAt} />
                <div className="flex flex-wrap gap-3 text-xs">
                  <span className={`rounded px-1.5 py-0.5 font-medium ${pos.side === "BUY" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`}>{pos.side}</span>
                  <span className="text-zinc-600">{formatOptionLots(pos.lots)} lots</span>
                  <span className="text-zinc-600">Avg {fmt(pos.avgPrice)}</span>
                  <span className="text-zinc-600">LTP {fmt(pos.ltp)}</span>
                </div>
                <p className={`font-bold tabular-nums ${pos.pnl != null ? (pos.pnl >= 0 ? "text-emerald-600" : "text-red-600") : "text-zinc-400"}`}>
                  PnL: {pos.pnl != null ? fmt(pos.pnl) : "—"}
                </p>
                <ActionButtons pos={pos} onEdit={setEditPosition} onClose={setClosePosition} />
              </div>
            ))}
          </div>
          </>
        )}
      </div>

      {editPosition && (
        <EditModal
          position={editPosition}
          onClose={() => setEditPosition(null)}
          onSaved={handlePositionsSaved}
        />
      )}
      {closePosition && (
        <CloseModal
          position={closePosition}
          onClose={() => setClosePosition(null)}
          onSaved={handlePositionsSaved}
        />
      )}
    </div>
  );
}

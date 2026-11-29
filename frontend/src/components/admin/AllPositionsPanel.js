"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Pencil, RefreshCw, Search, XCircle, History } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { useLtp, useLtpTokens } from "@/hooks/useLtp";
import { useAppSettings } from "@/context/AppSettingsContext";
import { computePositionPnl, positionMarkPrice } from "@/lib/positionMarkPrice";
import UserFilterBar from "@/components/admin/UserFilterBar";
import {
  AdminPositionOpenedMeta,
  AdminPositionUserCell,
  AdminUserPresenceSummary,
  formatPositionDateTime,
} from "@/components/admin/AdminPositionCells";
import { MarginLevelCell, UserMarginSummary } from "@/components/admin/AdminMarginLevel";
import { useAdminLiveUserMargins } from "@/hooks/useAdminLiveUserMargins";
import { formatOptionLots } from "@/lib/optionLots";
import {
  EditModal as OptionEditModal,
  CloseModal as OptionCloseModal,
} from "@/components/admin/OptionPositionsPanel";
import {
  EditModal as StockEditModal,
  CloseModal as StockCloseModal,
} from "@/components/admin/StockPositionsPanel";
import {
  EditModal as MarketEditModal,
  CloseModal as MarketCloseModal,
  MARKET_CONFIG,
} from "@/components/admin/MarketPositionsPanel";
import PositionTimelineDrawer from "@/components/admin/PositionTimelineDrawer";
import SlTpCell from "@/components/admin/SlTpCell";
import { refTypeForPanelKind } from "@/lib/positionTimelineRef";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num)
    ? "—"
    : "₹" + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

function marketLabel(pos) {
  if (pos.panelKind === "option") return "Options";
  if (pos.panelKind === "stock") return "Stocks";
  if (pos.panelKind === "crypto") return "Crypto";
  if (pos.panelKind === "us_stock") return "US Stocks";
  if (pos.panelKind === "international") {
    const m = String(pos.market || "").toLowerCase();
    if (m === "forex") return "Forex";
    if (m === "comex") return "COMEX";
    if (m === "indices") return "Indices";
    return "Intl";
  }
  return pos.panelKind || "—";
}

function fmtQty(pos) {
  if (pos.panelKind === "option") return formatOptionLots(pos.lots);
  if (pos.lots != null && pos.lotSize != null) {
    const lots = Number(pos.lots);
    const qty = Number(pos.quantity);
    if (Number.isFinite(lots) && Number.isFinite(qty)) return `${lots} lot (${qty})`;
  }
  if (pos.lots != null) return String(pos.lots);
  return pos.quantity != null ? String(pos.quantity) : "—";
}

function mergeUsers(lists) {
  const map = new Map();
  for (const list of lists) {
    for (const u of list || []) {
      const id = Number(u.userId);
      if (!Number.isFinite(id)) continue;
      if (!map.has(id)) map.set(id, { ...u, userId: id });
      else map.set(id, { ...map.get(id), ...u, userId: id });
    }
  }
  return [...map.values()].sort((a, b) =>
    String(a.userName || a.userEmail || "").localeCompare(String(b.userName || b.userEmail || ""))
  );
}

function ActionButtons({ pos, onEdit, onClose, onTimeline }) {
  return (
    <div className="flex items-center justify-end gap-1.5">
      <button
        type="button"
        onClick={() => onTimeline(pos)}
        className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
        title="View position timeline"
      >
        <History className="size-3.5" />
        Timeline
      </button>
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

function marketConfigFor(pos) {
  if (pos.panelKind === "crypto") return MARKET_CONFIG.crypto;
  if (pos.panelKind === "us_stock") return MARKET_CONFIG.us_stock;
  if (pos.panelKind === "international") {
    const m = String(pos.market || "").toLowerCase();
    return MARKET_CONFIG[m] || MARKET_CONFIG.international;
  }
  return MARKET_CONFIG.crypto;
}

export function AllPositionsPanel({ refreshKey = 0 }) {
  const [rawPositions, setRawPositions] = useState([]);
  const [usersWithPositions, setUsersWithPositions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [selectionMode, setSelectionMode] = useState("single"); // single | multi
  const [selectedUserIds, setSelectedUserIds] = useState([]);
  const [bulkLossLimit, setBulkLossLimit] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkMsg, setBulkMsg] = useState("");
  const [search, setSearch] = useState("");
  const [editPosition, setEditPosition] = useState(null);
  const [closePosition, setClosePosition] = useState(null);
  const [timelineTarget, setTimelineTarget] = useState(null);
  const { getLtp, getBid, getAsk } = useLtp();
  const appSettings = useAppSettings();
  const priceDeps = { getLtp, getBid, getAsk, appSettings };

  const fetchPositions = useCallback(() => {
    setLoading(true);
    const headers = { Authorization: `Bearer ${token()}` };
    Promise.all([
      fetch(`${API_BASE}/api/admin/option-positions`, { headers }).then((r) =>
        safeJson(r, { positions: [], usersWithPositions: [] })
      ),
      fetch(`${API_BASE}/api/admin/stock-positions`, { headers }).then((r) =>
        safeJson(r, { positions: [], usersWithPositions: [] })
      ),
      fetch(`${API_BASE}/api/admin/crypto-positions`, { headers }).then((r) =>
        safeJson(r, { positions: [], usersWithPositions: [] })
      ),
      fetch(`${API_BASE}/api/admin/international-positions`, { headers }).then((r) =>
        safeJson(r, { positions: [], usersWithPositions: [] })
      ),
      fetch(`${API_BASE}/api/admin/us-stock-positions`, { headers }).then((r) =>
        safeJson(r, { positions: [], usersWithPositions: [] })
      ),
    ])
      .then(([opt, stock, crypto, intl, us]) => {
        const rows = [
          ...(opt.positions || []).map((p) => ({
            ...p,
            panelKind: "option",
            kind: "option",
            rowKey: `option-${p.id}`,
          })),
          ...(stock.positions || []).map((p) => ({
            ...p,
            panelKind: "stock",
            kind: "stock",
            rowKey: `stock-${p.id}`,
          })),
          ...(crypto.positions || []).map((p) => ({
            ...p,
            panelKind: "crypto",
            kind: "crypto",
            rowKey: `crypto-${p.id}`,
          })),
          ...(intl.positions || []).map((p) => ({
            ...p,
            panelKind: "international",
            kind: "international",
            rowKey: `intl-${p.id}`,
          })),
          ...(us.positions || []).map((p) => ({
            ...p,
            panelKind: "us_stock",
            kind: "us_stock",
            rowKey: `us-${p.id}`,
          })),
        ];
        setRawPositions(rows);
        setUsersWithPositions(
          mergeUsers([
            opt.usersWithPositions,
            stock.usersWithPositions,
            crypto.usersWithPositions,
            intl.usersWithPositions,
            us.usersWithPositions,
          ])
        );
      })
      .catch(() => {
        setRawPositions([]);
        setUsersWithPositions([]);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    fetchPositions();
  }, [fetchPositions, refreshKey]);

  const tokensList = useMemo(
    () => rawPositions.map((p) => String(p.instrumentToken || "").trim()).filter(Boolean),
    [rawPositions]
  );
  useLtpTokens(tokensList);

  const positionsWithLivePnl = useMemo(() => {
    return rawPositions.map((pos) => {
      const enriched = { ...pos, kind: pos.kind || pos.panelKind };
      const pnl = computePositionPnl(enriched, priceDeps);
      const ltp = positionMarkPrice(enriched, priceDeps);
      const ltpNum = ltp != null && !isNaN(Number(ltp)) ? Number(ltp) : pos.ltp ?? null;
      return { ...enriched, pnl: pnl ?? pos.pnl ?? null, ltp: ltpNum };
    });
  }, [rawPositions, getLtp, getBid, getAsk, appSettings]);

  const liveUsersWithPositions = useAdminLiveUserMargins(usersWithPositions, {
    positions: positionsWithLivePnl,
    fullBook: true,
    refreshKey,
  });

  const userMarginById = useMemo(() => {
    const map = new Map();
    for (const u of liveUsersWithPositions) {
      map.set(Number(u.userId), u);
    }
    return map;
  }, [liveUsersWithPositions]);

  const filteredPositions = useMemo(() => {
    const q = search.trim().toLowerCase();
    // Multi mode: keep all matching rows visible so table checkboxes can select users
    // without hiding unselected rows. Single mode still filters to one user.
    return positionsWithLivePnl.filter((pos) => {
      if (selectionMode === "single" && selectedUserId != null && Number(pos.userId) !== Number(selectedUserId)) {
        return false;
      }
      if (!q) return true;
      const hay = [
        pos.userName,
        pos.userEmail,
        pos.clientId,
        pos.displayName,
        pos.tradingSymbol,
        marketLabel(pos),
        String(pos.userId),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [positionsWithLivePnl, selectedUserId, selectionMode, search]);

  const totalPnl = useMemo(() => {
    let sum = 0;
    for (const pos of filteredPositions) {
      if (pos.pnl != null && !isNaN(pos.pnl)) sum += pos.pnl;
    }
    return sum;
  }, [filteredPositions]);

  const selectedUser =
    selectionMode === "single" && selectedUserId
      ? liveUsersWithPositions.find((u) => Number(u.userId) === Number(selectedUserId))
      : null;

  const selectedUserIdSet = useMemo(
    () => new Set((selectedUserIds || []).map((id) => Number(id))),
    [selectedUserIds]
  );

  const selectedUsersForLossLimit = useMemo(() => {
    if (selectionMode === "single" && selectedUser) return [selectedUser];
    if (selectedUserIds.length === 0) return [];
    const map = new Map(liveUsersWithPositions.map((u) => [Number(u.userId), u]));
    return selectedUserIds
      .map((id) => map.get(Number(id)))
      .filter(Boolean);
  }, [selectionMode, selectedUser, selectedUserIds, liveUsersWithPositions]);

  const currentLossLimitSummary = useMemo(() => {
    if (!selectedUsersForLossLimit.length) return null;
    const values = selectedUsersForLossLimit.map((u) => {
      const n = Number(u.lossLimitPercent);
      return Number.isFinite(n) && n > 0 ? n : null;
    });
    const defined = values.filter((v) => v != null);
    if (!defined.length) {
      return { kind: "none", label: "App default", value: null, values: [] };
    }
    const unique = [...new Set(defined.map((v) => Math.round(v * 100) / 100))];
    if (unique.length === 1 && defined.length === values.length) {
      return { kind: "same", label: `${unique[0]}%`, value: unique[0], values: unique };
    }
    if (unique.length === 1) {
      return {
        kind: "partial",
        label: `${unique[0]}% (some on app default)`,
        value: unique[0],
        values: unique,
      };
    }
    const min = Math.min(...unique);
    const max = Math.max(...unique);
    return {
      kind: "mixed",
      label: `Mixed ${min}%–${max}%`,
      value: null,
      values: unique,
    };
  }, [selectedUsersForLossLimit]);

  const selectionKey = useMemo(
    () => [...selectedUserIds].map(Number).sort((a, b) => a - b).join(","),
    [selectedUserIds]
  );

  // Prefill bulk input from shared current limit when the selection set changes.
  useEffect(() => {
    if (!selectionKey) return;
    const users = liveUsersWithPositions.filter((u) =>
      selectedUserIdSet.has(Number(u.userId))
    );
    const vals = users
      .map((u) => Number(u.lossLimitPercent))
      .filter((n) => Number.isFinite(n) && n > 0);
    const unique = [...new Set(vals.map((v) => Math.round(v * 100) / 100))];
    if (unique.length === 1 && vals.length === users.length) {
      setBulkLossLimit(String(unique[0]));
    } else {
      setBulkLossLimit("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when selection membership changes
  }, [selectionKey]);

  const visibleUserIds = useMemo(() => {
    const ids = [];
    const seen = new Set();
    for (const pos of filteredPositions) {
      const id = Number(pos.userId);
      if (!Number.isFinite(id) || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
    return ids;
  }, [filteredPositions]);

  const allVisibleSelected =
    selectionMode === "multi" &&
    visibleUserIds.length > 0 &&
    visibleUserIds.every((id) => selectedUserIdSet.has(id));
  const someVisibleSelected =
    selectionMode === "multi" &&
    visibleUserIds.some((id) => selectedUserIdSet.has(id)) &&
    !allVisibleSelected;

  const selectAllRef = useRef(null);
  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const isUserSelected = (userId) => selectedUserIdSet.has(Number(userId));

  const toggleMultiUser = (userId) => {
    const id = Number(userId);
    if (!Number.isFinite(id)) return;
    setSelectionMode("multi");
    setSelectedUserId(null);
    setSelectedUserIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAllVisible = () => {
    setSelectionMode("multi");
    setSelectedUserId(null);
    setBulkMsg("");
    if (allVisibleSelected) {
      const visible = new Set(visibleUserIds);
      setSelectedUserIds((prev) => prev.filter((id) => !visible.has(Number(id))));
      return;
    }
    setSelectedUserIds((prev) => {
      const next = new Set(prev.map((id) => Number(id)));
      for (const id of visibleUserIds) next.add(id);
      return [...next];
    });
  };

  const applyBulkLossLimit = async () => {
    if (selectedUserIds.length === 0) {
      setBulkMsg("Select at least one user");
      return;
    }
    const raw = String(bulkLossLimit).trim();
    let loss_limit_percent = null;
    if (raw !== "") {
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0 || n > 1000) {
        setBulkMsg("Loss limit must be 0–1000, or blank for app default");
        return;
      }
      loss_limit_percent = n;
    }
    setBulkSaving(true);
    setBulkMsg("");
    try {
      const res = await fetch(`${API_BASE}/api/admin/users/bulk-wallet`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token()}`,
        },
        body: JSON.stringify({ user_ids: selectedUserIds, loss_limit_percent }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        setBulkMsg(data.error || "Failed to update loss limits");
        return;
      }
      const applied =
        data.loss_limit_percent != null && data.loss_limit_percent !== ""
          ? Number(data.loss_limit_percent)
          : null;
      const appliedLabel =
        applied != null && Number.isFinite(applied) && applied > 0
          ? `${applied}%`
          : "app default";

      // Reflect new limit immediately on selected users in this panel.
      const idSet = new Set(selectedUserIds.map((id) => Number(id)));
      setUsersWithPositions((prev) =>
        (prev || []).map((u) =>
          idSet.has(Number(u.userId))
            ? {
                ...u,
                lossLimitPercent:
                  applied != null && Number.isFinite(applied) && applied > 0
                    ? applied
                    : u.lossLimitPercent,
              }
            : u
        )
      );
      if (applied != null && Number.isFinite(applied) && applied > 0) {
        setBulkLossLimit(String(applied));
      } else {
        setBulkLossLimit("");
      }
      setBulkMsg(
        `Updated loss limit for ${data.updated ?? selectedUserIds.length} user(s). Current: ${appliedLabel}`
      );
      fetchPositions();
    } catch {
      setBulkMsg("Network error");
    } finally {
      setBulkSaving(false);
    }
  };

  const handleLossLimitSaved = (userId, displayPct) => {
    const id = Number(userId);
    setUsersWithPositions((prev) =>
      (prev || []).map((u) =>
        Number(u.userId) === id
          ? {
              ...u,
              lossLimitPercent:
                displayPct != null && Number(displayPct) > 0 ? Number(displayPct) : null,
            }
          : u
      )
    );
    if (
      selectedUserIds.length === 1 &&
      Number(selectedUserIds[0]) === id &&
      displayPct != null &&
      Number(displayPct) > 0
    ) {
      setBulkLossLimit(String(displayPct));
    }
  };

  const openTimeline = (pos) => {
    const refType = refTypeForPanelKind(pos.panelKind || pos.kind);
    if (!refType || !pos.id) return;
    setTimelineTarget({
      refType,
      refId: pos.id,
      userId: pos.userId,
      title: pos.displayName,
      subtitle: [pos.userName, pos.side].filter(Boolean).join(" · "),
      clientId: pos.clientId,
    });
  };

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="relative w-full lg:max-w-md">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search user, client ID, instrument…"
            className="w-full rounded-lg border border-zinc-200 bg-white py-2.5 pl-10 pr-3 text-sm text-zinc-900 outline-none focus:border-primary dark:border-border dark:bg-zinc-900/80 dark:text-foreground"
          />
        </div>
        <button
          type="button"
          onClick={fetchPositions}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60"
        >
          <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
          Refresh list
        </button>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-4">
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Select users</p>
        <label className="inline-flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
          <input
            type="radio"
            name="positions-user-mode"
            checked={selectionMode === "single"}
            onChange={() => {
              setSelectionMode("single");
              setSelectedUserIds([]);
              setBulkMsg("");
            }}
            className="accent-primary"
          />
          Single user
        </label>
        <label className="inline-flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
          <input
            type="radio"
            name="positions-user-mode"
            checked={selectionMode === "multi"}
            onChange={() => {
              setSelectionMode("multi");
              setSelectedUserId(null);
              setBulkMsg("");
            }}
            className="accent-primary"
          />
          Multi user at once
        </label>
        {selectedUserIds.length > 0 ? (
          <span className="text-xs font-medium text-primary tabular-nums">
            {selectedUserIds.length} selected
          </span>
        ) : (
          <span className="text-xs text-zinc-400">
            Use row checkboxes or Select All in the table
          </span>
        )}
      </div>

      <UserFilterBar
        className="mb-4"
        users={liveUsersWithPositions}
        selectedUserId={selectedUserId}
        onSelect={setSelectedUserId}
        selectionMode={selectionMode}
        selectedUserIds={selectedUserIds}
        onToggleUserId={toggleMultiUser}
        onSelectAllUsers={(ids) => {
          setSelectionMode("multi");
          setSelectedUserId(null);
          setSelectedUserIds((prev) => {
            const next = new Set(prev);
            for (const id of ids) next.add(Number(id));
            return [...next];
          });
        }}
        onClearMulti={() => {
          setSelectedUserIds([]);
          setBulkMsg("");
        }}
        allLabel="All users"
        emptyMessage="No users with open positions"
        loading={loading}
        hideSearch
        showPresence
        editableLossLimit
        onLossLimitSaved={handleLossLimitSaved}
      />

      {(selectionMode === "multi" || selectedUserIds.length > 0) && (
        <div className="mb-6 rounded-xl border border-zinc-200 dark:border-border bg-card p-4 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <label className="block text-xs font-medium uppercase tracking-wide text-zinc-500 mb-1.5">
                Max open loss / liquidation level (%)
              </label>
              <input
                type="number"
                min="0"
                max="1000"
                step="0.1"
                value={bulkLossLimit}
                onChange={(e) => setBulkLossLimit(e.target.value)}
                placeholder="e.g. 80 — blank = app default"
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-primary dark:border-border dark:bg-zinc-900/80 dark:text-foreground"
              />
              <p className="mt-1.5 text-sm text-zinc-700 dark:text-zinc-200">
                Current loss limit:{" "}
                <span className="font-bold tabular-nums text-zinc-900 dark:text-foreground">
                  {currentLossLimitSummary?.label || "—"}
                </span>
                {selectedUserIds.length > 0 ? (
                  <span className="text-xs font-normal text-zinc-400">
                    {" "}
                    · {selectedUserIds.length} selected
                  </span>
                ) : null}
              </p>
              <p className="mt-1 text-[11px] text-zinc-400">
                Enter a new % and Apply to update selected users. Blank uses the app default.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {selectedUserIds.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedUserIds([]);
                    setBulkMsg("");
                  }}
                  className="inline-flex items-center justify-center rounded-lg border border-zinc-200 px-4 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-border dark:text-zinc-200"
                >
                  Clear selection
                </button>
              ) : null}
              <button
                type="button"
                onClick={applyBulkLossLimit}
                disabled={bulkSaving || selectedUserIds.length === 0}
                className="inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {bulkSaving ? "Saving…" : "Apply loss limit"}
              </button>
            </div>
          </div>
          {bulkMsg ? (
            <p className={`mt-2 text-sm ${bulkMsg.startsWith("Updated") ? "text-emerald-600" : "text-red-600"}`}>
              {bulkMsg}
            </p>
          ) : null}
        </div>
      )}

      {(selectedUser || filteredPositions.length > 0) && (
        <div className="mb-6 rounded-xl border border-zinc-200 dark:border-border bg-card p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">
                {selectedUser ? "Total PnL (Live)" : "Total PnL (Filtered, Live)"}
              </p>
              <p className={`text-xl font-bold ${totalPnl >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                {fmt(totalPnl)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">Positions</p>
              <p className="text-xl font-bold text-zinc-900 tabular-nums">{filteredPositions.length}</p>
            </div>
            {(selectedUser || selectedUserIds.length > 0) && currentLossLimitSummary ? (
              <div>
                <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">
                  Current loss limit
                </p>
                <p className="text-xl font-bold text-zinc-900 tabular-nums">
                  {currentLossLimitSummary.label}
                </p>
              </div>
            ) : null}
            <UserMarginSummary user={selectedUser} />
            {selectedUser && <AdminUserPresenceSummary user={selectedUser} />}
          </div>
        </div>
      )}

      <div className="rounded-xl bg-card border border-zinc-200 dark:border-border shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : filteredPositions.length === 0 ? (
          <div className="py-16 text-center text-zinc-500">
            <BarChart3 className="size-12 mx-auto mb-3 text-zinc-300" />
            <p>No open positions match your filters</p>
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/80">
                    <th className="w-10 px-3 py-3 text-left">
                      <input
                        ref={selectAllRef}
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        disabled={visibleUserIds.length === 0}
                        className="size-4 accent-primary cursor-pointer disabled:cursor-not-allowed"
                        title="Select all users in view"
                        aria-label="Select all users in view"
                      />
                    </th>
                    {selectedUserId == null && (
                      <th className="text-left px-4 py-3 font-semibold text-zinc-700">User</th>
                    )}
                    {selectedUserId == null && (
                      <th className="text-right px-4 py-3 font-semibold text-zinc-700">
                        Margin / LL
                      </th>
                    )}
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">Opened</th>
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">Market</th>
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">Instrument</th>
                    <th className="text-center px-4 py-3 font-semibold text-zinc-700">Side</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">Qty</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">Avg Price</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">LTP</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">PnL</th>
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700 min-w-[120px]">SL / TP Status</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPositions.map((pos) => {
                    const rowSelected = isUserSelected(pos.userId);
                    return (
                      <tr
                        key={pos.rowKey}
                        className={`border-b border-zinc-100 last:border-b-0 cursor-pointer transition-colors ${
                          rowSelected
                            ? "bg-primary/10 hover:bg-primary/15"
                            : "hover:bg-zinc-50/50"
                        }`}
                        onClick={() => openTimeline(pos)}
                      >
                        <td
                          className="w-10 px-3 py-3"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={rowSelected}
                            onChange={() => toggleMultiUser(pos.userId)}
                            className="size-4 accent-primary cursor-pointer"
                            aria-label={`Select user ${pos.userName || pos.userId}`}
                          />
                        </td>
                        {selectedUserId == null && (
                          <td className="px-4 py-3 text-zinc-700">
                            <AdminPositionUserCell pos={pos} />
                          </td>
                        )}
                        {selectedUserId == null && (
                          <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                            <MarginLevelCell
                              user={userMarginById.get(Number(pos.userId))}
                              compact
                              editableLossLimit
                              onLossLimitSaved={handleLossLimitSaved}
                            />
                          </td>
                        )}
                        <td className="px-4 py-3 text-zinc-600 text-xs whitespace-nowrap">
                          {formatPositionDateTime(pos.createdAt)}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-600">
                            {marketLabel(pos)}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-zinc-900">{pos.displayName}</td>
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
                        <td className="px-4 py-3 text-right tabular-nums">{fmt(pos.avgPrice)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{fmt(pos.ltp)}</td>
                        <td
                          className={`px-4 py-3 text-right tabular-nums font-medium ${
                            pos.pnl != null
                              ? pos.pnl >= 0
                                ? "text-emerald-600"
                                : "text-red-600"
                              : "text-zinc-400"
                          }`}
                        >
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
                        <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                          <ActionButtons
                            pos={pos}
                            onEdit={setEditPosition}
                            onClose={setClosePosition}
                            onTimeline={openTimeline}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-zinc-100">
              {filteredPositions.map((pos) => {
                const rowSelected = isUserSelected(pos.userId);
                return (
                  <div
                    key={pos.rowKey}
                    className={`p-4 space-y-2 text-sm transition-colors ${
                      rowSelected ? "bg-primary/10" : ""
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={rowSelected}
                        onChange={() => toggleMultiUser(pos.userId)}
                        className="mt-1 size-4 shrink-0 accent-primary cursor-pointer"
                        aria-label={`Select user ${pos.userName || pos.userId}`}
                      />
                      <div className="min-w-0 flex-1 space-y-2">
                        {selectedUserId == null && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                            <AdminPositionUserCell pos={pos} nameClassName="font-medium text-zinc-700" />
                            <MarginLevelCell
                              user={userMarginById.get(Number(pos.userId))}
                              compact
                              editableLossLimit
                              onLossLimitSaved={handleLossLimitSaved}
                            />
                          </div>
                        )}
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-zinc-900">{pos.displayName}</p>
                            <AdminPositionOpenedMeta createdAt={pos.createdAt} className="mt-0.5" />
                            <p className="text-xs text-zinc-500 mt-0.5">
                              {marketLabel(pos)} · {pos.side} · {fmtQty(pos)}
                            </p>
                          </div>
                          <p
                            className={`font-bold tabular-nums ${
                              pos.pnl != null
                                ? pos.pnl >= 0
                                  ? "text-emerald-600"
                                  : "text-red-600"
                                : "text-zinc-400"
                            }`}
                          >
                            {pos.pnl != null ? fmt(pos.pnl) : "—"}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-3 text-xs text-zinc-600">
                          <span>Avg {fmt(pos.avgPrice)}</span>
                          <span>LTP {fmt(pos.ltp)}</span>
                          {pos.slTpEnabled ? (
                            <SlTpCell
                              pendingGtt={pos.pendingGtt}
                              slTpLabel={pos.slTpLabel}
                              slTpEnabled={pos.slTpEnabled}
                              compact
                            />
                          ) : (
                            <span className="text-zinc-400">SL/TP not set</span>
                          )}
                        </div>
                        <ActionButtons
                          pos={pos}
                          onEdit={setEditPosition}
                          onClose={setClosePosition}
                          onTimeline={openTimeline}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {editPosition?.panelKind === "option" && (
        <OptionEditModal
          position={editPosition}
          onClose={() => setEditPosition(null)}
          onSaved={fetchPositions}
        />
      )}
      {editPosition?.panelKind === "stock" && (
        <StockEditModal
          position={editPosition}
          onClose={() => setEditPosition(null)}
          onSaved={fetchPositions}
        />
      )}
      {(editPosition?.panelKind === "crypto" ||
        editPosition?.panelKind === "international" ||
        editPosition?.panelKind === "us_stock") && (
        <MarketEditModal
          position={editPosition}
          config={marketConfigFor(editPosition)}
          onClose={() => setEditPosition(null)}
          onSaved={fetchPositions}
        />
      )}

      {closePosition?.panelKind === "option" && (
        <OptionCloseModal
          position={closePosition}
          onClose={() => setClosePosition(null)}
          onSaved={fetchPositions}
        />
      )}
      {closePosition?.panelKind === "stock" && (
        <StockCloseModal
          position={closePosition}
          onClose={() => setClosePosition(null)}
          onSaved={fetchPositions}
        />
      )}
      {(closePosition?.panelKind === "crypto" ||
        closePosition?.panelKind === "international" ||
        closePosition?.panelKind === "us_stock") && (
        <MarketCloseModal
          position={closePosition}
          config={marketConfigFor(closePosition)}
          onClose={() => setClosePosition(null)}
          onSaved={fetchPositions}
        />
      )}

      <PositionTimelineDrawer
        open={!!timelineTarget}
        onClose={() => setTimelineTarget(null)}
        refType={timelineTarget?.refType}
        refId={timelineTarget?.refId}
        userId={timelineTarget?.userId}
        title={timelineTarget?.title}
        subtitle={timelineTarget?.subtitle}
        clientId={timelineTarget?.clientId}
      />
    </div>
  );
}

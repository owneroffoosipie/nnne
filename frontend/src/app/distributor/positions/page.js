"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  RefreshCw,
  Search,
  BarChart3,
  TrendingUp,
  TrendingDown,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { useLtp, useLtpTokens } from "@/hooks/useLtp";
import { useAppSettings } from "@/context/AppSettingsContext";
import { computePositionPnl, positionMarkPrice } from "@/lib/positionMarkPrice";
import { getDistributorToken } from "@/lib/panelSession";
import UserFilterBar from "@/components/admin/UserFilterBar";
import {
  AdminPositionUserCell,
  AdminUserPresenceSummary,
  formatPositionDateTime,
} from "@/components/admin/AdminPositionCells";

const API_BASE = "";
const token = () => getDistributorToken();

const TABS = [
  { id: "all", label: "All" },
  { id: "option", label: "Options / F&O" },
  { id: "stock", label: "Stocks" },
];

function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num) ? "—" : "₹" + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function pnlColor(pnl) {
  if (pnl == null) return "text-zinc-500";
  const n = Number(pnl);
  if (n > 0) return "text-emerald-600";
  if (n < 0) return "text-red-600";
  return "text-zinc-600";
}

function PositionsTable({ rows, showUser }) {
  if (rows.length === 0) {
    return (
      <div className="py-16 text-center text-zinc-500">
        <BarChart3 className="size-12 mx-auto mb-3 text-zinc-300" />
        <p>No open positions</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-200 bg-zinc-50/80">
            {showUser && <th className="text-left px-4 py-3 font-semibold text-zinc-700">User</th>}
            <th className="text-left px-4 py-3 font-semibold text-zinc-700">Opened</th>
            <th className="text-left px-4 py-3 font-semibold text-zinc-700">Instrument</th>
            <th className="text-left px-4 py-3 font-semibold text-zinc-700">Type</th>
            <th className="text-left px-4 py-3 font-semibold text-zinc-700">Side</th>
            <th className="text-right px-4 py-3 font-semibold text-zinc-700">Qty</th>
            <th className="text-right px-4 py-3 font-semibold text-zinc-700">Avg</th>
            <th className="text-right px-4 py-3 font-semibold text-zinc-700">Mark</th>
            <th className="text-right px-4 py-3 font-semibold text-zinc-700">P&amp;L</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={`${p.kind}-${p.id}`} className="border-b border-zinc-100 hover:bg-zinc-50/50">
              {showUser && (
                <td className="px-4 py-3">
                  <AdminPositionUserCell pos={p} />
                </td>
              )}
              <td className="px-4 py-3 text-zinc-600 text-xs whitespace-nowrap">
                {formatPositionDateTime(p.createdAt)}
              </td>
              <td className="px-4 py-3 font-medium text-zinc-900 max-w-[180px] truncate">{p.displayName}</td>
              <td className="px-4 py-3 capitalize text-zinc-600">{p.kind}</td>
              <td className="px-4 py-3">
                <span className={`text-xs font-semibold ${p.side === "SELL" ? "text-red-600" : "text-emerald-700"}`}>
                  {p.side}
                </span>
              </td>
              <td className="px-4 py-3 text-right tabular-nums">
                {p.kind === "option" ? `${p.lots} lot × ${p.lotSize}` : p.quantity}
              </td>
              <td className="px-4 py-3 text-right tabular-nums">{fmt(p.avgPrice)}</td>
              <td className="px-4 py-3 text-right tabular-nums">{fmt(p.markPrice)}</td>
              <td className={`px-4 py-3 text-right tabular-nums font-semibold ${pnlColor(p.pnl)}`}>
                {p.pnl != null ? (
                  <span className="inline-flex items-center gap-0.5 justify-end">
                    {Number(p.pnl) > 0 ? <TrendingUp className="size-3.5" /> : Number(p.pnl) < 0 ? <TrendingDown className="size-3.5" /> : null}
                    {fmt(p.pnl)}
                  </span>
                ) : (
                  "—"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function DistributorPositionsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const typeParam = searchParams.get("type");
  const [tab, setTab] = useState("all");
  const [positions, setPositions] = useState([]);
  const [usersWithPositions, setUsersWithPositions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [search, setSearch] = useState("");
  const { getLtp, getBid, getAsk } = useLtp();
  const appSettings = useAppSettings();
  const priceDeps = { getLtp, getBid, getAsk, appSettings };

  useEffect(() => {
    if (typeParam === "option" || typeParam === "stock") setTab(typeParam);
  }, [typeParam]);

  const setActiveTab = (id) => {
    setTab(id);
    const url = id === "all" ? "/distributor/positions" : `/distributor/positions?type=${id}`;
    router.replace(url, { scroll: false });
  };

  const fetchPositions = useCallback(() => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (selectedUserId) params.set("user_id", selectedUserId);

    fetch(`${API_BASE}/api/distributor/positions?${params}`, {
      headers: { Authorization: `Bearer ${token()}` },
    })
      .then(async (r) => {
        const d = await safeJson(r, null);
        if (!r.ok) throw new Error(d?.error || "Failed to load positions");
        return d;
      })
      .then((d) => {
        setPositions(d.positions || []);
        setUsersWithPositions(d.usersWithPositions || []);
      })
      .catch((err) => {
        setError(err.message || "Failed to load positions");
        setPositions([]);
      })
      .finally(() => setLoading(false));
  }, [selectedUserId]);

  useEffect(() => {
    fetchPositions();
  }, [fetchPositions]);

  const tokensList = useMemo(
    () => positions.map((p) => String(p.instrumentToken).trim()).filter(Boolean),
    [positions]
  );
  useLtpTokens(tokensList);

  const enriched = useMemo(() => {
    return positions.map((p) => {
      const markPrice = positionMarkPrice(p, priceDeps);
      const pnl = computePositionPnl(p, priceDeps);
      return {
        ...p,
        markPrice: markPrice != null && !isNaN(Number(markPrice)) ? Number(markPrice) : null,
        pnl,
      };
    });
  }, [positions, getLtp, getBid, getAsk, appSettings]);

  const term = search.trim().toLowerCase();
  const byTab = enriched.filter((p) => {
    if (tab === "option" && p.kind !== "option") return false;
    if (tab === "stock" && p.kind !== "stock") return false;
    if (!term) return true;
    return (
      p.displayName?.toLowerCase().includes(term) ||
      p.userName?.toLowerCase().includes(term) ||
      p.userEmail?.toLowerCase().includes(term)
    );
  });

  const optionRows = byTab.filter((p) => p.kind === "option");
  const stockRows = byTab.filter((p) => p.kind === "stock");
  const totalPnl = byTab.reduce((s, p) => s + (Number(p.pnl) || 0), 0);
  const selectedUser = selectedUserId
    ? usersWithPositions.find((u) => Number(u.userId) === Number(selectedUserId))
    : null;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">Positions</h1>
          <p className="text-sm text-zinc-500 mt-1">Open positions for your referred users only (read-only)</p>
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

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              tab === id ? "bg-primary text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mb-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-zinc-200 bg-card p-4">
          <p className="text-xs text-zinc-500 uppercase">Open positions</p>
          <p className="text-2xl font-bold text-zinc-900 mt-1">{byTab.length}</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-card p-4">
          <p className="text-xs text-zinc-500 uppercase">Filtered P&amp;L (mark)</p>
          <p className={`text-2xl font-bold mt-1 tabular-nums ${pnlColor(totalPnl)}`}>{fmt(totalPnl)}</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-card p-4 col-span-2 sm:col-span-1">
          <p className="text-xs text-zinc-500 uppercase">Users with positions</p>
          <p className="text-2xl font-bold text-zinc-900 mt-1">{usersWithPositions.length}</p>
        </div>
      </div>

      <div className="mb-4 space-y-3">
        <UserFilterBar
          users={usersWithPositions}
          selectedUserId={selectedUserId}
          onSelect={setSelectedUserId}
          allLabel="All users"
          label=""
          showPresence
        />
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-zinc-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search instrument or user…"
            className="w-full rounded-lg border border-zinc-200 pl-9 pr-3 py-2 text-sm outline-none focus:border-primary"
          />
        </div>
      </div>

      {selectedUser && (
        <div className="mb-4 rounded-xl border border-zinc-200 bg-card p-4 shadow-sm">
          <AdminUserPresenceSummary user={selectedUser} />
        </div>
      )}

      <p className="mb-3 text-xs text-zinc-500">
        P&amp;L follows admin trading price mode (Bid/Ask or LTP) — same as the user portfolio.
      </p>

      <div className="rounded-xl border border-zinc-200 bg-card shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-16">
            <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : tab === "all" ? (
          <div className="divide-y divide-zinc-200">
            <div className="p-4">
              <h2 className="text-sm font-semibold text-zinc-700 mb-3">Options / F&O ({optionRows.length})</h2>
              <PositionsTable rows={optionRows} showUser={selectedUserId == null} />
            </div>
            <div className="p-4">
              <h2 className="text-sm font-semibold text-zinc-700 mb-3">Stocks ({stockRows.length})</h2>
              <PositionsTable rows={stockRows} showUser={selectedUserId == null} />
            </div>
          </div>
        ) : (
          <div className="p-4">
            <PositionsTable rows={byTab} showUser={selectedUserId == null} />
          </div>
        )}
      </div>
    </div>
  );
}

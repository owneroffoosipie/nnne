"use client";

import { useEffect, useState, useCallback, Fragment } from "react";
import {
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Users,
  Mail,
  Phone,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getDistributorToken } from "@/lib/panelSession";
import OnlineDot, { formatLastSeen } from "@/components/OnlineDot";
import ClientIdBadge from "@/components/ClientIdBadge";

const API_BASE = "";
const token = () => getDistributorToken();

function fmt(n) {
  return Number(n || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

const STATUS_STYLES = {
  pending: "bg-amber-100 text-amber-700",
  approved: "bg-emerald-100 text-emerald-700",
  rejected: "bg-red-100 text-red-600",
};

export default function DistributorUsersPage() {
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [error, setError] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const fetchUsers = useCallback(
    (page = 1) => {
      setLoading(true);
      setError("");
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", "25");
      if (searchTerm.trim()) params.set("search", searchTerm.trim());

      fetch(`${API_BASE}/api/distributor/users?${params}`, {
        headers: { Authorization: `Bearer ${token()}` },
      })
        .then(async (r) => {
          const d = await safeJson(r, null);
          if (!r.ok) throw new Error(d?.error || "Failed to load users");
          return d;
        })
        .then((d) => {
          setUsers(d.users || []);
          setPagination(d.pagination || { page: 1, limit: 25, total: 0, totalPages: 1 });
        })
        .catch((err) => {
          setError(err.message || "Failed to load users");
          setUsers([]);
        })
        .finally(() => setLoading(false));
    },
    [searchTerm]
  );

  useEffect(() => {
    fetchUsers(1);
  }, [fetchUsers]);

  const loadDetail = async (id) => {
    if (expandedId === id) {
      setExpandedId(null);
      setDetail(null);
      return;
    }
    setExpandedId(id);
    setDetailLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/distributor/users/${id}`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Failed to load user");
      setDetail(data);
    } catch {
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSearch = (e) => {
    e?.preventDefault?.();
    setSearchTerm(searchInput);
  };

  const { page, totalPages, total } = pagination;

  const earningsPanel = (u, d) => {
    const stats = d?.stats;
    const rows = d?.earnings || [];
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <p className="text-xs text-zinc-400 uppercase">KYC</p>
            <p className="font-medium capitalize">{d?.user?.kycStatus || u.kycStatus || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-zinc-400 uppercase">Earned today</p>
            <p className="font-medium tabular-nums text-emerald-700">
              ₹{fmt(stats?.earnedToday ?? u.earnedToday)}
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-400 uppercase">Last 3 months</p>
            <p className="font-medium tabular-nums text-violet-700">
              ₹{fmt(stats?.earnedLast3Months ?? u.earnedLast3Months)}
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-400 uppercase">Lifetime from user</p>
            <p className="font-medium tabular-nums">₹{fmt(stats?.earnedTotal ?? u.earnedTotal)}</p>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Brokerage ₹{fmt(stats?.brokerageEarned ?? u.brokerageEarned)} · Loss share ₹
              {fmt(stats?.lossShareEarned ?? u.lossShareEarned)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <div>
            <p className="text-xs text-zinc-400 uppercase">Open options</p>
            <p className="font-medium">{stats?.openOptionPositions ?? 0}</p>
          </div>
          <div>
            <p className="text-xs text-zinc-400 uppercase">Open stocks</p>
            <p className="font-medium">{stats?.openStockPositions ?? 0}</p>
          </div>
          <div>
            <p className="text-xs text-zinc-400 uppercase">Referral used</p>
            <p className="font-medium font-mono">{d?.user?.referredByCode || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-zinc-400 uppercase">Wallet</p>
            <p className="font-medium tabular-nums">₹{fmt(d?.user?.mainWalletBalance ?? u.mainWalletBalance)}</p>
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-2">
            Earnings from this user (last 3 months)
          </p>
          {rows.length === 0 ? (
            <p className="text-sm text-zinc-500">No earnings from this user in the last 3 months</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-zinc-200">
              <table className="min-w-full text-xs">
                <thead>
                  <tr className="bg-zinc-50 text-zinc-600">
                    <th className="text-left px-3 py-2 font-semibold">Date</th>
                    <th className="text-left px-3 py-2 font-semibold">Type</th>
                    <th className="text-left px-3 py-2 font-semibold">Note</th>
                    <th className="text-right px-3 py-2 font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className="border-t border-zinc-100">
                      <td className="px-3 py-2 text-zinc-500 whitespace-nowrap">
                        {row.createdAt
                          ? new Date(row.createdAt).toLocaleString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "—"}
                      </td>
                      <td className="px-3 py-2 capitalize">{row.type}</td>
                      <td className="px-3 py-2 text-zinc-500 max-w-[220px] truncate">{row.note || "—"}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-medium text-emerald-700">
                        +₹{fmt(row.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">Referred Users</h1>
          <p className="text-sm text-zinc-500 mt-1">
            Online status, earnings, and details for each referred user
          </p>
        </div>
        <button
          onClick={() => fetchUsers(page)}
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

      <form onSubmit={handleSearch} className="mb-6 flex flex-col sm:flex-row gap-2 max-w-lg">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-zinc-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search name, email, phone, client ID…"
            className="w-full rounded-lg border border-zinc-200 pl-9 pr-3 py-2 text-sm outline-none focus:border-primary"
          />
        </div>
        <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:opacity-90">
          Search
        </button>
      </form>

      <div className="rounded-xl border border-zinc-200 bg-card shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-16">
            <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : users.length === 0 ? (
          <div className="py-16 text-center text-zinc-500">
            <Users className="size-12 mx-auto mb-3 text-zinc-300" />
            <p>No users found</p>
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/80">
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">Name</th>
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">Contact</th>
                    <th className="text-center px-4 py-3 font-semibold text-zinc-700">Account</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">Today</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">Last 3 mo</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">Lifetime</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <Fragment key={u.id}>
                      <tr
                        className="border-b border-zinc-100 hover:bg-zinc-50/50 cursor-pointer"
                        onClick={() => loadDetail(u.id)}
                      >
                        <td className="px-4 py-3 font-medium text-zinc-900">
                          <div className="flex items-center gap-2">
                            <OnlineDot online={!!u.isOnline} size="md" />
                            <span>{u.name}</span>
                          </div>
                          <div className="mt-0.5 pl-4">
                            <ClientIdBadge clientId={u.clientId} />
                          </div>
                          <p className="text-[11px] font-normal text-zinc-400 mt-0.5 pl-4">
                            {u.isOnline ? "Online now" : `Last seen ${formatLastSeen(u.lastSeenAt)}`}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-zinc-600">
                          <div>{u.email}</div>
                          <div className="text-xs text-zinc-400">{u.phone || "—"}</div>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLES[u.status] || ""}`}>
                            {u.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-emerald-700 font-medium">
                          ₹{fmt(u.earnedToday)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-violet-700 font-medium">
                          ₹{fmt(u.earnedLast3Months)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">₹{fmt(u.earnedTotal)}</td>
                      </tr>
                      {expandedId === u.id && (
                        <tr className="bg-zinc-50/80 border-b border-zinc-100">
                          <td colSpan={6} className="px-4 py-4 text-sm text-zinc-600">
                            {detailLoading ? (
                              <div className="flex items-center gap-2">
                                <div className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                                Loading earnings…
                              </div>
                            ) : detail?.user ? (
                              earningsPanel(u, detail)
                            ) : (
                              <p>Could not load user details</p>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-zinc-100">
              {users.map((u) => (
                <div key={u.id} className="p-4" onClick={() => loadDetail(u.id)}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-zinc-900 flex items-center gap-2">
                        <OnlineDot online={!!u.isOnline} />
                        {u.name}
                      </p>
                      <ClientIdBadge clientId={u.clientId} className="mt-0.5" />
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        {u.isOnline ? "Online now" : `Last seen ${formatLastSeen(u.lastSeenAt)}`}
                      </p>
                      <p className="text-xs text-zinc-500 flex items-center gap-1 mt-0.5">
                        <Mail className="size-3" /> {u.email}
                      </p>
                      {u.phone && (
                        <p className="text-xs text-zinc-500 flex items-center gap-1 mt-0.5">
                          <Phone className="size-3" /> {u.phone}
                        </p>
                      )}
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold capitalize shrink-0 ${STATUS_STYLES[u.status] || ""}`}>
                      {u.status}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <p className="text-[10px] uppercase text-zinc-400">Today</p>
                      <p className="font-medium tabular-nums text-emerald-700">₹{fmt(u.earnedToday)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-zinc-400">3 mo</p>
                      <p className="font-medium tabular-nums text-violet-700">₹{fmt(u.earnedLast3Months)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-zinc-400">Lifetime</p>
                      <p className="font-medium tabular-nums">₹{fmt(u.earnedTotal)}</p>
                    </div>
                  </div>
                  {expandedId === u.id && (
                    <div className="mt-3 pt-3 border-t border-zinc-100">
                      {detailLoading ? (
                        <p className="text-xs text-zinc-500">Loading…</p>
                      ) : detail?.user ? (
                        earningsPanel(u, detail)
                      ) : (
                        <p className="text-xs text-zinc-500">Could not load details</p>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm text-zinc-600">
          <span>
            Page {page} of {totalPages} ({total} users)
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => fetchUsers(page - 1)}
              disabled={page <= 1 || loading}
              className="flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 disabled:opacity-50"
            >
              <ChevronLeft className="size-4" /> Prev
            </button>
            <button
              onClick={() => fetchUsers(page + 1)}
              disabled={page >= totalPages || loading}
              className="flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 disabled:opacity-50"
            >
              Next <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

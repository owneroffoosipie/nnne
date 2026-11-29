"use client";

import { useEffect, useState } from "react";
import { Receipt, Search, ChevronLeft, ChevronRight } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import UserFilterBar from "@/components/admin/UserFilterBar";
import ClientIdBadge from "@/components/ClientIdBadge";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num) ? "—" : "₹" + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDate(s) {
  if (!s) return "—";
  try {
    return new Date(s).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return String(s);
  }
}

const TYPE_LABELS = {
  stock_buy: "Stock Buy",
  stock_sell: "Stock Sell",
  option_buy: "Option Buy",
  option_sell: "Option Sell",
  option_close: "Option Close",
  option_gtt_exec: "Limit Order Executed",
  portfolio_square_off: "Auto square-off (loss limit)",
};

function getAmountColor(amount) {
  if (amount == null) return "text-zinc-600";
  const n = Number(amount);
  if (n > 0) return "text-emerald-600";
  if (n < 0) return "text-red-600";
  return "text-zinc-600";
}

export default function AdminOrdersSection() {
  const [orders, setOrders] = useState([]);
  const [usersWithOrders, setUsersWithOrders] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchInput, setSearchInput] = useState("");

  const fetchOrders = (page = 1) => {
    setLoading(true);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", "20");
    if (selectedUserId) params.set("user_id", selectedUserId);
    if (searchTerm.trim()) params.set("search", searchTerm.trim());
    fetch(`${API_BASE}/api/admin/orders?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token()}` },
    })
      .then((r) => safeJson(r, { orders: [], usersWithOrders: [], pagination: {} }))
      .then((d) => {
        setOrders(d.orders || []);
        setUsersWithOrders(d.usersWithOrders || []);
        setPagination(d.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
      })
      .catch(() => {
        setOrders([]);
        setPagination({ page: 1, limit: 20, total: 0, totalPages: 1 });
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchOrders(1);
  }, [selectedUserId, searchTerm]);

  const handleSearch = (e) => {
    e?.preventDefault?.();
    setSearchTerm(searchInput);
  };

  const goToPage = (page) => {
    if (page < 1 || page > pagination.totalPages) return;
    fetchOrders(page);
  };

  const { page, totalPages, total, limit } = pagination;

  return (
    <div className="space-y-6">
      <form onSubmit={handleSearch} className="relative w-full lg:max-w-md">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search user, client ID, title…"
          className="w-full rounded-lg border border-zinc-200 bg-white py-2.5 pl-10 pr-24 text-sm outline-none focus:border-primary"
        />
        <button
          type="submit"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
        >
          Search
        </button>
      </form>

      <UserFilterBar
        users={usersWithOrders}
        selectedUserId={selectedUserId}
        onSelect={setSelectedUserId}
        allLabel="All users"
        emptyMessage="No users with orders"
        loading={loading}
        alwaysShowSearch
      />

      <div className="rounded-xl bg-card border border-zinc-200 dark:border-border shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : orders.length === 0 ? (
          <div className="py-16 text-center text-zinc-500">
            <Receipt className="size-12 mx-auto mb-3 text-zinc-300" />
            <p>No executed orders found</p>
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
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">Type</th>
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">Title</th>
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">Description</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">Amount</th>
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.id} className="border-b border-zinc-100 last:border-b-0 hover:bg-zinc-50/50">
                      {selectedUserId == null && (
                        <td className="px-4 py-3">
                          <span className="font-medium text-zinc-900">{o.userName || o.userEmail || `User ${o.userId}`}</span>
                          <ClientIdBadge clientId={o.clientId} className="mt-0.5" textClassName="font-mono text-[11px] font-semibold text-primary" />
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <span className="rounded px-1.5 py-0.5 text-xs font-medium bg-zinc-100 text-zinc-700">
                          {TYPE_LABELS[o.type] || o.type}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-zinc-900">{o.title}</td>
                      <td className="px-4 py-3 text-zinc-600 max-w-[240px] truncate" title={o.description}>{o.description}</td>
                      <td className={`px-4 py-3 text-right tabular-nums font-medium ${getAmountColor(o.amount)}`}>{fmt(o.amount)}</td>
                      <td className="px-4 py-3 text-zinc-500 text-xs">{fmtDate(o.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-zinc-200 px-4 py-3">
                <p className="text-sm text-zinc-500">
                  Showing {(page - 1) * limit + 1}–{Math.min(page * limit, total)} of {total}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => goToPage(page - 1)}
                    disabled={page <= 1}
                    className="flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                  >
                    <ChevronLeft className="size-4" />
                    Previous
                  </button>
                  <span className="text-sm text-zinc-600 px-2">Page {page} of {totalPages}</span>
                  <button
                    onClick={() => goToPage(page + 1)}
                    disabled={page >= totalPages}
                    className="flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                  >
                    Next
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

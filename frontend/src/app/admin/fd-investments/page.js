"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Bot, Loader2, X, Search, ChevronRight, Users, TrendingUp, Layers,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import CsvDownloadButton from "@/components/admin/CsvDownloadButton";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

const FREQ_LABELS = { daily: "Daily", weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" };
const INVESTMENT_CSV_COLUMNS = [
  { label: "ID", value: "id" },
  { label: "User", value: "userName" },
  { label: "Email", value: "userEmail" },
  { label: "Phone", value: "userPhone" },
  { label: "Plan", value: "planName" },
  { label: "Principal", value: "amount" },
  { label: "Return %", value: "returnPercentage" },
  { label: "Return Frequency", value: "returnFrequency" },
  { label: "Profit Received", value: "profitReceived" },
  { label: "Payout Count", value: "payoutCount" },
  { label: "Next Payout", value: "nextPayoutAt" },
  { label: "Status", value: "status" },
  { label: "Created At", value: "createdAt" },
];
const USER_SUMMARY_CSV_COLUMNS = [
  { label: "User", value: "userName" },
  { label: "Email", value: "userEmail" },
  { label: "Phone", value: "userPhone" },
  { label: "Investment Count", value: "investmentCount" },
  { label: "Active Principal", value: "activePrincipal" },
  { label: "Total Profit", value: "totalProfit" },
];

function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num) ? "—" : "₹" + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDate(d) {
  if (!d) return "—";
  try {
    return new Date(d).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
}

function StatusBadge({ status }) {
  const active = status === "active";
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
      active ? "bg-emerald-50 text-emerald-700" : "bg-zinc-100 text-zinc-500"
    }`}>
      {status}
    </span>
  );
}

function DetailModal({ investmentId, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!investmentId) return;
    setLoading(true);
    fetch(`${API_BASE}/api/admin/fd-investments/${investmentId}`, {
      headers: { Authorization: `Bearer ${token()}` },
    })
      .then((r) => safeJson(r, {}))
      .then((d) => setData(d))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [investmentId]);

  const inv = data?.investment;
  const payouts = data?.payouts || [];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 flex items-center justify-between border-b border-zinc-200 bg-white px-5 py-4">
          <h2 className="text-base font-bold text-zinc-900">Bot deployment details</h2>
          <button type="button" onClick={onClose} className="flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100">
            <X className="size-4" />
          </button>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="size-6 animate-spin text-primary" />
          </div>
        ) : !inv ? (
          <p className="py-12 text-center text-sm text-zinc-500">Could not load details</p>
        ) : (
          <div className="p-5 space-y-5">
            <div className="rounded-lg bg-zinc-50 p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-zinc-500">User</span>
                <span className="font-medium text-zinc-900 text-right">{inv.userName || "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Contact</span>
                <span className="text-zinc-700 text-right text-xs">{inv.userEmail || inv.userPhone || "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Plan</span>
                <span className="font-medium text-zinc-900">{inv.planName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Principal</span>
                <span className="font-semibold tabular-nums">{fmt(inv.amount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Return</span>
                <span>{inv.returnPercentage}% · {FREQ_LABELS[inv.returnFrequency] || inv.returnFrequency}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Per payout</span>
                <span className="tabular-nums">{fmt(inv.interestPerPeriod)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Profit received</span>
                <span className="font-semibold text-emerald-700 tabular-nums">{fmt(inv.profitReceived)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Payouts</span>
                <span>{inv.payoutCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Started</span>
                <span className="text-xs">{fmtDate(inv.startedAt)}</span>
              </div>
              {inv.status === "active" ? (
                <div className="flex justify-between">
                  <span className="text-zinc-500">Next payout</span>
                  <span className="text-xs">{fmtDate(inv.nextPayoutAt)}</span>
                </div>
              ) : (
                <div className="flex justify-between">
                  <span className="text-zinc-500">Closed</span>
                  <span className="text-xs">{fmtDate(inv.closedAt)}</span>
                </div>
              )}
              <div className="flex justify-between pt-1">
                <span className="text-zinc-500">Status</span>
                <StatusBadge status={inv.status} />
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-2">Transaction history</h3>
              {payouts.length === 0 ? (
                <p className="text-sm text-zinc-400 py-4 text-center">No transactions yet</p>
              ) : (
                <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 overflow-hidden">
                  {payouts.map((p) => (
                    <div key={p.id} className="flex items-start justify-between gap-3 px-3 py-2.5 text-sm bg-white">
                      <div className="min-w-0">
                        <p className="font-medium text-zinc-800 truncate">{p.title}</p>
                        <p className="text-xs text-zinc-500 truncate">{p.description}</p>
                        <p className="text-[10px] text-zinc-400 mt-0.5">{fmtDate(p.createdAt)}</p>
                      </div>
                      <span className={`shrink-0 tabular-nums font-semibold ${p.amount >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                        {p.amount >= 0 ? "+" : ""}{fmt(p.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <Link
              href={`/admin/users`}
              className="flex items-center justify-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              View users <ChevronRight className="size-4" />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AdminFdInvestmentsPage() {
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState(null);
  const [investments, setInvestments] = useState([]);
  const [userSummaries, setUserSummaries] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [view, setView] = useState("investments");

  const fetchData = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ status: filter });
    if (search.trim()) params.set("search", search.trim());
    fetch(`${API_BASE}/api/admin/fd-investments?${params}`, {
      headers: { Authorization: `Bearer ${token()}` },
    })
      .then((r) => safeJson(r, {}))
      .then((d) => {
        setSummary(d.summary || null);
        setInvestments(d.investments || []);
        setUserSummaries(d.userSummaries || []);
      })
      .catch(() => {
        setSummary(null);
        setInvestments([]);
        setUserSummaries([]);
      })
      .finally(() => setLoading(false));
  }, [filter, search]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleSearch = (e) => {
    e.preventDefault();
    setSearch(searchInput);
  };

  return (
    <div>
      <div className="mb-5 sm:mb-6 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">User Holdings</h1>
          <p className="text-sm text-zinc-500 mt-1">All user algo bot deployments, payouts, and strategy counts</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <CsvDownloadButton
            rows={view === "investments" ? investments : userSummaries}
            columns={view === "investments" ? INVESTMENT_CSV_COLUMNS : USER_SUMMARY_CSV_COLUMNS}
            filename={`fd-${view}`}
            enableDateFilter={view === "investments"}
            statusOptions={
              view === "investments"
                ? [
                    { id: "", label: "All statuses" },
                    { id: "active", label: "Active" },
                    { id: "closed", label: "Closed" },
                  ]
                : null
            }
            initialStatus={view === "investments" && filter !== "all" ? filter : ""}
            getDate="createdAt"
          />
          <Link
            href="/admin/fd-plans"
            className="flex items-center gap-2 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <Bot className="size-4" />
            Manage Algo Trading Plans
          </Link>
        </div>
      </div>

      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
          {[
            { label: "Users with bots", value: summary.usersWithFd, icon: Users },
            { label: "Active investments", value: summary.activeCount, icon: Layers },
            { label: "Active principal", value: fmt(summary.activePrincipal), icon: Bot, raw: true },
            { label: "Total profit paid", value: fmt(summary.totalProfitPaid), icon: TrendingUp, raw: true },
          ].map(({ label, value, icon: Icon, raw }) => (
            <div key={label} className="rounded-xl border border-zinc-200 dark:border-border bg-card p-4 shadow-sm">
              <div className="flex items-center gap-2 text-zinc-500 mb-1">
                <Icon className="size-4" />
                <span className="text-xs font-medium">{label}</span>
              </div>
              <p className="text-lg font-bold text-zinc-900 tabular-nums">{raw ? value : value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-4">
        <div className="flex w-full sm:w-auto rounded-lg border border-zinc-200 overflow-hidden">
          {[
            { id: "investments", label: "All investments" },
            { id: "users", label: "By user" },
          ].map(({ id, label }) => (
            <button
              key={id}
              onClick={() => setView(id)}
              className={`px-4 py-2 text-sm font-medium ${view === id ? "bg-primary text-white" : "bg-white text-zinc-600 hover:bg-zinc-50"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {view === "investments" && (
        <>
          <div className="flex flex-wrap gap-2 mb-4">
            {["all", "active", "closed"].map((s) => (
              <button
                key={s}
                onClick={() => setFilter(s)}
                className={`rounded-lg px-4 py-2 text-sm font-medium ${
                  filter === s ? "bg-primary text-white" : "border border-zinc-200 text-zinc-600 hover:bg-zinc-50"
                }`}
              >
                {s.charAt(0).toUpperCase() + s.slice(1)}
                {s === "active" && summary ? (
                  <span className="ml-1.5 rounded-full bg-white/25 px-1.5 py-0.5 text-xs">{summary.activeCount}</span>
                ) : null}
              </button>
            ))}
          </div>

          <form onSubmit={handleSearch} className="mb-4 flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-zinc-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search user name, email, phone, or plan…"
                className="w-full rounded-lg border border-zinc-200 pl-9 pr-3 py-2.5 text-sm outline-none focus:border-primary"
              />
            </div>
            <button type="submit" className="rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-zinc-800">
              Search
            </button>
            {search && (
              <button
                type="button"
                onClick={() => { setSearch(""); setSearchInput(""); }}
                className="rounded-lg border border-zinc-200 px-3 py-2.5 text-sm text-zinc-600 hover:bg-zinc-50"
              >
                Clear
              </button>
            )}
          </form>

          <div className="rounded-xl bg-card border border-zinc-200 dark:border-border shadow-sm overflow-hidden">
            {loading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="size-8 animate-spin text-primary" />
              </div>
            ) : investments.length === 0 ? (
              <div className="py-16 text-center text-zinc-500">
                <Bot className="size-12 mx-auto mb-3 text-zinc-300" />
                <p>No bot deployments found</p>
              </div>
            ) : (
              <>
              <div className="hidden md:block overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="border-b border-zinc-200 bg-zinc-50/80">
                      <th className="text-left px-4 py-3 font-semibold text-zinc-700">User</th>
                      <th className="text-left px-4 py-3 font-semibold text-zinc-700">Plan</th>
                      <th className="text-right px-4 py-3 font-semibold text-zinc-700">Principal</th>
                      <th className="text-right px-4 py-3 font-semibold text-zinc-700">Profit received</th>
                      <th className="text-center px-4 py-3 font-semibold text-zinc-700">Payouts</th>
                      <th className="text-left px-4 py-3 font-semibold text-zinc-700">Next payout</th>
                      <th className="text-left px-4 py-3 font-semibold text-zinc-700">Status</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {investments.map((inv) => (
                      <tr key={inv.id} className="border-b border-zinc-100 hover:bg-zinc-50/50">
                        <td className="px-4 py-3">
                          <p className="font-medium text-zinc-900">{inv.userName || "—"}</p>
                          <p className="text-xs text-zinc-500">{inv.userEmail || inv.userPhone || ""}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-zinc-800">{inv.planName}</p>
                          <p className="text-[10px] text-zinc-500">{inv.returnPercentage}% · {FREQ_LABELS[inv.returnFrequency]}</p>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-medium">{fmt(inv.amount)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-emerald-700 font-medium">{fmt(inv.profitReceived)}</td>
                        <td className="px-4 py-3 text-center tabular-nums">{inv.payoutCount}</td>
                        <td className="px-4 py-3 text-xs text-zinc-600">
                          {inv.status === "active" ? fmtDate(inv.nextPayoutAt) : "—"}
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={inv.status} /></td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedId(inv.id)}
                            className="text-xs font-semibold text-primary hover:underline"
                          >
                            Details
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="md:hidden divide-y divide-zinc-100">
                {investments.map((inv) => (
                  <div key={inv.id} className="p-4 space-y-2 text-sm">
                    <p className="font-semibold text-zinc-900">{inv.userName}</p>
                    <p className="text-xs text-zinc-500">{inv.planName}</p>
                    <div className="flex justify-between"><span className="text-zinc-500">Principal</span><span className="font-medium">{fmt(inv.amount)}</span></div>
                    <div className="flex justify-between"><span className="text-zinc-500">Profit</span><span className="font-medium text-emerald-700">{fmt(inv.profitReceived)}</span></div>
                    <div className="flex justify-between items-center">
                      <StatusBadge status={inv.status} />
                      <button type="button" onClick={() => setSelectedId(inv.id)} className="text-xs font-semibold text-primary">Details</button>
                    </div>
                  </div>
                ))}
              </div>
              </>
            )}
          </div>
        </>
      )}

      {view === "users" && (
        <div className="rounded-xl bg-card border border-zinc-200 dark:border-border shadow-sm overflow-hidden">
          {loading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="size-8 animate-spin text-primary" />
            </div>
          ) : userSummaries.length === 0 ? (
            <div className="py-16 text-center text-zinc-500">
              <Users className="size-12 mx-auto mb-3 text-zinc-300" />
              <p>No users with algo bots yet</p>
            </div>
          ) : (
            <>
            <div className="hidden md:block overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/80">
                    <th className="text-left px-4 py-3 font-semibold text-zinc-700">User</th>
                    <th className="text-center px-4 py-3 font-semibold text-zinc-700">Total plans</th>
                    <th className="text-center px-4 py-3 font-semibold text-zinc-700">Active</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">Total invested</th>
                    <th className="text-right px-4 py-3 font-semibold text-zinc-700">Profit received</th>
                  </tr>
                </thead>
                <tbody>
                  {userSummaries.map((u) => (
                    <tr key={u.userId} className="border-b border-zinc-100 hover:bg-zinc-50/50">
                      <td className="px-4 py-3">
                        <p className="font-medium text-zinc-900">{u.userName || "—"}</p>
                        <p className="text-xs text-zinc-500">{u.userEmail || u.userPhone || ""}</p>
                      </td>
                      <td className="px-4 py-3 text-center font-semibold tabular-nums">{u.totalPlans}</td>
                      <td className="px-4 py-3 text-center tabular-nums text-emerald-700">{u.activePlans}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmt(u.totalInvested)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-emerald-700 font-medium">{fmt(u.profitReceived)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="md:hidden divide-y divide-zinc-100">
              {userSummaries.map((u) => (
                <div key={u.userId} className="p-4 space-y-2 text-sm">
                  <p className="font-semibold text-zinc-900">{u.userName}</p>
                  <p className="text-xs text-zinc-500 break-all">{u.userEmail || u.userPhone}</p>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-zinc-50 p-2"><p className="text-zinc-500">Plans</p><p className="font-bold">{u.totalPlans}</p></div>
                    <div className="rounded-lg bg-zinc-50 p-2"><p className="text-zinc-500">Active</p><p className="font-bold text-emerald-700">{u.activePlans}</p></div>
                    <div className="rounded-lg bg-zinc-50 p-2"><p className="text-zinc-500">Invested</p><p className="font-medium">{fmt(u.totalInvested)}</p></div>
                    <div className="rounded-lg bg-zinc-50 p-2"><p className="text-zinc-500">Profit</p><p className="font-medium text-emerald-700">{fmt(u.profitReceived)}</p></div>
                  </div>
                </div>
              ))}
            </div>
            </>
          )}
        </div>
      )}

      {selectedId && <DetailModal investmentId={selectedId} onClose={() => setSelectedId(null)} />}
    </div>
  );
}

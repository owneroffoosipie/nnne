"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Users,
  BarChart3,
  Wallet,
  ArrowRight,
  RefreshCw,
  CalendarDays,
  CalendarRange,
  Wifi,
  UserPlus,
  ShieldAlert,
  Lock,
  TrendingUp,
  Circle,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getDistributorToken } from "@/lib/panelSession";
import OnlineDot, { formatLastSeen } from "@/components/OnlineDot";

const API_BASE = "";
const token = () => getDistributorToken();

function fmt(n) {
  const num = Number(n);
  return Number.isFinite(num)
    ? num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : "0.00";
}

function modelLabel(mode) {
  if (mode === "share") return "Brokerage share";
  if (mode === "loss_share") return "Loss share";
  return null;
}

function initials(name) {
  return String(name || "?")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

function StatCard({ icon: Icon, label, value, color, sub, href }) {
  const inner = (
    <div className="rounded-xl bg-card border border-zinc-200 dark:border-border p-5 flex items-start gap-4 shadow-sm h-full transition-colors hover:border-primary/30">
      <div className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${color}`}>
        <Icon className="size-5" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-zinc-400 uppercase tracking-wide">{label}</p>
        <p className="text-2xl font-bold text-zinc-900 mt-0.5 truncate">{value}</p>
        {sub && <p className="text-xs text-zinc-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
  if (href) {
    return (
      <Link href={href} className="block h-full">
        {inner}
      </Link>
    );
  }
  return inner;
}

function UserRow({ user, rank, metric, metricLabel, showPending }) {
  return (
    <div className="flex items-center gap-3 py-2.5 border-b border-zinc-50 last:border-0">
      {rank != null && (
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-[10px] font-bold text-zinc-500">
          {rank}
        </span>
      )}
      <div className="relative shrink-0">
        <div className="flex size-9 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold">
          {initials(user.name)}
        </div>
        <OnlineDot
          online={!!user.isOnline}
          size="sm"
          className="absolute -bottom-0.5 -right-0.5 ring-2 ring-white"
        />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-zinc-900 truncate">{user.name || "—"}</p>
        <p className="text-[11px] text-zinc-400 truncate">{user.email || ""}</p>
        {!user.isOnline && user.lastSeenAt && (
          <p className="text-[10px] text-zinc-400">Last seen {formatLastSeen(user.lastSeenAt)}</p>
        )}
      </div>
      <div className="text-right shrink-0">
        <p className="text-sm font-bold tabular-nums text-emerald-700">₹{fmt(metric)}</p>
        <p className="text-[10px] text-zinc-400 uppercase">{metricLabel}</p>
        {showPending && user.isOnline && (
          <p className="text-[10px] text-emerald-600 font-medium">Online</p>
        )}
      </div>
    </div>
  );
}

export default function DistributorOverviewPage() {
  const [data, setData] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [recent, setRecent] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const headers = { Authorization: `Bearer ${token()}` };
      const [meRes, analyticsRes, earnRes] = await Promise.all([
        fetch(`${API_BASE}/api/distributor/me`, { headers }),
        fetch(`${API_BASE}/api/distributor/analytics`, { headers }),
        fetch(`${API_BASE}/api/distributor/earnings?period=3m&limit=10`, { headers }),
      ]);
      const meJson = await safeJson(meRes, {});
      const analyticsJson = await safeJson(analyticsRes, {});
      const earnJson = await safeJson(earnRes, {});
      if (!meRes.ok) throw new Error(meJson.error || "Failed to load dashboard");
      setData(meJson);
      setAnalytics(analyticsRes.ok ? analyticsJson : null);
      setRecent(earnJson.earnings || []);
    } catch (err) {
      setError(err.message || "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  if (loading && !data) {
    return (
      <div className="flex justify-center py-20">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const dist = data?.distributor;
  const stats = data?.stats || {};
  const summary = analytics?.summary || {};
  const isShare = (summary.brokerageMode || dist?.brokerageMode) === "share";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">Dashboard</h1>
          <p className="text-sm text-zinc-500 mt-1">
            {dist?.name} · Code <span className="font-mono text-indigo-600">{dist?.code}</span>
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="flex items-center gap-2 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60"
        >
          <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      {/* Wallet row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          icon={Wallet}
          label="Available wallet"
          value={`₹${fmt(stats.walletBalance ?? dist?.walletBalance)}`}
          color="bg-emerald-50 text-emerald-600"
          sub="Withdrawable balance"
          href="/distributor/withdraw"
        />
        {isShare && (
          <StatCard
            icon={Lock}
            label="Locked earnings"
            value={`₹${fmt(summary.lockedBrokerageBalance ?? stats.lockedBrokerageBalance ?? dist?.lockedBrokerageBalance)}`}
            color="bg-amber-50 text-amber-600"
            sub="From referred users' trades"
            href="/distributor/withdraw"
          />
        )}
        <StatCard
          icon={CalendarDays}
          label="Released today"
          value={`₹${fmt(stats.earnedToday)}`}
          color="bg-sky-50 text-sky-600"
          sub={`Brokerage ₹${fmt(stats.todayBrokerage)} · Loss ₹${fmt(stats.todayLossShare)}`}
        />
        <StatCard
          icon={CalendarRange}
          label="Last 3 months"
          value={`₹${fmt(stats.earnedLast3Months)}`}
          color="bg-violet-50 text-violet-600"
          sub={`Lifetime released ₹${fmt(stats.earnedTotal)}`}
        />
      </div>

      {/* Network analytics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { icon: Users, label: "Total users", value: summary.totalUsers ?? stats.userCount ?? 0, color: "text-indigo-600" },
          { icon: Wifi, label: "Online now", value: summary.onlineCount ?? 0, color: "text-emerald-600" },
          { icon: Circle, label: "Offline", value: summary.offlineCount ?? 0, color: "text-zinc-400" },
          { icon: UserPlus, label: "New (7d)", value: summary.newUsers7d ?? 0, color: "text-sky-600" },
          { icon: UserPlus, label: "New (30d)", value: summary.newUsers30d ?? 0, color: "text-violet-600" },
          { icon: BarChart3, label: "Open positions", value: summary.openPositions ?? stats.openPositions ?? 0, color: "text-amber-600" },
        ].map(({ icon: Icon, label, value, color }) => (
          <div key={label} className="rounded-xl border border-zinc-200 bg-card p-3 text-center">
            <Icon className={`size-4 mx-auto mb-1 ${color}`} />
            <p className="text-lg font-bold text-zinc-900 tabular-nums">{value}</p>
            <p className="text-[10px] uppercase tracking-wide text-zinc-400 font-medium">{label}</p>
          </div>
        ))}
      </div>

      {summary.kycPending > 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <ShieldAlert className="size-5 shrink-0 text-amber-600" />
          <span>
            <strong>{summary.kycPending}</strong> referred user{summary.kycPending !== 1 ? "s" : ""} with KYC pending
          </span>
          <Link href="/distributor/users" className="ml-auto text-xs font-semibold text-amber-800 hover:underline">
            View users →
          </Link>
        </div>
      )}

      {dist?.brokerageMode && dist.brokerageMode !== "none" && (
        <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 px-4 py-3 text-sm text-zinc-700">
          <p className="font-semibold text-zinc-900">
            Earning model: {modelLabel(dist.brokerageMode)} at {Number(dist.brokerageValue) || 0}%
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            When a user signs up with your code, you earn a share of their activity — brokerage share builds in locked
            balance on each trade; loss share is paid when admin runs a period release.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Online users */}
        <div className="rounded-xl border border-zinc-200 bg-card shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-100 bg-emerald-50/30">
            <div>
              <h2 className="font-semibold text-zinc-900 flex items-center gap-2">
                <Wifi className="size-4 text-emerald-600" />
                Online now
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">
                  {analytics?.onlineUsers?.length ?? 0}
                </span>
              </h2>
              <p className="text-xs text-zinc-500">Referred users active in the app</p>
            </div>
            <Link href="/distributor/users" className="text-xs font-medium text-primary hover:underline">
              All users →
            </Link>
          </div>
          <div className="px-4 py-2 max-h-72 overflow-y-auto">
            {!analytics?.onlineUsers?.length ? (
              <p className="py-8 text-center text-sm text-zinc-500">No users online right now</p>
            ) : (
              analytics.onlineUsers.map((u) => (
                <UserRow key={u.id} user={u} metric={u.mainWalletBalance} metricLabel="Wallet" showPending />
              ))
            )}
          </div>
        </div>

        {/* Top earners */}
        <div className="rounded-xl border border-zinc-200 bg-card shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-100">
            <div>
              <h2 className="font-semibold text-zinc-900 flex items-center gap-2">
                <TrendingUp className="size-4 text-violet-600" />
                Top earners
              </h2>
              <p className="text-xs text-zinc-500">Most released earnings from each user (lifetime)</p>
            </div>
          </div>
          <div className="px-4 py-2 max-h-72 overflow-y-auto">
            {!analytics?.topEarners?.length ? (
              <p className="py-8 text-center text-sm text-zinc-500">No earnings data yet</p>
            ) : (
              analytics.topEarners.map((u, i) => (
                <UserRow
                  key={u.id}
                  user={u}
                  rank={i + 1}
                  metric={u.earnedTotal}
                  metricLabel="Released"
                  showPending
                />
              ))
            )}
          </div>
        </div>

        {/* Pending locked contributors - share mode only */}
        {isShare && (
          <div className="rounded-xl border border-zinc-200 bg-card shadow-sm overflow-hidden lg:col-span-2">
            <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-100 bg-amber-50/30">
              <div>
                <h2 className="font-semibold text-zinc-900 flex items-center gap-2">
                  <Lock className="size-4 text-amber-600" />
                  Highest locked contribution
                </h2>
                <p className="text-xs text-zinc-500">
                  Users generating the most unreleased brokerage share for you
                </p>
              </div>
            </div>
            <div className="px-4 py-2 grid sm:grid-cols-2 gap-x-6 max-h-64 overflow-y-auto">
              {!analytics?.topPendingContributors?.length ? (
                <p className="py-8 text-center text-sm text-zinc-500 sm:col-span-2">
                  No pending locked brokerage yet — earnings accrue when referred users trade
                </p>
              ) : (
                analytics.topPendingContributors.map((u, i) => (
                  <UserRow
                    key={u.userId}
                    user={{ ...u, id: u.userId }}
                    rank={i + 1}
                    metric={u.pendingShare}
                    metricLabel="Locked share"
                    showPending
                  />
                ))
              )}
            </div>
          </div>
        )}

        {/* Recent signups */}
        <div className="rounded-xl border border-zinc-200 bg-card shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-100">
            <div>
              <h2 className="font-semibold text-zinc-900">Recent signups</h2>
              <p className="text-xs text-zinc-500">Latest users on your code</p>
            </div>
          </div>
          <div className="px-4 py-2 max-h-64 overflow-y-auto">
            {!analytics?.recentSignups?.length ? (
              <p className="py-8 text-center text-sm text-zinc-500">No users yet</p>
            ) : (
              analytics.recentSignups.map((u) => (
                <UserRow
                  key={u.id}
                  user={u}
                  metric={0}
                  metricLabel={
                    u.createdAt
                      ? new Date(u.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })
                      : "Joined"
                  }
                  showPending
                />
              ))
            )}
          </div>
        </div>

        {/* Recent releases */}
        <div className="rounded-xl border border-zinc-200 bg-card shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-100">
            <div>
              <h2 className="font-semibold text-zinc-900">Recent wallet releases</h2>
              <p className="text-xs text-zinc-500">Admin credits to your wallet</p>
            </div>
            <Link href="/distributor/withdraw" className="text-xs font-medium text-primary hover:underline">
              Wallet →
            </Link>
          </div>
          {recent.length === 0 ? (
            <p className="px-4 py-8 text-sm text-zinc-500 text-center">No releases yet</p>
          ) : (
            <ul className="divide-y divide-zinc-50 px-4">
              {recent.slice(0, 6).map((row) => (
                <li key={row.id} className="flex items-center justify-between py-2.5 text-sm">
                  <span className="text-zinc-600 capitalize">{row.type?.replace("_", " ")}</span>
                  <span className="font-semibold tabular-nums text-emerald-700">+₹{fmt(row.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { href: "/distributor/users", title: "All users", desc: "Search, online status, per-user earnings" },
          { href: "/distributor/positions", title: "Open positions", desc: "Live P&L across your network" },
          { href: "/distributor/trade-history", title: "Trade history", desc: "Full activity with filters" },
        ].map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="group rounded-xl border border-zinc-200 bg-card p-5 hover:border-primary/40 hover:shadow-sm transition-all"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-zinc-900 group-hover:text-primary">{item.title}</h3>
              <ArrowRight className="size-4 text-zinc-400 group-hover:text-primary transition-colors" />
            </div>
            <p className="text-sm text-zinc-500 mt-1">{item.desc}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}

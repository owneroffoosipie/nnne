"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  DollarSign,
  ArrowUpRight,
  UserPlus,
  WalletCards,
  CircleDot,
  WifiOff,
} from "lucide-react";
import { getClientApiBase } from "@/lib/apiBase";

const PERIODS = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
  { id: "all", label: "All time" },
];

export default function StaffOverviewPage({ role }) {
  const [stats, setStats] = useState(null);
  const [period, setPeriod] = useState("7d");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) return;
    setLoading(true);
    setError("");

    fetch(`${getClientApiBase()}/api/staff/stats?period=${period}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => {
        if (!r.ok) throw new Error("Failed to fetch statistics");
        return r.json();
      })
      .then((data) => setStats(data.stats))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [period]);

  const periodLabel = PERIODS.find((p) => p.id === period)?.label || period;
  const queueLabel = role === "sales" ? "sales" : "RM";

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950/20 dark:border-red-900 dark:text-red-400">
        {error}
      </div>
    );
  }

  const statCards = [
    {
      label: "New registrations",
      value: loading ? "…" : (stats?.newRegistrations ?? 0),
      icon: UserPlus,
      tone: "bg-sky-500",
      description: `Signed up in ${periodLabel.toLowerCase()}`,
      href: `/${role}-panel/users?period=${period}`,
    },
    {
      label: "Visible clients",
      value: loading ? "…" : (stats?.totalUsers ?? 0),
      icon: Users,
      tone: "bg-indigo-500",
      description: `In your ${queueLabel} queue`,
      href: `/${role}-panel/users`,
    },
    {
      label: "Online",
      value: loading ? "…" : (stats?.onlineUsers ?? 0),
      icon: CircleDot,
      tone: "bg-emerald-500",
      description: "Clients currently online",
      href: `/${role}-panel/users?online=1`,
    },
    {
      label: "Offline",
      value: loading ? "…" : (stats?.offlineUsers ?? 0),
      icon: WifiOff,
      tone: "bg-zinc-500",
      description: "Clients currently offline",
      href: `/${role}-panel/users?online=0`,
    },
    {
      label: "Never deposited",
      value: loading ? "…" : (stats?.neverDeposited ?? 0),
      icon: WalletCards,
      tone: "bg-amber-500",
      description: "No completed deposit yet",
      href: `/${role}-panel/users?filter=never_deposited`,
    },
    {
      label: "Have deposited",
      value: loading ? "…" : (stats?.hasDeposited ?? 0),
      icon: DollarSign,
      tone: "bg-emerald-500",
      description: "At least one completed deposit",
      href: `/${role}-panel/users?filter=has_deposited`,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-foreground sm:text-2xl">
            {role === "sales" ? "Sales" : "Retention"} overview
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Track registrations and client activity in your queue.
          </p>
        </div>
        <div className="inline-flex rounded-xl border border-zinc-200 bg-zinc-100/80 p-1 dark:border-border dark:bg-zinc-900/80">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                period === p.id
                  ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-50"
                  : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {statCards.map((c) => {
          const Icon = c.icon;
          const inner = (
            <>
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">{c.label}</p>
                <div className={`rounded-lg ${c.tone} p-2 text-white`}>
                  <Icon className="size-4" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold tracking-tight text-zinc-950 dark:text-foreground">
                {c.value}
              </p>
              <p className="mt-1 text-xs text-zinc-400 dark:text-zinc-500">{c.description}</p>
              {c.href ? (
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary">
                  View list <ArrowUpRight className="size-3.5" />
                </span>
              ) : null}
            </>
          );
          return c.href ? (
            <Link
              key={c.label}
              href={c.href}
              className="rounded-2xl border border-zinc-200 bg-card p-5 shadow-sm transition hover:border-primary/30 hover:shadow-md dark:border-border"
            >
              {inner}
            </Link>
          ) : (
            <div
              key={c.label}
              className="rounded-2xl border border-zinc-200 bg-card p-5 shadow-sm dark:border-border"
            >
              {inner}
            </div>
          );
        })}
      </div>
    </div>
  );
}

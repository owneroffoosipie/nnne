"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ShieldAlert,
  Search,
  Play,
  Users,
  X,
  Clock,
  Activity,
  ChevronRight,
  AlertTriangle,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import ClientIdBadge from "@/components/ClientIdBadge";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function daysAgoISO(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

function fmtDate(v) {
  if (!v) return "—";
  try {
    return new Date(v).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return String(v);
  }
}

function confidenceTone(c) {
  const n = Number(c) || 0;
  if (n >= 75) return "bg-red-100 text-red-800 border-red-200";
  if (n >= 45) return "bg-amber-100 text-amber-900 border-amber-200";
  return "bg-sky-100 text-sky-800 border-sky-200";
}

export default function AdminGroupTradingPage() {
  const [from, setFrom] = useState(daysAgoISO(3));
  const [to, setTo] = useState(todayISO());
  const [timeWindowMin, setTimeWindowMin] = useState(3);
  const [userQuery, setUserQuery] = useState("");
  const [userResults, setUserResults] = useState([]);
  const [selectedUsers, setSelectedUsers] = useState([]);
  const [searching, setSearching] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");
  const [openGroupId, setOpenGroupId] = useState(null);

  const authHeaders = useCallback(
    () => ({ Authorization: `Bearer ${token()}`, "Content-Type": "application/json" }),
    []
  );

  useEffect(() => {
    if (!userQuery.trim()) {
      setUserResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `${API_BASE}/api/admin/group-trading/users?q=${encodeURIComponent(userQuery.trim())}`,
          { headers: { Authorization: `Bearer ${token()}` } }
        );
        const data = await safeJson(res, { users: [] });
        if (res.ok) setUserResults(data.users || []);
      } catch {
        setUserResults([]);
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [userQuery]);

  const selectedIds = useMemo(
    () => new Set(selectedUsers.map((u) => u.userId)),
    [selectedUsers]
  );

  const addUser = (u) => {
    if (selectedIds.has(u.userId)) return;
    setSelectedUsers((prev) => [...prev, u]);
    setUserQuery("");
    setUserResults([]);
  };

  const removeUser = (userId) => {
    setSelectedUsers((prev) => prev.filter((u) => u.userId !== userId));
  };

  const runAnalyze = async () => {
    if (!from || !to) {
      setError("Select from and to dates");
      return;
    }
    setAnalyzing(true);
    setError("");
    setReport(null);
    setOpenGroupId(null);
    try {
      const res = await fetch(`${API_BASE}/api/admin/group-trading/analyze`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          from,
          to,
          timeWindowSec: Math.max(1, Math.round(Number(timeWindowMin) || 3)) * 60,
          userIds: selectedUsers.length ? selectedUsers.map((u) => u.userId) : undefined,
        }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Analysis failed");
      setReport(data);
      if (data.groups?.length) setOpenGroupId(data.groups[0].id);
    } catch (err) {
      setError(err.message || "Analysis failed");
    } finally {
      setAnalyzing(false);
    }
  };

  const openGroup = report?.groups?.find((g) => g.id === openGroupId) || null;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-xl font-bold text-zinc-900">
          <ShieldAlert className="size-6 text-amber-600" />
          Group Trading Analysis
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-500">
          Manual review only — pick a date range (and optionally users). The report lists opposite trades on the
          same script around the same time. Nothing is auto-flagged; you decide any action.
        </p>
      </div>

      <div className="mb-6 rounded-xl border border-zinc-200 bg-card p-4 shadow-sm space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-500">From date</label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-500">To date</label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-500">Time window (minutes)</label>
            <input
              type="number"
              min={1}
              max={60}
              step={1}
              value={timeWindowMin}
              onChange={(e) => setTimeWindowMin(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
            />
            <p className="mt-1 text-[11px] text-zinc-400">Default 3 min — trades within this gap count as “same time”</p>
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={runAnalyze}
              disabled={analyzing}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
            >
              <Play className={`size-4 ${analyzing ? "animate-pulse" : ""}`} />
              {analyzing ? "Analyzing…" : "Analyze trades"}
            </button>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-zinc-500">
            Users to analyze (optional — leave empty for all users in range)
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
              placeholder="Search name, email, client id…"
              className="w-full rounded-lg border border-zinc-200 py-2 pl-9 pr-3 text-sm"
            />
            {(userResults.length > 0 || searching) && userQuery.trim() && (
              <div className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-zinc-200 bg-white shadow-lg">
                {searching && <p className="px-3 py-2 text-xs text-zinc-400">Searching…</p>}
                {userResults.map((u) => (
                  <button
                    key={u.userId}
                    type="button"
                    onClick={() => addUser(u)}
                    disabled={selectedIds.has(u.userId)}
                    className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-zinc-50 disabled:opacity-40"
                  >
                    <Users className="mt-0.5 size-4 text-zinc-400" />
                    <span>
                      <span className="font-medium text-zinc-900">{u.userName || u.userEmail}</span>
                      <span className="flex flex-wrap items-center gap-x-1 text-xs text-zinc-500">
                        <span>#{u.userId}</span>
                        <ClientIdBadge clientId={u.clientId} textClassName="font-mono text-[10px] font-semibold text-primary" />
                        <span>· {u.userEmail}</span>
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {selectedUsers.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {selectedUsers.map((u) => (
                <span
                  key={u.userId}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-1 text-xs font-medium text-amber-900"
                >
                  {u.userName || u.userEmail || `#${u.userId}`}
                  <button type="button" onClick={() => removeUser(u.userId)} className="text-amber-700 hover:text-amber-950">
                    <X className="size-3.5" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => setSelectedUsers([])}
                className="text-xs text-zinc-500 hover:text-zinc-800 underline"
              >
                Clear all
              </button>
            </div>
          )}
          {selectedUsers.length > 0 && (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              Selected-user mode: even a single opposite trade between them will appear in the report.
            </p>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      )}

      {report && (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-zinc-200 bg-card p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Trades scanned</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-zinc-900">{report.scannedTrades}</p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-card p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Opposite events</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-zinc-900">{report.oppositeEvents}</p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-card p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">User pairs</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-zinc-900">{report.pairCount}</p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-card p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Clusters</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-zinc-900">{report.groupCount}</p>
            </div>
          </div>
          <p className="mb-4 text-xs text-zinc-500">{report.note}</p>

          {report.groups?.length === 0 ? (
            <div className="rounded-xl border border-zinc-200 bg-card py-16 text-center text-zinc-500">
              <ShieldAlert className="mx-auto mb-3 size-10 text-zinc-300" />
              <p>No opposite trading activity found in this range.</p>
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-5">
              <div className="lg:col-span-2 overflow-hidden rounded-xl border border-zinc-200 bg-card">
                <div className="border-b border-zinc-100 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  Suspected groups
                </div>
                <ul className="divide-y divide-zinc-100 max-h-[70vh] overflow-y-auto">
                  {report.groups.map((g) => (
                    <li key={g.id}>
                      <button
                        type="button"
                        onClick={() => setOpenGroupId(g.id)}
                        className={`flex w-full items-start gap-2 px-3 py-3 text-left hover:bg-zinc-50 ${
                          openGroupId === g.id ? "bg-amber-50/60" : ""
                        }`}
                      >
                        <span
                          className={`mt-0.5 inline-flex min-w-[2.75rem] justify-center rounded-full border px-1.5 py-0.5 text-[11px] font-bold ${confidenceTone(g.confidence)}`}
                        >
                          {g.confidence}%
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-zinc-900">
                            {g.members.map((m) => m.userName || `#${m.userId}`).join(" · ")}
                          </p>
                          <p className="text-xs text-zinc-500">
                            {g.hits} opposite hit(s) · {g.instrumentCount} script(s) · {g.pairCount} pair(s)
                          </p>
                        </div>
                        <ChevronRight className="mt-1 size-4 text-zinc-300" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="lg:col-span-3 overflow-hidden rounded-xl border border-zinc-200 bg-card">
                {!openGroup ? (
                  <div className="py-16 text-center text-sm text-zinc-400">Select a group to review activity</div>
                ) : (
                  <div className="flex max-h-[70vh] flex-col">
                    <div className="border-b border-zinc-100 px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${confidenceTone(openGroup.confidence)}`}>
                          Confidence {openGroup.confidence}%
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
                          <Activity className="size-3.5" /> {openGroup.hits} hits
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
                          <Clock className="size-3.5" /> window {Math.round((report.timeWindowSec || 180) / 60)} min
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {openGroup.members.map((m) => (
                          <Link
                            key={m.userId}
                            href={`/admin/users/${m.userId}`}
                            className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-primary hover:bg-zinc-100"
                          >
                            {m.userName || m.userEmail || `User ${m.userId}`}
                            <span className="ml-1 text-zinc-400">#{m.userId}</span>
                          </Link>
                        ))}
                      </div>
                      <p className="mt-2 text-[11px] text-zinc-400">
                        Review evidence below, then take action from each user profile (ban / restrict) if needed.
                        This page never auto-flags accounts.
                      </p>
                    </div>
                    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
                      {(openGroup.evidence || []).map((e, idx) => (
                        <div key={`${e.tradeALogId}-${e.tradeBLogId}-${idx}`} className="rounded-xl border border-red-100 bg-red-50/40 p-3 text-sm">
                          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                            <span className="font-semibold uppercase text-zinc-700">{e.segment}</span>
                            <span className="font-medium text-zinc-800">{e.instrumentName}</span>
                            <span>
                              · Δ{" "}
                              {e.timeDiffSeconds >= 60
                                ? `${(e.timeDiffSeconds / 60).toFixed(1)} min`
                                : `${e.timeDiffSeconds}s`}
                            </span>
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2">
                            <div className="rounded-lg border border-zinc-100 bg-white/90 p-2">
                              <p className="text-xs font-semibold text-zinc-800">
                                <Link href={`/admin/users/${e.userAId}`} className="text-primary hover:underline">
                                  {e.userAName || `User ${e.userAId}`}
                                </Link>{" "}
                                ·{" "}
                                <span className={e.sideA === "BUY" ? "text-emerald-600" : "text-red-600"}>
                                  {e.sideA}
                                </span>
                              </p>
                              <p className="text-xs text-zinc-500">{fmtDate(e.tradeAAt)}</p>
                              <p className="mt-1 text-xs text-zinc-600">{e.tradeATitle}</p>
                              <p className="text-[11px] text-zinc-400 line-clamp-2">{e.tradeADesc}</p>
                            </div>
                            <div className="rounded-lg border border-zinc-100 bg-white/90 p-2">
                              <p className="text-xs font-semibold text-zinc-800">
                                <Link href={`/admin/users/${e.userBId}`} className="text-primary hover:underline">
                                  {e.userBName || `User ${e.userBId}`}
                                </Link>{" "}
                                ·{" "}
                                <span className={e.sideB === "BUY" ? "text-emerald-600" : "text-red-600"}>
                                  {e.sideB}
                                </span>
                              </p>
                              <p className="text-xs text-zinc-500">{fmtDate(e.tradeBAt)}</p>
                              <p className="mt-1 text-xs text-zinc-600">{e.tradeBTitle}</p>
                              <p className="text-[11px] text-zinc-400 line-clamp-2">{e.tradeBDesc}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState, useCallback } from "react";
import { 
  Clock, Calendar, User, ArrowRight, TrendingUp, AlertTriangle, ShieldCheck, HelpCircle, Loader2, ArrowUpRight, Search, X, Briefcase
} from "lucide-react";
import { Toast, useToast } from "@/components/Toast";
import { getClientApiBase } from "@/lib/apiBase";

const API_URL = getClientApiBase();

function fmtMoney(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return "—";
  return `₹${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getLogMarginBlocked(log) {
  const details = typeof log?.details === "object"
    ? log.details
    : (() => {
        try { return JSON.parse(log.details || "{}"); } catch { return {}; }
      })();
  const extra = Number(log?.margin_increase ?? details.marginIncrease);
  const totalAfter = Number(details.totalMarginAfter);
  const totalBefore = Number(details.totalMarginBefore);
  return {
    extra: Number.isFinite(extra) ? extra : 0,
    totalAfter: Number.isFinite(totalAfter) ? totalAfter : null,
    totalBefore: Number.isFinite(totalBefore) ? totalBefore : null,
    details,
  };
}

export default function AdminCarryForwardLogsPage() {
  const { toast, showToast, clearToast } = useToast();
  const [token, setToken] = useState("");
  
  const [dates, setDates] = useState([]);
  const [activeDate, setActiveDate] = useState("");
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  // Search logs locally
  const [searchQuery, setSearchQuery] = useState("");

  // Carry Forward Log Details Modal
  const [selectedLog, setSelectedLog] = useState(null);
  const [posSearch, setPosSearch] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setToken(localStorage.getItem("token") || "");
    }
  }, []);

  const fetchLogs = useCallback(async (dateVal, authToken) => {
    if (!authToken) return;
    setLoading(true);
    try {
      const url = dateVal 
        ? `${API_URL}/api/admin/carry-forward/logs?date=${dateVal}`
        : `${API_URL}/api/admin/carry-forward/logs`;
        
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      if (res.ok) {
        const data = await res.json();
        setDates(data.dates || []);
        setActiveDate(data.activeDate || "");
        setLogs(data.logs || []);
      } else {
        showToast("error", "Failed to load carry forward logs");
      }
    } catch (err) {
      console.error(err);
      showToast("error", "Network error loading logs");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (token) {
      fetchLogs("", token);
    }
  }, [token, fetchLogs]);

  const handleTabChange = (dateVal) => {
    fetchLogs(dateVal, token);
  };

  // Helper to parse details JSON safely
  const parseDetails = (detailsStr) => {
    if (!detailsStr) return {};
    try {
      if (typeof detailsStr === "object") return detailsStr;
      return JSON.parse(detailsStr);
    } catch {
      return { text: detailsStr };
    }
  };

  // Summary Metrics calculation for the active date
  const summary = {
    total: logs.length,
    carried: logs.filter(l => l.action === "carried").length,
    partial: logs.filter(l => l.action === "partial").length,
    liquidated: logs.filter(l => l.action === "liquidated").length,
    revalidated: logs.filter(l => l.action === "revalidated").length,
    carryLiquidated: logs.filter(l => l.action === "carry_liquidated").length,
    skipped: logs.filter(l => l.action === "skipped").length,
    failed: logs.filter(l => l.action === "failed").length,
    pnl: logs.reduce((sum, l) => sum + (Number(l.pnl) || 0), 0),
    marginIncrease: logs.reduce((sum, l) => sum + (Number(l.margin_increase) || 0), 0)
  };

  // Filter logs locally
  const filteredLogs = logs.filter((log) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      (log.user_name || "").toLowerCase().includes(q) ||
      (log.user_client_id || "").toLowerCase().includes(q) ||
      (log.action || "").toLowerCase().includes(q) ||
      (log.details || "").toLowerCase().includes(q) ||
      (log.error_message || "").toLowerCase().includes(q)
    );
  });

  // Compile individual positions from the selected log details
  const getProcessedPositions = () => {
    if (!selectedLog) return [];
    const { details } = getLogMarginBlocked(selectedLog);
    const posList = [];

    if (details.carriedDetails && Array.isArray(details.carriedDetails)) {
      details.carriedDetails.forEach((item) => {
        posList.push({
          name: item.label || "Position",
          status: "carried",
          oldMargin: item.oldMargin,
          newMargin: item.newMargin,
          delta: item.delta,
        });
      });
    } else if (details.carried && Array.isArray(details.carried)) {
      details.carried.forEach((item) => {
        posList.push({ name: item, status: "carried" });
      });
    }

    if (details.closed && Array.isArray(details.closed)) {
      details.closed.forEach((item) => {
        posList.push({ name: item, status: "closed" });
      });
    }
    return posList;
  };

  const processedPositions = getProcessedPositions();

  // Filter positions locally
  const filteredPositions = processedPositions.filter((p) => {
    const q = posSearch.toLowerCase().trim();
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || p.status.toLowerCase().includes(q);
  });

  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8 space-y-6">
      <Toast msg={toast} onClear={clearToast} />

      {/* Header section */}
      <div className="rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 p-6 text-white shadow-xl dark:shadow-indigo-950/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="flex size-12 items-center justify-center rounded-xl bg-white/10 backdrop-blur-md">
            <Clock className="size-6 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Carry Forward Monitor Logs</h1>
            <p className="mt-1 text-sm text-indigo-100">
              Track daily automated MIS to NRML position conversions, select liquidations, and skipped accounts.
            </p>
          </div>
        </div>
        {activeDate && (
          <div className="flex items-center gap-2 px-4 py-2 bg-white/10 rounded-xl backdrop-blur-md self-start md:self-auto">
            <Calendar className="size-4 text-indigo-200" />
            <span className="text-sm font-semibold">{activeDate} Runs</span>
          </div>
        )}
      </div>

      {/* DATES TABS BAR */}
      {dates.length > 0 ? (
        <div className="flex flex-col gap-2">
          <span className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider pl-1">
            Execution Dates (Most Recent First)
          </span>
          <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
            {dates.map((d) => {
              const active = d === activeDate;
              return (
                <button
                  key={d}
                  onClick={() => handleTabChange(d)}
                  className={`px-4 py-2.5 rounded-xl text-sm font-bold whitespace-nowrap transition-all border cursor-pointer ${
                    active
                      ? "bg-primary border-primary text-white shadow-md shadow-primary/20 dark:shadow-none"
                      : "bg-card border-zinc-200 dark:border-border hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400"
                  }`}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        !loading && (
          <div className="p-8 text-center bg-card border border-zinc-200 dark:border-border rounded-2xl text-zinc-400">
            <Calendar className="size-8 mx-auto text-zinc-300 dark:text-zinc-700 mb-2" />
            <p className="text-sm font-semibold">No run history found</p>
            <p className="text-xs mt-1">Carry Forward logs will appear once the daily scheduler executes.</p>
          </div>
        )
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-zinc-400 bg-card border border-zinc-200 dark:border-border rounded-2xl">
          <Loader2 className="size-8 animate-spin text-zinc-500 mb-2" />
          <p className="text-sm">Loading carry forward log data…</p>
        </div>
      ) : activeDate ? (
        <div className="space-y-6">
          
          {/* STATS OVERVIEW CARDS */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div className="rounded-2xl border border-zinc-200 dark:border-border bg-card p-4 shadow-sm flex flex-col justify-between">
              <span className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wide">
                Total Checked
              </span>
              <span className="text-2xl font-bold mt-1 text-zinc-900 dark:text-foreground">
                {summary.total}
              </span>
            </div>

            <div className="rounded-2xl border border-zinc-200 dark:border-border bg-card p-4 shadow-sm flex flex-col justify-between">
              <span className="text-[10px] font-bold text-emerald-500 dark:text-emerald-400 uppercase tracking-wide">
                Carried / Partial
              </span>
              <span className="text-2xl font-bold mt-1 text-emerald-600 dark:text-emerald-400">
                {summary.carried} <span className="text-xs text-zinc-400 font-normal">full</span> • {summary.partial} <span className="text-xs text-zinc-400 font-normal">partial</span>
              </span>
            </div>

            <div className="rounded-2xl border border-zinc-200 dark:border-border bg-card p-4 shadow-sm flex flex-col justify-between">
              <span className="text-[10px] font-bold text-rose-500 dark:text-rose-400 uppercase tracking-wide">
                Liquidations / Failures
              </span>
              <span className="text-2xl font-bold mt-1 text-rose-600 dark:text-rose-400">
                {summary.liquidated} <span className="text-xs text-zinc-400 font-normal">sq-off</span> • {summary.failed} <span className="text-xs text-zinc-400 font-normal">failed</span>
              </span>
            </div>

            <div className="rounded-2xl border border-zinc-200 dark:border-border bg-card p-4 shadow-sm flex flex-col justify-between">
              <span className="text-[10px] font-bold text-violet-500 dark:text-violet-400 uppercase tracking-wide">
                Extra Margin Blocked
              </span>
              <span className="text-xl font-bold mt-1 text-violet-600 dark:text-violet-400 truncate">
                {fmtMoney(summary.marginIncrease)}
              </span>
            </div>

            <div className="rounded-2xl border border-zinc-200 dark:border-border bg-card p-4 shadow-sm flex flex-col justify-between">
              <span className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wide">
                Sq-Off P&amp;L
              </span>
              <span className={`text-xl font-bold mt-1 truncate ${
                summary.pnl > 0 ? "text-emerald-600 dark:text-emerald-400" : summary.pnl < 0 ? "text-rose-600 dark:text-rose-400" : "text-zinc-500"
              }`}>
                {fmtMoney(summary.pnl)}
              </span>
            </div>
          </div>

          {/* LOGS TABLE / LIST */}
          <div className="rounded-2xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm overflow-hidden flex flex-col">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
              <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">Run Entries for {activeDate}</h2>
              
              <div className="relative w-full md:w-72">
                <Search className="absolute left-3 top-2.5 size-4 text-zinc-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search logs (name, client ID, action)..."
                  className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-zinc-200 dark:border-border bg-zinc-50 dark:bg-zinc-900/50 text-xs outline-none focus:ring-1 focus:ring-primary/20 focus:border-primary text-zinc-900 dark:text-foreground"
                />
              </div>
            </div>
            
            <div className="overflow-x-auto -mx-6">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-100 dark:border-border/60 bg-zinc-50/50 dark:bg-zinc-900/30 text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                    <th className="px-6 py-3">User</th>
                    <th className="px-6 py-3">Outcome</th>
                    <th className="px-6 py-3 text-right">Extra margin blocked</th>
                    <th className="px-6 py-3 text-right">Total carry margin</th>
                    <th className="px-6 py-3 text-right">Sq-Off P&L</th>
                    <th className="px-6 py-3">Details / Positions Affected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-border/40 text-xs text-zinc-600 dark:text-zinc-300">
                  {filteredLogs.map((log) => {
                    const details = parseDetails(log.details);
                    const margin = getLogMarginBlocked(log);
                    
                    return (
                      <tr key={log.id} className="hover:bg-zinc-50/30 dark:hover:bg-zinc-900/20">
                        {/* User info */}
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <div className="flex size-7 items-center justify-center rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
                              <User className="size-4" />
                            </div>
                            <div>
                              <button
                                onClick={() => { setSelectedLog(log); setPosSearch(""); }}
                                className="font-semibold text-primary hover:underline text-left outline-none cursor-pointer"
                                title="Click to view run positions log individually"
                              >
                                {log.user_name || "Unknown User"}
                              </button>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-[10px] text-zinc-400 font-mono">ID: {log.user_client_id || log.user_id}</span>
                                <a
                                  href={`/admin/users/${log.user_id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-0.5 text-[9px] text-primary hover:underline font-bold"
                                  title="Open user profile in admin panel"
                                >
                                  Open
                                  <ArrowUpRight className="size-2.5 shrink-0" />
                                </a>
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Outcome badge */}
                        <td className="px-6 py-4">
                          {log.action === "carried" && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 font-bold text-[10px] uppercase">
                              <ShieldCheck className="size-3" /> Fully Carried
                            </span>
                          )}
                          {log.action === "partial" && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 font-bold text-[10px] uppercase">
                              <AlertTriangle className="size-3" /> Part Carried
                            </span>
                          )}
                          {log.action === "liquidated" && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-bold text-[10px] uppercase">
                              <AlertTriangle className="size-3" /> Squared Off
                            </span>
                          )}
                          {log.action === "revalidated" && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 font-bold text-[10px] uppercase">
                              <ShieldCheck className="size-3" /> Revalidated
                            </span>
                          )}
                          {log.action === "carry_liquidated" && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-bold text-[10px] uppercase">
                              <AlertTriangle className="size-3" /> Carry Sq-Off
                            </span>
                          )}
                          {log.action === "skipped" && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-50 dark:bg-zinc-800/80 text-zinc-500 font-bold text-[10px] uppercase">
                              Skipped
                            </span>
                          )}
                          {log.action === "failed" && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 font-bold text-[10px] uppercase">
                              Failed
                            </span>
                          )}
                        </td>

                        {/* Extra margin blocked */}
                        <td className="px-6 py-4 text-right font-semibold text-violet-700 dark:text-violet-300 font-mono">
                          {margin.extra > 0 ? (
                            <span title="Additional margin blocked vs intraday (MIS)">
                              +{fmtMoney(margin.extra)}
                            </span>
                          ) : log.action === "carried" || log.action === "partial" ? (
                            <span className="text-zinc-400" title="Carry margin same or lower than MIS — no extra block">
                              ₹0.00
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>

                        {/* Total carry margin after conversion */}
                        <td className="px-6 py-4 text-right font-semibold text-zinc-800 dark:text-zinc-200 font-mono">
                          {margin.totalAfter != null && margin.totalAfter > 0 ? (
                            <span title={margin.totalBefore != null ? `MIS margin was ${fmtMoney(margin.totalBefore)}` : undefined}>
                              {fmtMoney(margin.totalAfter)}
                            </span>
                          ) : margin.extra > 0 ? fmtMoney(margin.extra) : "—"}
                        </td>

                        {/* P&L */}
                        <td className={`px-6 py-4 text-right font-bold font-mono ${
                          Number(log.pnl) > 0 
                            ? "text-emerald-600 dark:text-emerald-400" 
                            : Number(log.pnl) < 0 
                              ? "text-rose-600 dark:text-rose-400" 
                              : "text-zinc-500"
                        }`}>
                          {Number(log.pnl) !== 0 ? `₹${Number(log.pnl).toFixed(2)}` : "—"}
                        </td>

                        {/* Details log */}
                        <td className="px-6 py-4 max-w-[280px]">
                          {log.action === "failed" && (
                            <p className="text-rose-500 font-semibold italic">{log.error_message}</p>
                          )}
                          {log.action === "skipped" && (
                            <p className="text-zinc-400">{details.text || "No open intraday positions"}</p>
                          )}
                          {(log.action === "carried" || log.action === "partial" || log.action === "liquidated") && (
                            <div className="space-y-1">
                              {(margin.extra > 0 || margin.totalAfter != null) && (
                                <p className="text-[10px] text-violet-600 dark:text-violet-400 font-medium">
                                  {margin.extra > 0
                                    ? `Extra margin blocked: +${fmtMoney(margin.extra)}`
                                    : "No extra margin blocked (carry ≤ MIS)"}
                                  {margin.totalAfter != null && margin.totalBefore != null && (
                                    <span className="text-zinc-500 dark:text-zinc-400">
                                      {" "}· MIS {fmtMoney(margin.totalBefore)} → NRML {fmtMoney(margin.totalAfter)}
                                    </span>
                                  )}
                                </p>
                              )}
                              {/* Carried items list */}
                              {details.carried && details.carried.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="text-[9px] font-bold text-zinc-400 dark:text-zinc-500 uppercase">Carried:</span>
                                  {details.carried.slice(0, 2).map((lbl, idx) => (
                                    <span key={idx} className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-[10px] text-indigo-600 dark:text-indigo-400 font-medium">
                                      {lbl}
                                    </span>
                                  ))}
                                  {details.carried.length > 2 && (
                                    <span className="text-[10px] text-zinc-400 font-medium">
                                      +{details.carried.length - 2} more
                                    </span>
                                  )}
                                </div>
                              )}
                              
                              {/* Closed/Liquidated items list */}
                              {details.closed && details.closed.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="text-[9px] font-bold text-zinc-400 dark:text-zinc-500 uppercase">Closed:</span>
                                  {details.closed.slice(0, 2).map((lbl, idx) => (
                                    <span key={idx} className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 text-[10px] text-rose-600 dark:text-rose-400 font-medium">
                                      {lbl}
                                    </span>
                                  ))}
                                  {details.closed.length > 2 && (
                                    <span className="text-[10px] text-zinc-400 font-medium">
                                      +{details.closed.length - 2} more
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredLogs.length === 0 && (
                    <tr>
                      <td colSpan={6} className="text-center py-8 text-zinc-400">
                        No logs match your search.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

          </div>
        </div>
      ) : (
        <div className="p-8 text-center bg-card border border-zinc-200 dark:border-border rounded-2xl text-zinc-400">
          <Calendar className="size-8 mx-auto text-zinc-300 dark:text-zinc-700 mb-2" />
          <p className="text-sm font-semibold">No active log select</p>
        </div>
      )}

      {/* POSITIONS CARRIED LOGS DETAIL MODAL */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-card w-full max-w-2xl max-h-[80vh] rounded-2xl border border-zinc-200 dark:border-border shadow-2xl overflow-hidden flex flex-col">
            
            {/* Modal header */}
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-border flex items-center justify-between gap-4 bg-zinc-50/50 dark:bg-zinc-900/30">
              <div className="flex items-center gap-2.5 bg-transparent min-w-0">
                <div className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
                  <Briefcase className="size-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-zinc-900 dark:text-foreground truncate">
                    Positions Execution Log: {selectedLog.user_name}
                  </h3>
                  <p className="text-[11px] text-zinc-400 dark:text-zinc-500 font-mono truncate">
                    Run date: {selectedLog.run_date} • ID: {selectedLog.user_client_id || selectedLog.user_id}
                  </p>
                </div>
              </div>
              
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={`/admin/users/${selectedLog.user_id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-border px-3 py-1.5 text-xs font-bold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-all shadow-sm"
                  title="Open user's administration details page in a new tab"
                >
                  <User className="size-3.5" />
                  <span>Open Profile</span>
                  <ArrowUpRight className="size-3 shrink-0" />
                </a>

                <button
                  onClick={() => setSelectedLog(null)}
                  className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-600 transition-colors cursor-pointer"
                  title="Close dialog"
                >
                  <X className="size-5" />
                </button>
              </div>
            </div>

            {/* Run summary metadata grid */}
            <div className="px-6 py-4 bg-zinc-50/30 dark:bg-zinc-900/10 border-b border-zinc-100 dark:border-border/50 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div className="space-y-0.5">
                <span className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wide">Outcome</span>
                <div>
                  <span className={`inline-flex px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                    selectedLog.action === "carried" ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/20" :
                    selectedLog.action === "partial" ? "bg-amber-50 text-amber-600 dark:bg-amber-950/20" :
                    selectedLog.action === "liquidated" ? "bg-rose-50 text-rose-600 dark:bg-rose-950/20" : "bg-zinc-100 text-zinc-500"
                  }`}>
                    {selectedLog.action}
                  </span>
                </div>
              </div>
              
              <div className="space-y-0.5">
                <span className="text-[10px] font-bold text-violet-500 dark:text-violet-400 uppercase tracking-wide">Extra margin blocked</span>
                <p className="font-semibold text-violet-700 dark:text-violet-300 font-mono">
                  {(() => {
                    const m = getLogMarginBlocked(selectedLog);
                    return m.extra > 0 ? `+${fmtMoney(m.extra)}` : fmtMoney(0);
                  })()}
                </p>
              </div>

              <div className="space-y-0.5">
                <span className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wide">Total carry margin</span>
                <p className="font-semibold text-zinc-800 dark:text-zinc-200 font-mono">
                  {(() => {
                    const m = getLogMarginBlocked(selectedLog);
                    if (m.totalAfter != null) return fmtMoney(m.totalAfter);
                    return "—";
                  })()}
                </p>
              </div>

              <div className="space-y-0.5">
                <span className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wide">MIS margin before</span>
                <p className="font-semibold text-zinc-800 dark:text-zinc-200 font-mono">
                  {(() => {
                    const m = getLogMarginBlocked(selectedLog);
                    if (m.totalBefore != null) return fmtMoney(m.totalBefore);
                    return "—";
                  })()}
                </p>
              </div>

              <div className="space-y-0.5">
                <span className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wide">Sq-Off P&L</span>
                <p className={`font-semibold font-mono ${Number(selectedLog.pnl) > 0 ? "text-emerald-600" : Number(selectedLog.pnl) < 0 ? "text-rose-600" : "text-zinc-500"}`}>
                  ₹{Number(selectedLog.pnl).toFixed(2)}
                </p>
              </div>

              <div className="space-y-0.5">
                <span className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wide">Account Equity</span>
                <p className="font-semibold text-zinc-800 dark:text-zinc-200 font-mono">
                  ₹{Number(parseDetails(selectedLog.details).equity || 0).toFixed(2)}
                </p>
              </div>
            </div>

            {/* Local position log search filter */}
            <div className="px-6 py-3 border-b border-zinc-100 dark:border-border/50 flex items-center justify-between gap-4">
              <div className="relative w-full max-w-xs">
                <Search className="absolute left-3 top-2.5 size-3.5 text-zinc-400" />
                <input
                  type="text"
                  value={posSearch}
                  onChange={(e) => setPosSearch(e.target.value)}
                  placeholder="Filter run positions list..."
                  className="w-full pl-8.5 pr-3 py-1.5 rounded-xl border border-zinc-200 dark:border-border bg-transparent text-xs outline-none focus:ring-1 focus:ring-primary/20 focus:border-primary text-zinc-900 dark:text-foreground"
                />
              </div>
              <span className="text-[10px] font-bold text-zinc-400 font-mono shrink-0">
                {filteredPositions.length} item(s) logged
              </span>
            </div>

            {/* Modal Body / Log list */}
            <div className="flex-1 overflow-y-auto p-6 min-h-0 space-y-4">
              {filteredPositions.length === 0 ? (
                <div className="text-center py-12 text-zinc-400">
                  <Briefcase className="size-8 mx-auto text-zinc-300 dark:text-zinc-800 mb-2" />
                  <p className="text-sm font-semibold">No positions logged</p>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {selectedLog.action === "skipped" 
                      ? selectedLog.details || "This user was skipped (no open intraday positions)."
                      : selectedLog.action === "failed" 
                      ? `Execution failed: ${selectedLog.error_message || "Unknown error"}`
                      : "No positions were carried or liquidated in this run."}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredPositions.map((pos, idx) => {
                    const isCarried = pos.status === "carried";
                    return (
                      <div 
                        key={idx} 
                        className={`flex items-center justify-between gap-4 p-3 rounded-xl border transition-colors ${
                          isCarried 
                            ? "bg-indigo-50/20 border-indigo-100 dark:bg-indigo-950/10 dark:border-indigo-950/30" 
                            : "bg-rose-50/20 border-rose-100 dark:bg-rose-950/10 dark:border-rose-950/30"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                            {pos.name}
                          </p>
                          <p className="text-[10px] text-zinc-400 mt-0.5 font-mono capitalize">
                            Execution type: {pos.status}
                          </p>
                          {isCarried && pos.newMargin != null && (
                            <p className="text-[10px] text-violet-600 dark:text-violet-400 mt-1 font-mono">
                              MIS {fmtMoney(pos.oldMargin)} → NRML {fmtMoney(pos.newMargin)}
                              {Number(pos.delta) > 0 ? ` (+${fmtMoney(pos.delta)} blocked)` : " (no extra block)"}
                            </p>
                          )}
                        </div>
                        
                        <span className={`px-2 py-0.5 rounded-lg text-[9px] font-bold uppercase shrink-0 ${
                          isCarried 
                            ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300" 
                            : "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                        }`}>
                          {isCarried ? "Carried" : "Closed"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Modal footer */}
            <div className="px-6 py-4 border-t border-zinc-200 dark:border-border/80 flex items-center justify-end bg-zinc-50/50 dark:bg-zinc-900/30 shrink-0">
              <button
                onClick={() => setSelectedLog(null)}
                className="px-4 py-2 bg-zinc-800 dark:bg-zinc-200 text-white dark:text-zinc-900 rounded-xl text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer shadow-sm"
              >
                Close Details
              </button>
            </div>
            
          </div>
        </div>
      )}
    </div>
  );
}

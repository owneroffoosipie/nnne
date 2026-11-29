"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  User,
  MessageSquare,
  DollarSign,
  ArrowDownToLine,
  TrendingUp,
  Send,
  Loader2,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  CalendarPlus,
  CalendarClock,
  MessageCircle,
} from "lucide-react";
import { getClientApiBase } from "@/lib/apiBase";
import FollowUpModal from "@/components/staff/FollowUpModal";
import FollowUpTaskCard from "@/components/staff/FollowUpTaskCard";
import ClientIdBadge from "@/components/ClientIdBadge";

const STATUS_STYLES = {
  pending: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
  approved: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
  completed: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
  rejected: "bg-red-100 text-red-600 dark:bg-red-950/50 dark:text-red-300",
};

const SEGMENT_LABELS = {
  option: "Options",
  stock: "Stocks",
  mcx: "MCX",
  future: "Futures",
  crypto: "Crypto",
  forex: "Forex",
  comex: "Comex",
  indices: "Indices",
  us_stocks: "US Stocks",
};

const TRADE_PAGE_SIZE = 20;

export default function StaffUserDetailPage({ role }) {
  const params = useParams();
  const router = useRouter();
  const userId = params?.id;

  const [tab, setTab] = useState("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [user, setUser] = useState(null);
  const [startingChat, setStartingChat] = useState(false);

  // Comments state
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState("");
  const [submittingComment, setSubmittingComment] = useState(false);
  const [followUps, setFollowUps] = useState([]);
  const [scheduleOpen, setScheduleOpen] = useState(false);

  // History states
  const [deposits, setDeposits] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [trades, setTrades] = useState([]);
  const [tradeSearch, setTradeSearch] = useState("");
  const [debouncedTradeSearch, setDebouncedTradeSearch] = useState("");
  const [tradeSegment, setTradeSegment] = useState("all");
  const [tradeStatus, setTradeStatus] = useState("all");
  const [tradePage, setTradePage] = useState(1);
  const [tradePagination, setTradePagination] = useState({
    page: 1,
    limit: TRADE_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [tradesLoading, setTradesLoading] = useState(false);

  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";
  const authHeaders = useMemo(
    () => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" }),
    [token]
  );
  const apiBase = getClientApiBase();

  useEffect(() => {
    const t = setTimeout(() => setDebouncedTradeSearch(tradeSearch.trim()), 300);
    return () => clearTimeout(t);
  }, [tradeSearch]);

  useEffect(() => {
    setTradePage(1);
  }, [tradeSegment, tradeStatus, debouncedTradeSearch]);

  const loadTrades = useCallback(
    async (page) => {
      if (!userId || !token) return;
      const pageNum = Math.max(1, Number(page) || 1);
      setTradesLoading(true);
      try {
        const params = new URLSearchParams({
          segment: tradeSegment,
          status: tradeStatus,
          search: debouncedTradeSearch,
          page: String(pageNum),
          limit: String(TRADE_PAGE_SIZE),
        });
        const res = await fetch(
          `${apiBase}/api/staff/users/${userId}/trade-history?${params}`,
          { headers: authHeaders }
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load trades");
        setTrades(data.trades || []);
        setTradePagination(
          data.pagination || {
            page: pageNum,
            limit: TRADE_PAGE_SIZE,
            total: (data.trades || []).length,
            totalPages: 1,
          }
        );
      } catch (err) {
        console.error("Failed to load trades:", err);
        setTrades([]);
        setTradePagination({ page: 1, limit: TRADE_PAGE_SIZE, total: 0, totalPages: 1 });
      } finally {
        setTradesLoading(false);
      }
    },
    [userId, token, tradeSegment, tradeStatus, debouncedTradeSearch, authHeaders, apiBase]
  );

  const goToTradePage = (next) => {
    if (next < 1 || next > tradePagination.totalPages) return;
    setTradePage(next);
  };

  const loadAllData = useCallback(async () => {
    if (!userId || !token) return;
    setLoading(true);
    setError("");
    try {
      // 1. Load user detail
      const resUser = await fetch(`${apiBase}/api/staff/users/${userId}`, { headers: authHeaders });
      const dataUser = await resUser.json();
      if (!resUser.ok) throw new Error(dataUser.error || "Failed to load client details");
      setUser(dataUser.user);

      // 2. Load comments
      const resComments = await fetch(`${apiBase}/api/staff/users/${userId}/comments`, { headers: authHeaders });
      const dataComments = await resComments.json();
      setComments(dataComments.comments || []);

      // 3. Load deposit history
      const resDep = await fetch(`${apiBase}/api/staff/users/${userId}/deposit-history`, { headers: authHeaders });
      const dataDep = await resDep.json();
      setDeposits(dataDep.depositRequests || []);

      // 4. Load withdrawal history
      const resWith = await fetch(`${apiBase}/api/staff/users/${userId}/withdrawal-history`, { headers: authHeaders });
      const dataWith = await resWith.json();
      setWithdrawals(dataWith.withdrawalRequests || []);

      // 5. Load this staff member's private follow-ups for the client
      const resFollowUps = await fetch(`${apiBase}/api/staff/users/${userId}/follow-ups`, { headers: authHeaders });
      const dataFollowUps = await resFollowUps.json();
      if (resFollowUps.ok) setFollowUps(dataFollowUps.followUps || []);
    } catch (err) {
      setError(err.message || "An error occurred");
    } finally {
      setLoading(false);
    }
  }, [userId, token, authHeaders, apiBase]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  useEffect(() => {
    if (user && tab === "trades") {
      loadTrades(tradePage);
    }
  }, [user, tab, tradePage, loadTrades]);

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!newComment.trim() || submittingComment) return;
    setSubmittingComment(true);
    try {
      const res = await fetch(`${apiBase}/api/staff/users/${userId}/comments`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ comment: newComment }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add comment");

      setNewComment("");
      // Reload comments list
      const resComments = await fetch(`${apiBase}/api/staff/users/${userId}/comments`, { headers: authHeaders });
      const dataComments = await resComments.json();
      setComments(dataComments.comments || []);
    } catch (err) {
      alert(err.message);
    } finally {
      setSubmittingComment(false);
    }
  };

  const scheduleFollowUp = async (values) => {
    const res = await fetch(`${apiBase}/api/staff/users/${userId}/follow-ups`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify(values),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Failed to schedule follow-up");
    await loadAllData();
    setTab("followups");
  };

  const reloadFollowUps = useCallback(async () => {
    const res = await fetch(`${apiBase}/api/staff/users/${userId}/follow-ups`, { headers: authHeaders });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setFollowUps(data.followUps || []);
  }, [apiBase, authHeaders, userId]);

  const openChatWithClient = async () => {
    if (!userId || startingChat) return;
    setStartingChat(true);
    try {
      const res = await fetch(`${apiBase}/api/staff/chat/threads`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ userId: Number(userId) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to start chat");
      const threadId = data.thread?.id;
      router.push(threadId ? `/${role}-panel/chat?thread=${threadId}` : `/${role}-panel/chat`);
    } catch (err) {
      alert(err.message || "Failed to start chat");
    } finally {
      setStartingChat(false);
    }
  };

  const fmt = (n) => {
    return Number(n ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const formatTradeQty = (t) => {
    if (t.segment === "stock") return `${t.quantity ?? "—"} shares`;
    if (t.lotSize && t.quantity != null) return `${t.quantity} lots × ${t.lotSize}`;
    return t.quantity ?? "—";
  };

  const formatTradeTime = (t) => {
    const raw = t.exitTime || t.logTime || t.entryTime;
    if (!raw) return "—";
    return new Date(raw).toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const { page: tradePageNum, totalPages, total: tradeTotal, limit: tradeLimit } = tradePagination;

  if (loading && !user) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4 py-8 text-center">
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        <Link href={`/${role}-panel/users`} className="text-sm font-semibold text-primary hover:underline">
          Back to users list
        </Link>
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-16">
      {/* Header Banner */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-200 dark:border-border pb-6">
        <div className="space-y-2">
          <Link
            href={`/${role}-panel/users`}
            className="inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200 mb-1"
          >
            <ArrowLeft className="size-4" /> Back to users
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-foreground">{user.name}</h1>
          <div className="text-sm text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span>{user.email || user.phone}</span>
            {user.clientId ? (
              <ClientIdBadge clientId={user.clientId} textClassName="font-mono text-xs font-semibold tracking-wide text-zinc-800 dark:text-zinc-200" />
            ) : (
              <span>· Client ID #{user.id}</span>
            )}
          </div>
          <div className="flex gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${STATUS_STYLES[user.status] || "bg-zinc-100 text-zinc-600"}`}>
              {user.status}
            </span>
            {Number(user.kycStatus) === 1 && (
              <span className="rounded-full bg-blue-100 dark:bg-blue-950/50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 dark:text-blue-300">
                KYC Verified
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={openChatWithClient}
            disabled={startingChat}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-border dark:bg-zinc-900 dark:text-zinc-200"
            title="Open live chat — you can message this client first"
          >
            {startingChat ? <Loader2 className="size-3.5 animate-spin" /> : <MessageCircle className="size-3.5" />}
            Message
          </button>
          <button
            onClick={() => setScheduleOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white"
          >
            <CalendarPlus className="size-3.5" />
            Schedule follow-up
          </button>
          <button
            onClick={loadAllData}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-card px-3 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 dark:border-border dark:text-zinc-300 dark:hover:bg-zinc-800 transition-colors"
          >
            <RefreshCw className="size-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="overflow-x-auto">
        <div className="inline-flex min-w-full rounded-2xl border border-zinc-200 bg-zinc-100/90 p-1 dark:border-border dark:bg-zinc-900/80 sm:min-w-0">
          {[
            { id: "overview", label: "Overview", icon: User },
            { id: "followups", label: `Follow-ups (${followUps.length})`, icon: CalendarClock },
            { id: "comments", label: "Comments", icon: MessageSquare },
            { id: "deposits", label: "Deposits", icon: DollarSign },
            { id: "withdrawals", label: "Withdrawals", icon: ArrowDownToLine },
            { id: "trades", label: "Trades", icon: TrendingUp },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all ${
                  tab === t.id
                    ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-50"
                    : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                }`}
              >
                <Icon className="size-4 opacity-80" />
                <span className="whitespace-nowrap">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Panels */}
      <div className="rounded-2xl border border-zinc-200 dark:border-border bg-card shadow-sm p-5 sm:p-6">
        {/* OVERVIEW PANEL */}
        {tab === "overview" && (
          <div className="space-y-6">
            <div className="rounded-xl border border-zinc-100 bg-zinc-50/80 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900/40">
              <p className="text-xs font-medium text-zinc-500">Registration date</p>
              <p className="mt-1 text-sm font-semibold text-zinc-900 dark:text-foreground">
                {new Date(user.createdAt).toLocaleString("en-IN", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </div>
            <h3 className="text-lg font-bold text-zinc-900 dark:text-foreground">Account Balances</h3>
            <div className="grid gap-6 sm:grid-cols-3">
              <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/50 p-4 border border-zinc-100 dark:border-zinc-800">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Main Wallet Balance</span>
                <p className="text-xl font-bold font-mono text-zinc-900 dark:text-foreground mt-2">₹{fmt(user.mainWalletBalance)}</p>
              </div>
              <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/50 p-4 border border-zinc-100 dark:border-zinc-800">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Index Options Balance</span>
                <p className="text-xl font-bold font-mono text-zinc-900 dark:text-foreground mt-2">₹{fmt(user.optionsBalance)}</p>
              </div>
              <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/50 p-4 border border-zinc-100 dark:border-zinc-800">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Stocks Wallet Balance</span>
                <p className="text-xl font-bold font-mono text-zinc-900 dark:text-foreground mt-2">₹{fmt(user.stocksBalance)}</p>
              </div>
            </div>

            <h3 className="text-lg font-bold text-zinc-900 dark:text-foreground pt-4 border-t border-zinc-100 dark:border-zinc-800">General Information</h3>
            <div className="grid gap-4 sm:grid-cols-2 text-sm">
              <div className="flex justify-between py-2.5 border-b border-zinc-100 dark:border-zinc-800">
                <span className="text-zinc-500">Client Name</span>
                <span className="font-semibold text-zinc-900 dark:text-foreground">{user.name}</span>
              </div>
              <div className="flex justify-between py-2.5 border-b border-zinc-100 dark:border-zinc-800">
                <span className="text-zinc-500">Email Address</span>
                <span className="font-semibold text-zinc-900 dark:text-foreground">{user.email || "—"}</span>
              </div>
              <div className="flex justify-between py-2.5 border-b border-zinc-100 dark:border-zinc-800">
                <span className="text-zinc-500">Phone Number</span>
                <span className="font-semibold text-zinc-900 dark:text-foreground">{user.phone || "—"}</span>
              </div>
              <div className="flex justify-between py-2.5 border-b border-zinc-100 dark:border-zinc-800">
                <span className="text-zinc-500">Registration Date</span>
                <span className="font-semibold text-zinc-900 dark:text-foreground">
                  {new Date(user.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}
                </span>
              </div>
              <div className="flex justify-between py-2.5 border-b border-zinc-100 dark:border-zinc-800">
                <span className="text-zinc-500">Deposits Enabled</span>
                <span className="font-semibold text-zinc-900 dark:text-foreground">{user.enableDeposits !== false && user.enableDeposits !== 0 ? "Yes" : "No"}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-zinc-500">Withdrawals Enabled</span>
                <span className="font-semibold text-zinc-900 dark:text-foreground">{user.enableWithdrawals !== false && user.enableWithdrawals !== 0 ? "Yes" : "No"}</span>
              </div>
            </div>
          </div>
        )}

        {/* FOLLOW-UPS PANEL */}
        {tab === "followups" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-zinc-900 dark:text-foreground">Follow-up plan</h3>
                <p className="text-sm text-zinc-500">Your private scheduled interactions and saved notes for this client.</p>
              </div>
              <button
                type="button"
                onClick={() => setScheduleOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white"
              >
                <CalendarPlus className="size-4" /> New follow-up
              </button>
            </div>
            {followUps.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-300 py-12 text-center dark:border-border">
                <CalendarClock className="mx-auto size-8 text-zinc-300" />
                <p className="mt-2 text-sm text-zinc-500">No follow-ups scheduled for this client.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {followUps.map((followUp) => (
                  <FollowUpTaskCard
                    key={followUp.id}
                    task={followUp}
                    role={role}
                    onChanged={reloadFollowUps}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* COMMENTS PANEL */}
        {tab === "comments" && (
          <div className="space-y-6">
            <h3 className="text-lg font-bold text-zinc-900 dark:text-foreground">Communication Log & Comments</h3>
            
            <form onSubmit={handleAddComment} className="space-y-3">
              <textarea
                placeholder="Write a private comment or call update log for this client..."
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                className="w-full min-h-[100px] rounded-lg border border-zinc-200 dark:border-border p-3 text-sm text-zinc-900 dark:text-foreground bg-white dark:bg-zinc-900 outline-none focus:border-primary placeholder-zinc-400"
                required
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submittingComment || !newComment.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-50 transition-opacity"
                >
                  <Send className="size-4" />
                  {submittingComment ? "Posting..." : "Post Comment"}
                </button>
              </div>
            </form>

            <div className="space-y-4 pt-6 border-t border-zinc-100 dark:border-zinc-800">
              {comments.length === 0 ? (
                <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center py-6">No comments or activity logs yet.</p>
              ) : (
                <div className="space-y-4">
                  {comments.map((c) => (
                    <div key={c.id} className="rounded-xl border border-zinc-100 bg-zinc-50/50 p-4 dark:border-zinc-800 dark:bg-zinc-900/30">
                      <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 mb-2">
                        <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                          {c.authorName} ({c.authorRole})
                        </span>
                        <span>
                          {new Date(c.createdAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <p className="text-sm text-zinc-800 dark:text-zinc-300 whitespace-pre-wrap">{c.comment}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* DEPOSITS PANEL */}
        {tab === "deposits" && (
          <div className="space-y-6">
            <h3 className="text-lg font-bold text-zinc-900 dark:text-foreground">Deposit Requests</h3>
            {deposits.length === 0 ? (
              <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center py-10">No deposit history recorded.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="border-b border-zinc-100 text-xs font-semibold text-zinc-500 uppercase dark:border-zinc-800 dark:text-zinc-400">
                    <tr>
                      <th className="py-3 px-2">Amount</th>
                      <th className="py-3 px-2">Reference</th>
                      <th className="py-3 px-2">Status</th>
                      <th className="py-3 px-2">Requested At</th>
                      <th className="py-3 px-2">Action Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {deposits.map((d) => (
                      <tr key={d.id}>
                        <td className="py-3 px-2 font-mono font-semibold text-zinc-900 dark:text-foreground">₹{fmt(d.amount)}</td>
                        <td className="py-3 px-2 font-mono text-xs">{d.paymentReference || `DEP${String(d.id).padStart(6, '0')}`}</td>
                        <td className="py-3 px-2">
                          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLES[d.status] || "bg-zinc-100"}`}>
                            {d.status}
                          </span>
                        </td>
                        <td className="py-3 px-2 text-zinc-500 dark:text-zinc-400">
                          {new Date(d.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                        </td>
                        <td className="py-3 px-2 text-zinc-500 dark:text-zinc-400">
                          {d.completedAt
                            ? new Date(d.completedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* WITHDRAWALS PANEL */}
        {tab === "withdrawals" && (
          <div className="space-y-6">
            <h3 className="text-lg font-bold text-zinc-900 dark:text-foreground">Withdrawal Requests</h3>
            {withdrawals.length === 0 ? (
              <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center py-10">No withdrawal history recorded.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="border-b border-zinc-100 text-xs font-semibold text-zinc-500 uppercase dark:border-zinc-800 dark:text-zinc-400">
                    <tr>
                      <th className="py-3 px-2">Amount</th>
                      <th className="py-3 px-2">UPI ID</th>
                      <th className="py-3 px-2">Status</th>
                      <th className="py-3 px-2">Requested At</th>
                      <th className="py-3 px-2">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {withdrawals.map((w) => (
                      <tr key={w.id}>
                        <td className="py-3 px-2 font-mono font-semibold text-zinc-900 dark:text-foreground">₹{fmt(w.amount)}</td>
                        <td className="py-3 px-2 font-mono text-xs">{w.upiId || "—"}</td>
                        <td className="py-3 px-2">
                          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLES[w.status] || "bg-zinc-100"}`}>
                            {w.status}
                          </span>
                        </td>
                        <td className="py-3 px-2 text-zinc-500 dark:text-zinc-400">
                          {new Date(w.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                        </td>
                        <td className="py-3 px-2 text-xs text-red-500 dark:text-red-400">{w.rejectionNote || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TRADES PANEL */}
        {tab === "trades" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-zinc-900 dark:text-foreground">Trade history</h3>
                <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">
                  {tradeTotal > 0
                    ? `${tradeTotal} record${tradeTotal === 1 ? "" : "s"} · ${TRADE_PAGE_SIZE} per page`
                    : "Paginated activity log"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => loadTrades(tradePage)}
                disabled={tradesLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 disabled:opacity-50 dark:border-border dark:bg-zinc-900 dark:text-zinc-300"
              >
                <RefreshCw className={`size-3.5 ${tradesLoading ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            <div className="flex flex-wrap gap-3 rounded-xl border border-zinc-200 bg-zinc-50/80 p-3 dark:border-border dark:bg-zinc-900/40">
              <input
                type="text"
                placeholder="Search symbol or instrument…"
                value={tradeSearch}
                onChange={(e) => setTradeSearch(e.target.value)}
                className="min-w-[160px] flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-900 dark:text-foreground"
              />
              <select
                value={tradeSegment}
                onChange={(e) => setTradeSegment(e.target.value)}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-900 dark:text-foreground"
              >
                <option value="all">All segments</option>
                <option value="options">Index Options</option>
                <option value="stocks">Stocks</option>
                <option value="mcx">MCX</option>
                <option value="future">Futures</option>
              </select>
              <select
                value={tradeStatus}
                onChange={(e) => setTradeStatus(e.target.value)}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-900 dark:text-foreground"
              >
                <option value="all">All statuses</option>
                <option value="open">Open</option>
                <option value="closed">Closed</option>
              </select>
            </div>

            {tradesLoading && trades.length === 0 ? (
              <div className="flex justify-center py-16">
                <Loader2 className="size-7 animate-spin text-primary" />
              </div>
            ) : trades.length === 0 ? (
              <p className="rounded-xl border border-dashed border-zinc-300 py-12 text-center text-sm text-zinc-500 dark:border-border dark:text-zinc-400">
                No trades match these filters.
              </p>
            ) : (
              <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-border">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                    <thead className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:border-border dark:bg-zinc-900/50 dark:text-zinc-400">
                      <tr>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Instrument</th>
                        <th className="px-4 py-3">Side</th>
                        <th className="px-4 py-3">Segment</th>
                        <th className="px-4 py-3 text-right">Qty</th>
                        <th className="px-4 py-3 text-right">Entry</th>
                        <th className="px-4 py-3 text-right">Exit</th>
                        <th className="px-4 py-3 text-right">PnL</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-border">
                      {trades.map((t) => (
                        <tr key={t.id} className="hover:bg-zinc-50/60 dark:hover:bg-zinc-800/20">
                          <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                            {formatTradeTime(t)}
                          </td>
                          <td className="px-4 py-3 font-semibold text-zinc-900 dark:text-foreground">
                            {t.instrumentName || "—"}
                          </td>
                          <td className="px-4 py-3 uppercase text-xs font-bold">
                            <span
                              className={
                                t.side === "buy" || t.side === "long"
                                  ? "text-blue-600 dark:text-blue-400"
                                  : "text-rose-600 dark:text-rose-400"
                              }
                            >
                              {t.side || "—"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs capitalize text-zinc-600 dark:text-zinc-300">
                            {SEGMENT_LABELS[t.segment] || t.segment || "—"}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs">{formatTradeQty(t)}</td>
                          <td className="px-4 py-3 text-right font-mono text-xs">
                            {t.entryPrice != null ? `₹${fmt(t.entryPrice)}` : "—"}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs">
                            {t.exitPrice != null ? `₹${fmt(t.exitPrice)}` : "—"}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs">
                            {t.pnl != null ? (
                              <span className={Number(t.pnl) >= 0 ? "text-emerald-600" : "text-rose-600"}>
                                {Number(t.pnl) >= 0 ? "+" : ""}₹{fmt(t.pnl)}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                                t.status === "open"
                                  ? "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300"
                                  : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                              }`}
                            >
                              {t.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-col gap-3 border-t border-zinc-200 bg-zinc-50/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-border dark:bg-zinc-900/30">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {tradeTotal > 0 ? (
                      <>
                        Showing {(tradePageNum - 1) * tradeLimit + 1}–
                        {Math.min(tradePageNum * tradeLimit, tradeTotal)} of {tradeTotal}
                      </>
                    ) : (
                      "No results"
                    )}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => goToTradePage(tradePageNum - 1)}
                      disabled={tradePageNum <= 1 || tradesLoading}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 dark:border-border dark:bg-zinc-900 dark:text-zinc-300"
                    >
                      <ChevronLeft className="size-4" />
                      Previous
                    </button>
                    <span className="px-2 text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      Page {tradePageNum} of {totalPages}
                    </span>
                    <button
                      type="button"
                      onClick={() => goToTradePage(tradePageNum + 1)}
                      disabled={tradePageNum >= totalPages || tradesLoading}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 dark:border-border dark:bg-zinc-900 dark:text-zinc-300"
                    >
                      Next
                      <ChevronRight className="size-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <FollowUpModal
        open={scheduleOpen}
        title={`Schedule follow-up with ${user.name}`}
        onClose={() => setScheduleOpen(false)}
        onSubmit={scheduleFollowUp}
      />
    </div>
  );
}

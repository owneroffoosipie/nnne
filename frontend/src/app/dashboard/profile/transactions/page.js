"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Landmark,
  Loader2,
  Bot,
  Receipt,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import TransactionAmountStack from "@/components/TransactionAmountStack";
import {
  displayTransactionAmount,
  formatMarginReturnedLine,
  formatSignedAmount,
} from "@/lib/transactionAmount";
import {
  FeatureAlert,
  FeatureCard,
  FeatureEmptyState,
  FeatureLoader,
  FeaturePageBody,
  FeaturePageShell,
  TradePageHeader,
} from "@/components/FeaturePageUi";

const API_BASE = "";
const PAGE_SIZE = 30;
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num) ? "—" : "₹" + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const TYPE_META = {
  wallet_deposit: { label: "Deposit", Icon: ArrowDownLeft, accent: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400" },
  wallet_withdraw: { label: "Withdrawal", Icon: ArrowUpRight, accent: "bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400" },
  fd_invest: { label: "Bot Deploy", Icon: Bot, accent: "bg-cyan-50 text-cyan-600 dark:bg-cyan-950/50 dark:text-cyan-400" },
  fd_profit: { label: "Bot Yield", Icon: Bot, accent: "bg-cyan-50 text-cyan-600 dark:bg-cyan-950/50 dark:text-cyan-400" },
  fd_close: { label: "Bot Stopped", Icon: Bot, accent: "bg-cyan-50 text-cyan-600 dark:bg-cyan-950/50 dark:text-cyan-400" },
  option_buy: { label: "Option Buy", Icon: TrendingUp, accent: "bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400" },
  option_sell: { label: "Option Sell", Icon: TrendingUp, accent: "bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400" },
  option_close: { label: "Option Closed", Icon: TrendingUp, accent: "bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400" },
  option_gtt: { label: "Limit Order", Icon: TrendingUp, accent: "bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400" },
  option_gtt_exec: { label: "Limit Executed", Icon: TrendingUp, accent: "bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400" },
  portfolio_square_off: { label: "Auto square-off", Icon: RefreshCw, accent: "bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400" },
  stock_buy: { label: "Stock Buy", Icon: Landmark, accent: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300" },
  stock_sell: { label: "Stock Sell", Icon: Landmark, accent: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300" },
  crypto_buy: { label: "Crypto Buy", Icon: TrendingUp, accent: "bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400" },
  crypto_sell: { label: "Crypto Sell", Icon: TrendingUp, accent: "bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400" },
  crypto_close: { label: "Crypto Closed", Icon: TrendingUp, accent: "bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400" },
  intl_buy: { label: "Market Buy", Icon: TrendingUp, accent: "bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400" },
  intl_sell: { label: "Market Sell", Icon: TrendingUp, accent: "bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400" },
  intl_close: { label: "Position Closed", Icon: TrendingUp, accent: "bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400" },
  us_stock_buy: { label: "US Stock Buy", Icon: Landmark, accent: "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400" },
  us_stock_sell: { label: "US Stock Sell", Icon: Landmark, accent: "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400" },
  us_stock_close: { label: "US Stock Closed", Icon: Landmark, accent: "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400" },
  distributor_withdraw: { label: "Distributor Payout", Icon: ArrowUpRight, accent: "bg-teal-50 text-teal-600 dark:bg-teal-950/50 dark:text-teal-400" },
  referral_reward: { label: "Referral", Icon: ArrowDownLeft, accent: "bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-400" },
  referral_to_main: { label: "Referral → Main", Icon: ArrowDownLeft, accent: "bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-400" },
  paper_topup: { label: "Paper Top-up", Icon: ArrowDownLeft, accent: "bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400" },
  admin_balance_credit: { label: "Balance added by admin", Icon: ArrowDownLeft, accent: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400" },
  admin_balance_debit: { label: "Balance deducted by admin", Icon: ArrowUpRight, accent: "bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400" },
};

function typeMeta(type) {
  return TYPE_META[type] || { label: type || "Transaction", Icon: Receipt, accent: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300" };
}

function dayKey(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "unknown";
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function dayLabel(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "Unknown";
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (dayKey(d) === dayKey(today)) return "Today";
  if (dayKey(d) === dayKey(yesterday)) return "Yesterday";
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

function formatTime(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

function formatAmount(t) {
  const n = displayTransactionAmount(t.amount, t.type, t.description, t.title);
  if (n == null) return null;
  return `${n >= 0 ? "+" : "−"}${fmt(Math.abs(n))}`;
}

export default function TransactionsPage() {
  const [transactions, setTransactions] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState("");
  const sentinelRef = useRef(null);
  const loadingMoreRef = useRef(false);

  const fetchPage = useCallback(async (pageNum, { append } = { append: false }) => {
    const tok = token();
    if (!tok) {
      setLoadError("Please log in again to view transactions.");
      setLoading(false);
      setHasMore(false);
      return;
    }

    if (append) {
      if (loadingMoreRef.current) return;
      loadingMoreRef.current = true;
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    setLoadError("");

    try {
      const r = await fetch(`${API_BASE}/api/user/transactions?page=${pageNum}&limit=${PAGE_SIZE}`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      const d = await safeJson(r, null);
      if (!r.ok) {
        const msg = d?.error || (r.status === 401 ? "Session expired. Please log in again." : "Could not load transactions.");
        setLoadError(msg);
        if (!append) {
          setTransactions([]);
          setHasMore(false);
          setTotal(0);
        }
        return;
      }
      if (!d || typeof d !== "object") {
        setLoadError("Invalid response from server.");
        if (!append) setTransactions([]);
        return;
      }

      const next = Array.isArray(d.transactions) ? d.transactions : [];
      const pagination = d.pagination || {};
      const totalCount = Number(pagination.total) || 0;
      const totalPages = Number(pagination.totalPages) || 1;

      setTotal(totalCount);
      setPage(pageNum);
      setHasMore(pageNum < totalPages && next.length > 0);
      setTransactions((prev) => {
        if (!append) return next;
        const seen = new Set(prev.map((t) => t.id));
        return [...prev, ...next.filter((t) => !seen.has(t.id))];
      });
    } catch {
      setLoadError("Network error. Check your connection and try again.");
      if (!append) {
        setTransactions([]);
        setHasMore(false);
      }
    } finally {
      setLoading(false);
      setLoadingMore(false);
      loadingMoreRef.current = false;
    }
  }, []);

  useEffect(() => {
    fetchPage(1, { append: false });
  }, [fetchPage]);

  const loadMore = useCallback(() => {
    if (!hasMore || loading || loadingMoreRef.current) return;
    fetchPage(page + 1, { append: true });
  }, [fetchPage, hasMore, loading, page]);

  useEffect(() => {
    if (!hasMore || loading) return;
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore();
      },
      { rootMargin: "240px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loadMore, loading, transactions.length]);

  const grouped = useMemo(() => {
    const groups = [];
    let currentKey = null;
    for (const t of transactions) {
      const created = t.createdAt ?? t.created_at;
      const key = dayKey(created);
      if (key !== currentKey) {
        groups.push({ key, label: dayLabel(created), items: [t] });
        currentKey = key;
      } else {
        groups[groups.length - 1].items.push(t);
      }
    }
    return groups;
  }, [transactions]);

  return (
    <FeaturePageShell wide>
      <TradePageHeader
        title="Transaction History"
        subtitle={total > 0 ? `${total.toLocaleString("en-IN")} transactions` : "Wallet & trading activity"}
        backHref="/dashboard/profile"
      />
      <FeaturePageBody className="!pt-2">
        {loadError && (
          <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            {loadError}
            <button
              type="button"
              onClick={() => fetchPage(1, { append: false })}
              className="ml-2 font-semibold underline underline-offset-2"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="space-y-6">
            {[0, 1].map((g) => (
              <div key={g} className="space-y-2">
                <div className="h-3 w-20 animate-pulse rounded bg-zinc-200 dark:bg-zinc-700" />
                <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-border dark:bg-card">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="flex items-center gap-3 border-b border-zinc-100 px-4 py-3.5 last:border-0 dark:border-border">
                      <div className="size-10 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="h-3.5 w-36 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />
                        <div className="h-3 w-48 animate-pulse rounded bg-zinc-50 dark:bg-zinc-800/80" />
                      </div>
                      <div className="h-4 w-16 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : !loadError && transactions.length === 0 ? (
          <FeatureEmptyState
            title="No transactions yet"
            subtitle="Deposits, withdrawals, and trades will show up here"
          />
        ) : (
          <div className="space-y-5">
            {grouped.map((group) => (
              <section key={group.key}>
                <div className="mb-2 flex items-center gap-2 px-1">
                  <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500 dark:text-muted-foreground">
                    {group.label}
                  </h2>
                  <div className="h-px flex-1 bg-zinc-200/80 dark:bg-border" />
                </div>
                <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-border dark:bg-card dark:shadow-none">
                  {group.items.map((t) => {
                    const created = t.createdAt ?? t.created_at;
                    const meta = typeMeta(t.type);
                    const Icon = meta.Icon;
                    const title = t.title || meta.label;
                    const primaryAmt = formatSignedAmount(t.amount, t.type, t.description, t.title);
                    const marginReturned = formatMarginReturnedLine(t.description);
                    const showAmountStack = primaryAmt != null || marginReturned != null;
                    return (
                      <div
                        key={t.id}
                        className="flex items-start gap-3 border-b border-zinc-100 px-3.5 py-3.5 last:border-b-0 sm:px-4 lg:items-center lg:gap-4 lg:px-5 lg:py-4 lg:hover:bg-zinc-50/80 dark:border-border dark:lg:hover:bg-zinc-800/50"
                      >
                        <div className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl lg:mt-0 ${meta.accent}`}>
                          <Icon className="size-[18px]" strokeWidth={2.25} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="truncate text-[15px] font-semibold text-zinc-900 dark:text-foreground">{title}</p>
                              {t.description ? (
                                <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-zinc-500 dark:text-muted-foreground lg:line-clamp-1">
                                  {t.description}
                                </p>
                              ) : null}
                              <p className="mt-1 text-[11px] text-zinc-400 dark:text-muted-foreground lg:hidden">{formatTime(created)}</p>
                            </div>
                            {showAmountStack && (
                              <div className="shrink-0 text-right">
                                <TransactionAmountStack
                                  amount={t.amount}
                                  type={t.type}
                                  description={t.description}
                                  title={t.title}
                                  primaryClassName="text-sm font-semibold tabular-nums"
                                  secondaryClassName="text-[10px] font-medium tabular-nums text-sky-700 dark:text-sky-400"
                                />
                              </div>
                            )}
                          </div>
                          <p className="mt-1.5 hidden text-xs text-zinc-400 dark:text-muted-foreground lg:block">
                            {created
                              ? new Date(created).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
                              : "—"}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}

            <div ref={sentinelRef} className="flex flex-col items-center justify-center py-5">
              {loadingMore ? (
                <div className="flex items-center gap-2 text-sm text-zinc-500 dark:text-muted-foreground">
                  <Loader2 className="size-4 animate-spin text-primary" />
                  Loading more…
                </div>
              ) : hasMore ? (
                <button
                  type="button"
                  onClick={loadMore}
                  className="rounded-full border border-zinc-200 bg-white px-4 py-2 text-xs font-medium text-zinc-600 shadow-sm hover:bg-zinc-50 dark:border-border dark:bg-card dark:text-foreground dark:hover:bg-zinc-800"
                >
                  Load more
                </button>
              ) : transactions.length > 0 ? (
                <p className="text-xs text-zinc-400 dark:text-muted-foreground">You&apos;re all caught up</p>
              ) : null}
            </div>
          </div>
        )}
      </FeaturePageBody>
    </FeaturePageShell>
  );
}

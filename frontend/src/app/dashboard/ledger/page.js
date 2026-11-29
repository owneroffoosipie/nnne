"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { ChevronDown } from "lucide-react";
import { Loader2, CheckCircle2, AlertTriangle, RefreshCw } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import EmptyState from "@/components/EmptyState";
import { groupOrdersByDay, isGenericOrderTitle, summarizeExecutedOrder } from "@/lib/orderHistory";

const API_BASE = "";
const EXECUTED_PAGE_SIZE = 40;

function OrdersEmpty({ icon, title, subtitle }) {
  return (
    <div className="px-4 py-8">
      <EmptyState icon={icon} title={title} subtitle={subtitle} compact />
    </div>
  );
}

function OrdersSkeleton({ count = 8 }) {
  return (
    <div>
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="animate-pulse border-b border-zinc-100 px-4 py-3 dark:border-zinc-800/80"
        >
          <div className="flex justify-between gap-2">
            <div className="h-2.5 w-24 rounded bg-zinc-100 dark:bg-zinc-800" />
            <div className="h-2.5 w-10 rounded bg-zinc-100 dark:bg-zinc-800" />
          </div>
          <div className="mt-2 flex justify-between gap-3">
            <div className="h-3.5 w-40 rounded bg-zinc-100 dark:bg-zinc-800" />
            <div className="h-3.5 w-16 rounded bg-zinc-100 dark:bg-zinc-800" />
          </div>
          <div className="mt-1.5 h-2.5 w-28 rounded bg-zinc-50 dark:bg-zinc-800/60" />
        </div>
      ))}
    </div>
  );
}

function OrderDayHeader({ label, count, isFirst }) {
  return (
    <div
      className={`sticky top-0 z-[2] border-b border-dashed border-zinc-300/90 bg-[var(--dash-bg)]/95 px-4 py-3 backdrop-blur-md dark:border-zinc-600 dark:bg-background/95 ${
        isFirst ? "mt-0" : "mt-2 border-t border-dashed border-zinc-300/90 pt-4 dark:border-zinc-600"
      }`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[15px] font-bold tracking-[-0.02em] text-zinc-800 dark:text-zinc-100">{label}</p>
        <p className="shrink-0 text-[11px] font-semibold tabular-nums text-zinc-500">
          {count} {count === 1 ? "trade" : "trades"}
        </p>
      </div>
    </div>
  );
}

function OrderRow({ order }) {
  const s = summarizeExecutedOrder(order);
  const [descOpen, setDescOpen] = useState(false);
  const desc = s.description;
  const descLong = desc && desc.length > 120;

  return (
    <div className="border-b border-zinc-100 px-4 py-3 dark:border-zinc-800/80">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-[12px] tabular-nums">
          <span className={`font-semibold ${s.actionClass}`}>{s.action}</span>
          {s.qtyLabel ? (
            <>
              <span className="text-zinc-400"> · </span>
              <span className="font-medium text-zinc-700 dark:text-zinc-300">{s.qtyLabel}</span>
            </>
          ) : null}
          {s.priceFmt != null ? (
            <>
              <span className="text-zinc-400"> · @ </span>
              <span className="text-zinc-500">{s.priceFmt}</span>
            </>
          ) : null}
        </p>
        {s.limitBadge ? (
          <span
            className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${s.limitBadge}`}
          >
            LIMIT
          </span>
        ) : null}
      </div>
      <div className="mt-1 flex items-start justify-between gap-3">
        <p className="min-w-0 truncate text-[13px] font-semibold leading-snug tracking-[-0.01em] text-zinc-800 dark:text-zinc-200">
          {s.instrument}
        </p>
        <p className={`shrink-0 text-[14px] font-bold tabular-nums tracking-[-0.02em] ${s.rightClass}`}>
          {s.rightValue}
        </p>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-zinc-400">
        <span>{s.footerLeft}</span>
        {s.footerRight ? <span className="shrink-0 tabular-nums">{s.footerRight}</span> : null}
      </div>
      {s.title && !isGenericOrderTitle(s.title) && s.title !== s.instrument ? (
        <p className="mt-1 text-[11px] font-medium text-zinc-400">{s.title}</p>
      ) : null}
      {desc ? (
        <div className="mt-1.5">
          <p
            className={`text-[12px] leading-relaxed text-zinc-500 dark:text-zinc-400 ${
              descOpen ? "whitespace-pre-wrap break-words" : descLong ? "line-clamp-3" : ""
            }`}
          >
            {desc}
          </p>
          {descLong ? (
            <button
              type="button"
              onClick={() => setDescOpen((v) => !v)}
              className="mt-1 inline-flex items-center gap-0.5 text-[11px] font-semibold text-primary"
            >
              {descOpen ? "Show less" : "Show full details"}
              <ChevronDown className={`size-3 transition-transform ${descOpen ? "rotate-180" : ""}`} />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export default function LedgerPage() {
  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const loadMoreSentinelRef = useRef(null);

  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";

  const applyPage = useCallback((d, append) => {
    const next = d.orders || [];
    setOrders((prev) => {
      const merged = append ? [...prev, ...next] : next;
      const t = d.total != null && d.total !== "" ? Number(d.total) : merged.length;
      setTotal(t);
      setHasMore(d.hasMore != null ? !!d.hasMore : merged.length < t);
      return merged;
    });
  }, []);

  const fetchExecuted = useCallback(
    (offset = 0, append = false) => {
      if (!token) return Promise.resolve();
      const params = new URLSearchParams({
        limit: String(EXECUTED_PAGE_SIZE),
        offset: String(offset),
      });
      return fetch(`${API_BASE}/api/user/gtt-orders/executed?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(async (r) => {
          const d = await safeJson(r, {});
          if (!r.ok) throw new Error(d.error || "Failed to fetch orders");
          return d;
        })
        .then((d) => applyPage(d, append));
    },
    [token, applyPage]
  );

  const reload = useCallback(async () => {
    if (!token) return;
    setRefreshing(true);
    setError(false);
    try {
      await fetchExecuted(0, false);
    } catch {
      setError(true);
    } finally {
      setRefreshing(false);
    }
  }, [token, fetchExecuted]);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(false);
    fetchExecuted(0, false)
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [token, fetchExecuted]);

  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMore || loading) return;
    setLoadingMore(true);
    try {
      await fetchExecuted(orders.length, true);
    } catch {
      setError(true);
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loadingMore, loading, fetchExecuted, orders.length]);

  useEffect(() => {
    if (!hasMore) return;
    const el = loadMoreSentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore();
      },
      { rootMargin: "200px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loadMore, orders.length]);

  const dayGroups = groupOrdersByDay(orders);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--dash-bg)] dark:bg-background">
      <div className="z-10 flex shrink-0 items-center justify-between gap-3 border-b border-zinc-100 px-4 py-2.5 dark:border-zinc-800">
        <p className="text-[12px] text-zinc-500">
          {total > 0 ? (
            <>
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">{total}</span>{" "}
              {total === 1 ? "trade" : "trades"}
            </>
          ) : (
            "Buy · sell · close — each row is one fill"
          )}
        </p>
        <button
          type="button"
          onClick={reload}
          disabled={refreshing || loading}
          className="flex size-8 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-600 disabled:opacity-50 dark:hover:bg-zinc-800"
          aria-label="Refresh orders"
        >
          <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
        </button>
      </div>

      <div
        data-sheet-lock-scroll=""
        className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain touch-pan-y bg-[var(--dash-bg)] pb-24 [-webkit-overflow-scrolling:touch] dark:bg-background lg:pb-3"
      >
        {loading ? (
          <OrdersSkeleton />
        ) : error && orders.length === 0 ? (
          <OrdersEmpty
            icon={AlertTriangle}
            title="Could not load orders"
            subtitle="Pull to refresh or try again."
          />
        ) : orders.length === 0 ? (
          <OrdersEmpty
            icon={CheckCircle2}
            title="No filled orders yet"
            subtitle="When you buy, sell, or close a trade, it will show here with P&L or margin."
          />
        ) : (
          <div>
            {dayGroups.map((group, gi) => (
              <section key={group.key}>
                <OrderDayHeader label={group.label} count={group.items.length} isFirst={gi === 0} />
                {group.items.map((order) => (
                  <OrderRow key={order.id} order={order} />
                ))}
              </section>
            ))}
            {hasMore && (
              <div ref={loadMoreSentinelRef} className="flex justify-center py-4">
                {loadingMore ? (
                  <Loader2 className="size-5 animate-spin text-primary" />
                ) : (
                  <button type="button" onClick={loadMore} className="text-sm font-semibold text-primary">
                    Load more
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
"use client";

import { useState, useEffect, useCallback, useMemo, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, usePathname } from "next/navigation";
import {
  Loader2,
  X,
  Check,
  Target,
  PieChart,
  Pencil,
  Trash2,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useLtp, useLtpTokens } from "@/hooks/useLtp";
import { closeOrderSide, resolveQuoteSpread, syntheticQuote } from "@/lib/spreadQuote";
import { positionMarkPrice } from "@/lib/positionMarkPrice";
import { enrichPortfolioSpreads, fetchPortfolioSpreadCatalog } from "@/lib/portfolioSpread";
import { useAppSettings, useIsLtpTradingMode } from "@/context/AppSettingsContext";
import { markPriceLabel } from "@/lib/tradingPriceMode";
import { safeJson } from "@/lib/safeJson";
import PositionBottomSheet from "@/components/PositionBottomSheet";
import SlTpBadge from "@/components/SlTpBadge";
import { usePanelResize, ResizeHandle } from "@/components/usePanelResize";
import { useSubscription } from "@/context/SubscriptionContext";
import { dispatchWalletRefresh } from "@/lib/walletRefresh";
import { useFreeMargin } from "@/hooks/useFreeMargin";
import EmptyState from "@/components/EmptyState";
import { replacePortfolioTabUrl } from "@/lib/dashboardTabs";
import { DASH_CANVAS, DASH_ELEVATED_CARD, DASH_PAGE_FILL, DASH_UP_TEXT, DASH_DOWN_TEXT } from "@/lib/dashboardUi";
import { fmt as fmtWallet } from "@/lib/walletUi";

const API_BASE = "";

const TABS = [
  { id: "open", label: "Active" },
  { id: "pending", label: "Pending" },
  { id: "completed", label: "Completed" },
];

const SEGMENT_BADGE = {
  crypto: "CRY",
  option: "OPT",
  stock: "NSE",
  mcx: "MCX",
  future: "FUT",
  forex: "FX",
  comex: "CMX",
  indices: "IDX",
  us_stock: "US",
};

function playSuccessSound() {
  if (typeof window === "undefined") return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const playTone = (freq, start, duration) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      osc.type = "sine";
      gain.gain.setValueAtTime(0.15, start);
      gain.gain.exponentialRampToValueAtTime(0.01, start + duration);
      osc.start(start);
      osc.stop(start + duration);
    };
    playTone(523.25, 0, 0.15);
    playTone(659.25, 0.15, 0.2);
  } catch {}
}

function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num) ? "—" : num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtPnl(pnl) {
  if (pnl == null || pnl === "" || isNaN(Number(pnl))) return null;
  const num = Number(pnl);
  const prefix = num >= 0 ? "+" : "";
  return `${prefix}${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function gttOpenNeedsMargin(order) {
  if (!order || order.positionId) return false;
  return order.side === "BUY" || order.side === "SELL";
}

function liveOptionPnl(pos, ltp, pnlMode) {
  if (pos.isClosed) return pos.pnl;
  const qty = Math.abs(pos.quantity);
  const unrealized =
    ltp == null
      ? null
      : pos.side === "SELL"
        ? (pos.avgPrice - ltp) * qty
        : (ltp - pos.avgPrice) * qty;
  if (pnlMode === "day") {
    if (unrealized == null) return pos.realizedToday ?? pos.pnl;
    return (pos.realizedToday ?? 0) + unrealized;
  }
  return unrealized ?? pos.pnl;
}

function liveHoldingPnl(h, ltp, pnlMode) {
  if (ltp == null || h.isClosed) return h.pnl;
  const unrealized =
    h.side === "SELL"
      ? (h.avgPrice - ltp) * h.quantity
      : (ltp - h.avgPrice) * h.quantity;
  if (pnlMode === "day") return (h.realizedToday ?? 0) + unrealized;
  return unrealized;
}

function holdingToPortfolioItem(h) {
  return {
    id: h.positionId ?? `stock-${h.instrumentId}`,
    instrumentToken: h.instrumentToken,
    displayName: h.name,
    instrumentId: h.instrumentId,
    usStockInstrumentId: h.usStockInstrumentId,
    isUsStock: h.isUsStock ?? false,
    assetType: "stock",
    kind: "stock",
    side: h.side || "BUY",
    lots: h.quantity,
    lotSize: 1,
    quantity: h.quantity,
    avgPrice: h.avgPrice,
    gttLots: h.gttLots ?? 0,
    isClosed: h.isClosed ?? false,
    productTag: h.productTag,
    policy: h.policy,
    marginUsed: h.marginUsed ?? 0,
    productType: h.productType,
    createdAt: h.createdAt,
    openPnl: h.openPnl,
    realizedToday: h.realizedToday,
    pnl: h.pnl,
    ltp: h.ltp,
    spreadDeviation: h.spreadDeviation ?? h.spread_deviation ?? 0,
    pendingGtt: h.pendingGtt ?? null,
    slTpEnabled: h.slTpEnabled ?? false,
    hasTp: h.hasTp ?? false,
    hasSl: h.hasSl ?? false,
    slTpLabel: h.slTpLabel ?? null,
    slTpTypeLabel: h.slTpTypeLabel ?? null,
  };
}

function spreadFieldsFrom(item) {
  return {
    spreadDeviation: item.spreadDeviation ?? item.spread_deviation ?? 0,
    optionSpreadPercent: item.optionSpreadPercent ?? item.option_spread_percent ?? null,
    optionSpreadCapRs: item.optionSpreadCapRs ?? item.option_spread_cap_rs ?? null,
    isMcx: item.isMcx ?? item.is_mcx ?? false,
    strikeId: item.strikeId ?? item.strike_id ?? null,
    optionType: item.optionType ?? item.option_type ?? null,
  };
}

function tagPortfolioItem(item) {
  const market = item.market;
  const spreads = spreadFieldsFrom(item);
  if (market === "forex" || market === "comex" || market === "indices") {
    return { ...item, ...spreads, assetType: market, kind: "intl", market };
  }
  if (item.kind === "crypto" || item.cryptoInstrumentId) {
    return { ...item, ...spreads, assetType: "crypto", kind: "crypto" };
  }
  if (item.assetType === "stock" || item.kind === "stock" || item.isUsStock) {
    return { ...item, ...spreads, assetType: "stock", kind: "stock" };
  }
  return {
    ...item,
    ...spreads,
    assetType: item.optionType === "FUT" ? "future" : item.optionType === "IDX" ? "index" : "option",
    kind: "option",
  };
}

function livePortfolioPnl(item, ltp, pnlMode) {
  if (item.assetType === "stock") return liveHoldingPnl(item, ltp, pnlMode);
  return liveOptionPnl(item, ltp, pnlMode);
}

function segmentForItem(item) {
  if (item.kind === "intl" || item.market === "forex" || item.market === "comex" || item.market === "indices") {
    return (item.market || item.assetType || "intl").toUpperCase();
  }
  if (item.assetType === "crypto") return "CRYPTO";
  if (item.isUsStock) return "US";
  if (item.assetType === "stock") return "NSE";
  if (item.optionType === "FUT") return "FUT";
  if (item.optionType === "IDX") return "INDEX";
  return "NFO";
}

function pnlTone(n) {
  if (n > 0) return DASH_UP_TEXT;
  if (n < 0) return DASH_DOWN_TEXT;
  return "text-zinc-900 dark:text-zinc-100";
}

function productBadgeClass(tag) {
  const t = String(tag || "MIS").toUpperCase();
  if (t === "NRML" || t === "CNC") {
    return "bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300";
  }
  return "bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300";
}

function qtyDisplay(item) {
  const qty = Math.abs(Number(item?.quantity) || 0);
  const lots = Math.abs(Number(item?.lots) || 0);
  const isShort = String(item?.side || "").toUpperCase() === "SELL" || Number(item?.quantity) < 0;
  const prefix = isShort ? "-" : "";
  if (lots > 0 && Number(item?.lotSize) > 1) return `${prefix}${lots}`;
  return `${prefix}${qty.toLocaleString("en-IN")}`;
}

/** Underline tabs inspired by broker apps — Active / Pending / Completed. */
function PortfolioTabs({ items, value, onChange, trailing = null }) {
  return (
    <div className="flex items-end gap-2">
      <div className="flex min-w-0 flex-1 items-stretch justify-around" role="tablist">
        {items.map((item) => {
          const active = value === item.id;
          const badge = item.badge;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(item.id)}
              className={`relative flex min-w-0 flex-1 items-center justify-center gap-1.5 px-2 pb-2.5 pt-1 text-[14px] font-semibold tracking-[-0.01em] transition-colors ${
                active
                  ? "text-primary"
                  : "text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              <span className="truncate">{item.label}</span>
              {badge != null && badge > 0 ? (
                <span
                  className={`inline-flex min-w-[1.15rem] items-center justify-center rounded-full px-1 py-0.5 text-[10px] font-bold leading-none tabular-nums ${
                    active
                      ? "bg-primary text-white"
                      : "bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300"
                  }`}
                >
                  {badge}
                </span>
              ) : null}
              {active ? (
                <span className="absolute inset-x-3 bottom-0 h-[2.5px] rounded-full bg-primary" aria-hidden />
              ) : null}
            </button>
          );
        })}
      </div>
      {trailing}
    </div>
  );
}

function PortfolioSummary({
  totalPnl,
  pnlMode,
  label = "Total P&L",
  freeMargin,
  pendingCount,
  asCurrency = false,
}) {
  const valueClass = asCurrency ? "text-zinc-900 dark:text-zinc-50" : pnlTone(totalPnl);
  const valueText = asCurrency ? `₹${fmtWallet(totalPnl)}` : (fmtPnl(totalPnl) ?? "0.00");

  const subParts = [];
  if (pnlMode === "day" && label === "Total P&L") subParts.push("Today\u2019s cumulative P&L");
  if (freeMargin != null) subParts.push(`Free \u20b9${fmtWallet(freeMargin)}`);
  if (pendingCount != null) {
    subParts.push(`${pendingCount} pending order${pendingCount === 1 ? "" : "s"}`);
  }
  const sub = subParts.length ? subParts.join(" \u00b7 ") : null;

  return (
    <div className="px-3 pb-2 pt-1.5 lg:px-2.5 lg:pb-2.5">
      <div className={`${DASH_ELEVATED_CARD} px-3 py-3`}>
        <p className="text-center text-[11px] font-medium tracking-wide text-zinc-500">{label}</p>
        <p className={`mt-1 text-center text-[22px] font-bold tabular-nums tracking-[-0.02em] leading-tight ${valueClass}`}>
          {valueText}
        </p>
        {sub ? <p className="mt-1 text-center text-[10px] tabular-nums text-zinc-400">{sub}</p> : null}
      </div>
    </div>
  );
}

function fmtTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function CompletedTradeCard({ trade }) {
  const pnl = Number(trade.pnl) || 0;
  const sideLabel = String(trade.side || "BUY").toUpperCase() === "SELL" ? "SELL" : "BUY";
  const seg = SEGMENT_BADGE[trade.segment] || String(trade.segment || "OPT").slice(0, 3).toUpperCase();
  const qty = trade.lots != null ? Number(trade.lots) : Math.abs(Number(trade.quantity) || 0);
  const product = String(trade.productTag || trade.product || "MIS").toUpperCase();

  return (
    <div className="border-b border-zinc-100 px-4 py-3 dark:border-zinc-800/80 lg:px-3">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-[12px] tabular-nums">
          <span className="font-semibold text-primary">
            {sideLabel} {qty > 0 ? qty.toLocaleString("en-IN") : "—"}
          </span>
          <span className="text-zinc-400"> · Avg. </span>
          <span className="text-zinc-500">{fmt(trade.entryPrice)}</span>
        </p>
        <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${productBadgeClass(product)}`}>
          {product}
        </span>
      </div>
      <div className="mt-1 flex items-start justify-between gap-3">
        <p className="min-w-0 truncate text-[14px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
          {trade.name || "—"}
        </p>
        <p className={`shrink-0 text-[14px] font-bold tabular-nums tracking-[-0.02em] ${pnlTone(pnl)}`}>
          {fmtPnl(pnl) ?? "0.00"}
        </p>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-zinc-400">
        <span className="truncate">{seg}</span>
        <span className="shrink-0 tabular-nums">
          Exit {trade.exitPrice != null ? fmt(trade.exitPrice) : "—"}
          <span className="mx-1.5 text-zinc-300 dark:text-zinc-600">·</span>
          {fmtTime(trade.createdAt)}
        </span>
      </div>
    </div>
  );
}

function PortfolioRowSkeleton() {
  return (
    <div className="animate-pulse border-b border-zinc-100 px-4 py-3 dark:border-zinc-800/80 lg:px-3">
      <div className="flex justify-between gap-2">
        <div className="h-3 w-28 rounded bg-zinc-100 dark:bg-zinc-800" />
        <div className="h-3 w-10 rounded bg-zinc-100 dark:bg-zinc-800" />
      </div>
      <div className="mt-2 flex justify-between gap-3">
        <div className="h-3.5 w-40 rounded bg-zinc-100 dark:bg-zinc-800" />
        <div className="h-3.5 w-14 rounded bg-zinc-100 dark:bg-zinc-800" />
      </div>
      <div className="mt-1.5 flex justify-between gap-2">
        <div className="h-2.5 w-10 rounded bg-zinc-50 dark:bg-zinc-800/60" />
        <div className="h-2.5 w-20 rounded bg-zinc-50 dark:bg-zinc-800/60" />
      </div>
    </div>
  );
}

function PortfolioListSkeleton({ count = 6 }) {
  return (
    <div className="py-1 lg:py-1">
      {Array.from({ length: count }, (_, i) => (
        <PortfolioRowSkeleton key={i} />
      ))}
    </div>
  );
}

function PortfolioEmpty({ icon, title, subtitle, action }) {
  return (
    <div className="px-2 py-8">
      <EmptyState icon={icon} title={title} subtitle={subtitle} action={action} compact />
    </div>
  );
}

function PortfolioPositionRow({ item, isSelected, onClick }) {
  const segment = segmentForItem(item);
  const pnl = item.pnl ?? 0;
  const product = String(item.productTag || "MIS").toUpperCase();
  const mark = item.markLabel || "LTP";

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={item.isClosed}
      className={`w-full border-b border-zinc-100 px-4 py-3 text-left transition-colors dark:border-zinc-800/80 lg:px-3 ${
        item.isClosed
          ? "cursor-default opacity-55"
          : isSelected
            ? "bg-zinc-50 dark:bg-zinc-900/60"
            : "active:bg-zinc-50/80 dark:active:bg-zinc-900/40"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-[12px] tabular-nums">
          <span className="text-zinc-400">Qty. </span>
          <span className="font-semibold text-primary">{qtyDisplay(item)}</span>
          <span className="text-zinc-400">  Avg. </span>
          <span className="text-zinc-500">{fmt(item.avgPrice)}</span>
        </p>
        <div className="flex shrink-0 items-center gap-1.5">
          {!item.isClosed ? (
            <SlTpBadge
              pendingGtt={item.pendingGtt}
              slTpEnabled={item.slTpEnabled}
              slTpLabel={item.slTpLabel}
              hasTp={item.hasTp}
              hasSl={item.hasSl}
            />
          ) : (
            <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">Closed</span>
          )}
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${productBadgeClass(product)}`}>
            {product}
          </span>
        </div>
      </div>
      <div className="mt-1 flex items-start justify-between gap-3">
        <p className="min-w-0 truncate text-[14px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
          {item.displayName}
        </p>
        <p className={`shrink-0 text-[14px] font-bold tabular-nums tracking-[-0.02em] ${pnlTone(pnl)}`}>
          {fmtPnl(pnl) ?? "—"}
        </p>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-zinc-400">
        <span className="truncate">
          {segment}
          {(item.gttLots ?? 0) > 0 && !item.isClosed ? (
            <span className="ml-1.5 inline-flex items-center gap-0.5 text-zinc-500">
              <Target className="size-3" />
              {item.gttLots}
            </span>
          ) : null}
        </span>
        <span className="shrink-0 tabular-nums">
          {mark}{" "}
          <span className="font-medium text-zinc-600 dark:text-zinc-300">
            {item.ltp != null ? fmt(item.ltp) : "—"}
          </span>
        </span>
      </div>
    </button>
  );
}

function PendingOrderCard({ order, onEdit, onCancel, actionLoading, limitGttEnabled, getLtp, appSettings }) {
  const tok = order.instrumentToken;
  const raw = getLtp(tok) ?? order.ltp;
  const spread = resolveQuoteSpread({ ltp: raw, instrument: order, option: order, appSettings });
  const q = syntheticQuote(raw, spread);
  const bid = q?.bid;
  const ask = q?.ask;
  const isSell = String(order.side || "").toUpperCase() === "SELL";
  const ltpMode = String(appSettings?.trading_price_mode || "").toLowerCase() === "ltp";
  const label = ltpMode ? "LTP" : isSell ? "Bid" : "Ask";
  const px = ltpMode ? (raw != null && Number(raw) > 0 ? Number(raw) : null) : isSell ? bid : ask;
  const product = String(order.productTag || order.product || "MIS").toUpperCase();
  const segment = SEGMENT_BADGE[order.segment] || segmentForItem(order) || "NFO";
  const qty = Math.abs(Number(order.lots) || Number(order.quantity) || 0);

  return (
    <div className="border-b border-zinc-100 px-4 py-3 dark:border-zinc-800/80 lg:px-3">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-[12px] tabular-nums">
          <span className="font-semibold text-primary">
            {String(order.side || "BUY").toUpperCase()} {qty > 0 ? qty.toLocaleString("en-IN") : "—"}
          </span>
          <span className="text-zinc-400"> · Trig. </span>
          <span className="text-zinc-500">
            {order.triggerPrice != null ? fmt(order.triggerPrice) : "—"}
          </span>
        </p>
        <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${productBadgeClass(product)}`}>
          {product}
        </span>
      </div>
      <div className="mt-1 flex items-start justify-between gap-3">
        <p className="min-w-0 truncate text-[14px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
          {order.displayName}
        </p>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onEdit}
            disabled={!limitGttEnabled}
            className="flex size-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-700 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            title={limitGttEnabled ? "Modify" : "Limit/GTT orders disabled"}
          >
            <Pencil className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={actionLoading != null}
            className="flex size-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-950/40 dark:hover:text-red-400"
            title="Cancel"
          >
            {actionLoading === order.id ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
          </button>
        </div>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-zinc-400">
        <span className="truncate">
          {segment}
          {order.stopLossPrice != null ? ` · SL ${fmt(order.stopLossPrice)}` : ""}
        </span>
        <span className="shrink-0 tabular-nums">
          {label}{" "}
          <span className="font-medium text-zinc-600 dark:text-zinc-300">
            {px != null && !isNaN(Number(px)) ? fmt(px) : "—"}
          </span>
        </span>
      </div>
    </div>
  );
}

function PortfolioPageInner() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const tabFromUrl = searchParams.get("tab");
  const initialTab = TABS.some((t) => t.id === tabFromUrl) ? tabFromUrl : "open";

  const { getLtp, getBid, getAsk, ltp: ltpMap } = useLtp();
  const appSettings = useAppSettings();
  const ltpMode = useIsLtpTradingMode();
  const gttBidLabel = ltpMode ? "LTP" : "Bid";
  const gttAskLabel = ltpMode ? "LTP" : "Ask";
  const priceDeps = { getLtp, getBid, getAsk, appSettings };
  const { limitGttEnabled } = useSubscription();
  const [activeTab, setActiveTab] = useState(initialTab);
  const [holdings, setHoldings] = useState([]);
  const [positions, setPositions] = useState([]);
  const [pnlMode, setPnlMode] = useState("open");
  const [positionsTotalPnl, setPositionsTotalPnl] = useState(null);
  const [holdingsTotalPnl, setHoldingsTotalPnl] = useState(null);
  const [loadingOpen, setLoadingOpen] = useState(true);
  const [selectedItem, setSelectedItem] = useState(null);
  const [showCloseSuccess, setShowCloseSuccess] = useState(false);

  useEffect(() => {
    setSelectedItem(null);
  }, [pathname]);

  const [showGttSuccess, setShowGttSuccess] = useState(false);
  const [isLg, setIsLg] = useState(false);

  const listResize = usePanelResize("horizontal", {
    min: 320,
    max: 720,
    defaultSize: 420,
    storageKey: "portfolio-list-w",
    unit: "px",
  });

  const [gttOrders, setGttOrders] = useState([]);
  const [loadingPending, setLoadingPending] = useState(false);
  const [completedTrades, setCompletedTrades] = useState([]);
  const [todayCompletedPnl, setTodayCompletedPnl] = useState(0);
  const [loadingCompleted, setLoadingCompleted] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [ordersError, setOrdersError] = useState(false);
  const [editGtt, setEditGtt] = useState(null);
  const [editTrigger, setEditTrigger] = useState("");
  const [editStopLoss, setEditStopLoss] = useState("");
  const [editLots, setEditLots] = useState("");
  const [editError, setEditError] = useState("");
  const [editMargin, setEditMargin] = useState(null);
  const [editMarginLoading, setEditMarginLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(null);
  const pendingLoadedRef = useRef(false);
  const completedLoadedRef = useRef(false);

  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";
  const { freeMargin, loading: freeMarginLoading } = useFreeMargin(token);

  useEffect(() => {
    // Legacy ?tab=executed → Completed (today) — soft URL, no Suspense remount
    if (tabFromUrl === "executed") {
      setActiveTab("completed");
      replacePortfolioTabUrl("completed");
      return;
    }
    const nextTab = TABS.some((t) => t.id === tabFromUrl) ? tabFromUrl : "open";
    setActiveTab(nextTab);
  }, [tabFromUrl]);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setIsLg(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const setTab = (id) => {
    setActiveTab(id);
    replacePortfolioTabUrl(id);
    if (id === "completed" && token && !completedLoadedRef.current) {
      setLoadingCompleted(true);
      fetchCompletedToday()
        .then(() => {
          completedLoadedRef.current = true;
        })
        .catch(() => setOrdersError(true))
        .finally(() => setLoadingCompleted(false));
    }
  };

  const fetchData = useCallback(() => {
    if (!token) return Promise.resolve();
    return Promise.all([
      fetch(`${API_BASE}/api/user/holdings`, { headers: { Authorization: `Bearer ${token}` } }).then((r) =>
        safeJson(r, { holdings: [], pnlMode: "open" })
      ),
      fetch(`${API_BASE}/api/user/positions`, { headers: { Authorization: `Bearer ${token}` } }).then((r) =>
        safeJson(r, { positions: [], pnlMode: "open" })
      ),
      fetchPortfolioSpreadCatalog(API_BASE),
    ]).then(([h, p, spreadCatalog]) => {
      const enriched = enrichPortfolioSpreads(
        { positions: p.positions || [], holdings: h.holdings || [] },
        spreadCatalog
      );
      setHoldings(enriched.holdings);
      setPositions(enriched.positions);
      const mode = p.pnlMode || h.pnlMode || "open";
      setPnlMode(mode);
      setHoldingsTotalPnl(h.totalPnl != null ? Number(h.totalPnl) : null);
      setPositionsTotalPnl(p.totalPnl != null ? Number(p.totalPnl) : null);
    });
  }, [token]);

  const fetchGtt = useCallback(() => {
    if (!token) return Promise.resolve();
    return fetch(`${API_BASE}/api/user/gtt-orders`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => safeJson(r, {}))
      .then((d) => setGttOrders(d.orders || []));
  }, [token]);

  const fetchCompletedToday = useCallback(() => {
    if (!token) return Promise.resolve();
    return fetch(`${API_BASE}/api/user/completed-trades/today`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (r) => {
        const d = await safeJson(r, {});
        if (!r.ok) throw new Error(d.error || "Failed to fetch completed trades");
        return d;
      })
      .then((d) => {
        setCompletedTrades(d.trades || []);
        setTodayCompletedPnl(d.todayPnl != null ? Number(d.todayPnl) : 0);
      });
  }, [token]);

  useEffect(() => {
    if (!token) return;
    setLoadingOpen(true);
    setLoadingPending(true);
    setOrdersError(false);
    Promise.all([
      fetchData(),
      pendingLoadedRef.current
        ? Promise.resolve()
        : fetchGtt().then(() => {
            pendingLoadedRef.current = true;
          }),
    ])
      .catch(() => setOrdersError(true))
      .finally(() => {
        setLoadingOpen(false);
        setLoadingPending(false);
      });
  }, [token, fetchData, fetchGtt]);

  useEffect(() => {
    if (!token || activeTab !== "completed" || completedLoadedRef.current) return;
    setLoadingCompleted(true);
    fetchCompletedToday()
      .then(() => {
        completedLoadedRef.current = true;
      })
      .catch(() => setOrdersError(true))
      .finally(() => setLoadingCompleted(false));
  }, [token, activeTab, fetchCompletedToday]);

  const handleRefreshPortfolio = useCallback(async () => {
    if (!token) return;
    setRefreshing(true);
    setOrdersError(false);
    try {
      const jobs = [fetchData(), fetchGtt()];
      if (activeTab === "completed") jobs.push(fetchCompletedToday());
      await Promise.all(jobs);
      pendingLoadedRef.current = true;
      if (activeTab === "completed") completedLoadedRef.current = true;
    } catch {
      setOrdersError(true);
    } finally {
      setRefreshing(false);
    }
  }, [token, fetchData, fetchGtt, fetchCompletedToday, activeTab]);

  const portfolioLtpTokens = useMemo(() => {
    const tokens = [];
    for (const pos of positions) {
      if (pos.instrumentToken) tokens.push(pos.instrumentToken);
    }
    for (const h of holdings) {
      if (h.instrumentToken) tokens.push(h.instrumentToken);
    }
    if (selectedItem?.instrumentToken) tokens.push(selectedItem.instrumentToken);
    for (const o of gttOrders) {
      if (o.instrumentToken) tokens.push(o.instrumentToken);
    }
    return tokens;
  }, [positions, holdings, selectedItem, gttOrders]);
  useLtpTokens(portfolioLtpTokens);

  const handlePositionSuccess = (type) => {
    const closedId = selectedItem?.id;
    setSelectedItem(null);
    if (type === "exit" && closedId) {
      setPositions((prev) => prev.filter((p) => p.id !== closedId));
      setHoldings((prev) =>
        prev.filter((h) => (h.positionId ?? `stock-${h.instrumentId}`) !== closedId)
      );
      completedLoadedRef.current = false;
    }
    playSuccessSound();
    if (type === "gtt") {
      setShowGttSuccess(true);
      pendingLoadedRef.current = false;
      fetchGtt().then(() => {
        pendingLoadedRef.current = true;
      });
    } else setShowCloseSuccess(true);
    fetchData();
    setTimeout(() => {
      setShowGttSuccess(false);
      setShowCloseSuccess(false);
    }, 1800);
  };

  const portfolioItems = useMemo(() => {
    const stockItems = holdings.map(holdingToPortfolioItem);
    const posItems = positions.map(tagPortfolioItem);
    return [...posItems, ...stockItems].map((item) => {
      const enriched = {
        ...item,
        ...spreadFieldsFrom(item),
        kind: item.kind || item.assetType,
      };
      const mark = item.isClosed ? item.ltp : positionMarkPrice(enriched, priceDeps);
      const pnl = item.isClosed ? item.pnl : livePortfolioPnl(item, mark, pnlMode);
      const exitSide = closeOrderSide(item.side);
      const rawLtp =
        getLtp(item.instrumentToken) != null && Number.isFinite(Number(getLtp(item.instrumentToken)))
          ? Number(getLtp(item.instrumentToken))
          : null;
      const spread = resolveQuoteSpread({
        ltp: rawLtp,
        instrument: enriched,
        option: enriched,
        appSettings,
      });
      const q = rawLtp != null ? syntheticQuote(rawLtp, spread) : null;
      return {
        ...item,
        ltp: mark,
        pnl,
        bid: q?.bid ?? null,
        ask: q?.ask ?? null,
        /** Exit quote label: LTP mode → LTP; else Bid/Ask */
        markLabel: markPriceLabel(exitSide, appSettings?.trading_price_mode),
      };
    });
  }, [holdings, positions, getLtp, getBid, getAsk, ltpMap, pnlMode, appSettings]);

  // Desktop: auto-select first open position for the detail panel
  useEffect(() => {
    if (!isLg || activeTab !== "open" || loadingOpen) return;
    const openItems = portfolioItems.filter((i) => !i.isClosed);
    if (openItems.length === 0) {
      setSelectedItem(null);
      return;
    }
    setSelectedItem((prev) => {
      if (prev && openItems.some((i) => i.id === prev.id)) return prev;
      return openItems[0];
    });
  }, [isLg, activeTab, loadingOpen, portfolioItems]);

  const apiTotalPnl = (positionsTotalPnl ?? 0) + (holdingsTotalPnl ?? 0);

  const totalPnl = useMemo(() => {
    if (pnlMode === "day" && (positionsTotalPnl != null || holdingsTotalPnl != null)) {
      const openUnrealizedDelta = portfolioItems
        .filter((item) => !item.isClosed)
        .reduce((s, item) => {
          const ltp = item.ltp;
          if (ltp == null) return s;
          if (item.assetType === "stock") {
            const unreal =
              item.side === "SELL"
                ? (item.avgPrice - ltp) * item.quantity
                : (ltp - item.avgPrice) * item.quantity;
            return s + unreal - (item.openPnl ?? 0);
          }
          const qty = Math.abs(item.quantity);
          const unreal =
            item.side === "SELL" ? (item.avgPrice - ltp) * qty : (ltp - item.avgPrice) * qty;
          return s + unreal - (item.openPnl ?? 0);
        }, 0);
      return apiTotalPnl + openUnrealizedDelta;
    }
    return portfolioItems.reduce((s, item) => s + (item.pnl ?? 0), 0);
  }, [portfolioItems, pnlMode, apiTotalPnl, positionsTotalPnl, holdingsTotalPnl]);

  const openCount =
    pnlMode === "day"
      ? portfolioItems.length
      : portfolioItems.filter((item) => !item.isClosed).length;

  const handleCancelGtt = async (id, source = "option") => {
    setActionLoading(id);
    try {
      const qs = source === "market" ? "?source=market" : "";
      const res = await fetch(`${API_BASE}/api/user/gtt-orders/${id}${qs}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        setEditError(data.error || "Failed to cancel");
        if (editGtt?.id === id) setEditGtt(null);
        return;
      }
      setEditGtt(null);
      dispatchWalletRefresh();
      fetchGtt();
      fetchData();
    } catch {
      setEditError("Network error");
    } finally {
      setActionLoading(null);
    }
  };

  const openEdit = (order) => {
    const tok = order.instrumentToken;
    const raw = getLtp(tok) ?? order.ltp;
    const spread = resolveQuoteSpread({ ltp: raw, instrument: order, option: order, appSettings });
    const q = syntheticQuote(raw, spread);
    const bid = q?.bid;
    const ask = q?.ask;
    const ref = ltpMode
      ? raw
      : order.side === "SELL"
        ? (Number.isFinite(bid) && bid > 0 ? bid : raw)
        : order.side === "BUY"
          ? (Number.isFinite(ask) && ask > 0 ? ask : raw)
          : raw;
    setEditGtt({
      ...order,
      ltp: ref != null && !isNaN(Number(ref)) ? Number(ref) : null,
      bid: Number.isFinite(bid) && bid > 0 ? bid : null,
      ask: Number.isFinite(ask) && ask > 0 ? ask : null,
    });
    setEditTrigger(order.triggerPrice != null ? String(order.triggerPrice) : "");
    setEditStopLoss(order.stopLossPrice != null ? String(order.stopLossPrice) : "");
    setEditLots(order.lots != null ? String(order.lots) : "");
    setEditError("");
    setEditMargin(null);
  };

  useEffect(() => {
    if (!editGtt || !token || !gttOpenNeedsMargin(editGtt)) {
      setEditMargin(null);
      setEditMarginLoading(false);
      return;
    }
    const lots = parseFloat(editLots);
    const trigger = parseFloat(editTrigger);
    if (!(lots > 0) || !(trigger > 0)) {
      setEditMargin(null);
      return;
    }
    setEditMarginLoading(true);
    let cancelled = false;
    const finish = (data) => {
      if (cancelled) return;
      setEditMargin(data?.error ? null : data);
      setEditMarginLoading(false);
    };
    if (editGtt.source === "market") {
      fetch(
        `${API_BASE}/api/user/market/buy-margin?` +
          new URLSearchParams({
            market: String(editGtt.market || "crypto"),
            instrumentId: String(editGtt.instrumentId),
            lots: String(lots),
            price: String(trigger),
          }),
        { headers: { Authorization: `Bearer ${token}` } }
      )
        .then((r) => safeJson(r, {}))
        .then(finish)
        .catch(() => finish(null));
    } else if (editGtt.side === "BUY") {
      fetch(
        `${API_BASE}/api/option-instruments/${editGtt.optionInstrumentId}/buy-margin?` +
          new URLSearchParams({
            lots: String(lots),
            price: String(trigger),
            optionType: String(editGtt.optionType || "CE"),
          }),
        { headers: { Authorization: `Bearer ${token}` } }
      )
        .then((r) => safeJson(r, {}))
        .then(finish)
        .catch(() => finish(null));
    } else {
      fetch(
        `${API_BASE}/api/option-instruments/${editGtt.optionInstrumentId}/sell-margin?` +
          new URLSearchParams({
            lots: String(lots),
            price: String(trigger),
            optionType: String(editGtt.optionType || "CE"),
          }),
        { headers: { Authorization: `Bearer ${token}` } }
      )
        .then((r) => safeJson(r, {}))
        .then(finish)
        .catch(() => finish(null));
    }
    return () => {
      cancelled = true;
    };
  }, [editGtt, editLots, editTrigger, token]);

  const editMarginTotal =
    editMargin?.totalRequired ??
    (editGtt?.side === "BUY"
      ? (editMargin?.margin ?? 0) + (editMargin?.brokerage ?? 0) + (editMargin?.otherTaxes ?? 0)
      : editMargin?.totalRequired);
  const editMarginInsufficient =
    gttOpenNeedsMargin(editGtt) &&
    editMarginTotal != null &&
    freeMargin != null &&
    Number(editMarginTotal) > Number(freeMargin);

  const handleSaveGtt = async () => {
    if (!editGtt) return;
    if (!limitGttEnabled) {
      setEditError("Limit, GTT and SL/TP orders are disabled. You can still cancel this order.");
      return;
    }
    const parsedLots = parseFloat(editLots);
    if (isNaN(parsedLots) || parsedLots <= 0) {
      setEditError("Lots must be a positive number");
      return;
    }
    if (editMarginInsufficient) {
      setEditError("Insufficient free margin for this order size at the new trigger/lots.");
      return;
    }
    setActionLoading(editGtt.id);
    setEditError("");
    try {
      const body = { lots: parsedLots, source: editGtt.source || "option" };
      if (gttOpenNeedsMargin(editGtt)) {
        body.triggerPrice = parseFloat(editTrigger);
      } else if (editGtt.side === "BUY") {
        body.triggerPrice = parseFloat(editTrigger);
      } else {
        body.triggerPrice = editTrigger && Number.isFinite(parseFloat(editTrigger)) ? parseFloat(editTrigger) : null;
        body.stopLossPrice = editStopLoss && Number.isFinite(parseFloat(editStopLoss)) ? parseFloat(editStopLoss) : null;
      }
      const qs = editGtt.source === "market" ? "?source=market" : "";
      const res = await fetch(`${API_BASE}/api/user/gtt-orders/${editGtt.id}${qs}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        setEditError(data.error || "Failed to update");
        if (data.ltp != null) setEditError((e) => (e ? `${e} (Mkt: ₹${data.ltp?.toFixed(2)})` : e));
        return;
      }
      setEditGtt(null);
      dispatchWalletRefresh();
      fetchGtt();
    } catch {
      setEditError("Network error");
    } finally {
      setActionLoading(null);
    }
  };

  const tabCount = (id) => {
    if (id === "open") return openCount;
    if (id === "pending") return gttOrders.length;
    if (id === "completed") return completedTrades.length;
    return 0;
  };

  if (loadingOpen && activeTab === "open") {
    return (
      <div className={DASH_PAGE_FILL}>
        <div className="shrink-0 border-b border-zinc-200/90 px-3 pb-0 pt-2 dark:border-zinc-800">
          <div className="mx-auto mb-2.5 h-4 w-48 animate-pulse rounded bg-zinc-200/80 dark:bg-zinc-800" />
        </div>
        <div className="px-3 pb-2 pt-1.5">
          <div className={`h-[68px] animate-pulse ${DASH_ELEVATED_CARD}`} />
        </div>
        <PortfolioListSkeleton />
      </div>
    );
  }

  const tabItems = TABS.map(({ id, label }) => ({
    id,
    label,
    badge: tabCount(id) || undefined,
  }));

  const pendingMargin = gttOrders.reduce(
    (s, o) => s + (o.side === "BUY" && Number(o.totalAmount) > 0 ? Number(o.totalAmount) : 0),
    0
  );

  const refreshButton = (
    <button
      type="button"
      onClick={handleRefreshPortfolio}
      disabled={refreshing || loadingOpen}
      className="mb-2 flex size-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-600 disabled:opacity-50 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
      aria-label="Refresh portfolio"
      title="Refresh"
    >
      <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
    </button>
  );

  const portfolioChrome = (
    <div className={`shrink-0 ${DASH_CANVAS}`}>
      <div className="px-2 pt-1 lg:px-1.5">
        <PortfolioTabs items={tabItems} value={activeTab} onChange={setTab} trailing={refreshButton} />
      </div>
      {activeTab === "open" ? (
        <PortfolioSummary
          totalPnl={totalPnl}
          pnlMode={pnlMode}
          freeMargin={freeMarginLoading ? null : freeMargin}
        />
      ) : null}
      {activeTab === "pending" ? (
        <PortfolioSummary
          totalPnl={pendingMargin}
          label="Pending margin"
          pendingCount={gttOrders.length}
          asCurrency
        />
      ) : null}
      {activeTab === "completed" ? (
        <PortfolioSummary totalPnl={todayCompletedPnl} label="Today's P&L" />
      ) : null}
    </div>
  );

  return (
    <div className={DASH_PAGE_FILL}>
      <AnimatePresence>
        {(showCloseSuccess || showGttSuccess) && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            className="pointer-events-none fixed inset-x-0 bottom-24 z-[70] flex justify-center px-4 lg:bottom-8"
          >
            <div className="inline-flex items-center gap-2 rounded-full bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white shadow-lg dark:bg-zinc-100 dark:text-zinc-900">
              <Check className="size-4 text-emerald-400 dark:text-emerald-600" strokeWidth={3} />
              {showGttSuccess ? "Limit order created" : "Position closed"}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:h-full">
        <div className="z-10 shrink-0 lg:hidden">
          {portfolioChrome}
        </div>

        <div
          ref={listResize.containerRef}
          className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row"
        >
          <style>{`@media (min-width: 1024px) { .pf-list-pane { width: var(--pf-list-w); } }`}</style>
          <div
            className="pf-list-pane flex min-h-0 w-full flex-col overflow-hidden lg:h-full lg:shrink-0 lg:flex-none"
            style={{ ["--pf-list-w"]: `${listResize.size}px` }}
          >
            <div className="hidden shrink-0 lg:block">
              {portfolioChrome}
            </div>
            <div
              data-sheet-lock-scroll=""
              className={`min-h-0 flex-1 overflow-y-auto overscroll-y-contain touch-pan-y pb-24 [-webkit-overflow-scrolling:touch] lg:pb-3 ${DASH_CANVAS}`}
            >
              {activeTab === "open" && (
                <div>
                  {portfolioItems.length === 0 ? (
                    <PortfolioEmpty
                      icon={PieChart}
                      title="No positions"
                      subtitle="Place an order from your watchlist"
                    />
                  ) : (
                    portfolioItems.map((item) => (
                      <PortfolioPositionRow
                        key={item.id}
                        item={item}
                        isSelected={selectedItem?.id === item.id}
                        onClick={() => !item.isClosed && setSelectedItem(item)}
                      />
                    ))
                  )}
                </div>
              )}

              {activeTab === "pending" && (
                <div>
                  {!limitGttEnabled && (
                    <div className="mx-3 mb-2 rounded-xl bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-700 dark:bg-amber-950/30 dark:text-amber-200 lg:mx-2.5">
                      Limit/GTT orders are disabled for your account. Existing orders can only be cancelled.
                    </div>
                  )}
                  {loadingPending ? (
                    <PortfolioListSkeleton count={4} />
                  ) : ordersError && gttOrders.length === 0 ? (
                    <PortfolioEmpty
                      icon={AlertTriangle}
                      title="Could not load orders"
                      subtitle="Try again later."
                    />
                  ) : gttOrders.length === 0 ? (
                    <PortfolioEmpty
                      icon={Target}
                      title="No active pending orders"
                      subtitle="Place limit orders from an open position."
                    />
                  ) : (
                    gttOrders.map((order) => (
                      <PendingOrderCard
                        key={`${order.source || "option"}-${order.id}`}
                        order={order}
                        onEdit={() => openEdit(order)}
                        onCancel={() => handleCancelGtt(order.id, order.source)}
                        actionLoading={actionLoading}
                        limitGttEnabled={limitGttEnabled}
                        getLtp={getLtp}
                        appSettings={appSettings}
                      />
                    ))
                  )}
                </div>
              )}

              {activeTab === "completed" && (
                <div>
                  {loadingCompleted ? (
                    <PortfolioListSkeleton count={4} />
                  ) : ordersError && completedTrades.length === 0 ? (
                    <PortfolioEmpty
                      icon={AlertTriangle}
                      title="Could not load completed trades"
                      subtitle="Try again later."
                    />
                  ) : completedTrades.length === 0 ? (
                    <PortfolioEmpty
                      icon={PieChart}
                      title="No completed trades today"
                      subtitle="Today's closed trades will show here."
                    />
                  ) : (
                    completedTrades.map((trade) => (
                      <CompletedTradeCard key={trade.id} trade={trade} />
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          <ResizeHandle
            axis="horizontal"
            isDragging={listResize.isDragging}
            className="hidden lg:flex"
            {...listResize.handleProps}
          />
          <div className="hidden h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--dash-bg)] dark:bg-background lg:flex">
            {selectedItem && !selectedItem.isClosed ? (
              <PositionBottomSheet
                key={selectedItem.id}
                variant="panel"
                position={portfolioItems.find((p) => p.id === selectedItem.id) ?? selectedItem}
                onClose={() => setSelectedItem(null)}
                onSuccess={handlePositionSuccess}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
                <div className="flex size-14 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-400 dark:bg-zinc-800">
                  <Target className="size-6" />
                </div>
                <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">Select a position</p>
                <p className="max-w-xs text-xs text-zinc-400">
                  Exit, add quantity, set SL/TP, and view chart from this panel.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {editGtt && (
        <>
          <div className="fixed inset-0 z-40 bg-black/40" onClick={() => actionLoading == null && setEditGtt(null)} />
          <div className="fixed inset-x-4 top-1/2 z-50 mx-auto max-w-md -translate-y-1/2 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-900 dark:text-foreground">Modify Limit Order</h3>
              <button
                onClick={() => actionLoading == null && setEditGtt(null)}
                disabled={actionLoading != null}
                className="flex size-8 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 disabled:opacity-50"
              >
                <X className="size-4" />
              </button>
            </div>
            <p className="text-sm text-zinc-600 mb-3 truncate dark:text-zinc-400">{editGtt.displayName}</p>
            {editGtt.ltp != null && (
              <p className="text-[12px] text-zinc-500 mb-3">
                {editGtt.side === "SELL"
                  ? `Current ${gttBidLabel}`
                  : editGtt.side === "BUY"
                    ? `Current ${gttAskLabel}`
                    : "Current Mkt"}
                : ₹{editGtt.ltp.toFixed(2)}
              </p>
            )}
            <label className="block mb-3">
              <span className="text-[11px] font-semibold text-zinc-500 block mb-1">Lots (fractions allowed, e.g. 0.1)</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={editLots}
                onChange={(e) => setEditLots(e.target.value)}
                placeholder="1"
                className="w-full rounded-md border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/50 text-zinc-800 dark:border-border dark:bg-zinc-900 dark:text-foreground"
              />
            </label>
            {gttOpenNeedsMargin(editGtt) || editGtt.side === "BUY" ? (
              <label className="block mb-3">
                <span className="text-[11px] font-semibold text-zinc-500 block mb-1">
                  {editGtt.side === "BUY"
                    ? `Trigger price (must be &lt; ${gttAskLabel})`
                    : `Trigger price (must be &gt; ${gttBidLabel})`}
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={editTrigger}
                  onChange={(e) => setEditTrigger(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-md border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/50 dark:border-border dark:bg-zinc-900"
                />
              </label>
            ) : (
              <>
                <label className="block mb-3">
                  <span className="text-[11px] font-semibold text-zinc-500 block mb-1">Target (must be &gt; {gttBidLabel})</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editTrigger}
                    onChange={(e) => setEditTrigger(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-md border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/50 dark:border-border dark:bg-zinc-900"
                  />
                </label>
                <label className="block mb-3">
                  <span className="text-[11px] font-semibold text-zinc-500 block mb-1">Stop loss (must be &lt; {gttBidLabel})</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editStopLoss}
                    onChange={(e) => setEditStopLoss(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-md border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/50 dark:border-border dark:bg-zinc-900"
                  />
                </label>
                <p className="text-[11px] text-zinc-400 mb-3">At least one of target or stop loss is required.</p>
              </>
            )}
            {editError && (
              <p className="text-[12px] text-red-600 mb-3 bg-red-50 px-3 py-2 rounded-md">{editError}</p>
            )}
            {gttOpenNeedsMargin(editGtt) && (
              <div className="mb-3 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-[12px] dark:border-border dark:bg-zinc-900/50">
                {editMarginLoading ? (
                  <p className="text-zinc-500 flex items-center gap-2">
                    <Loader2 className="size-3.5 animate-spin" /> Calculating margin…
                  </p>
                ) : editMarginTotal != null ? (
                  <>
                    <p className="text-zinc-700 dark:text-zinc-300">
                      Margin required: <span className="font-semibold tabular-nums">₹{fmt(editMarginTotal)}</span>
                      {editMargin?.leverage ? ` · ${editMargin.leverage}x leverage` : ""}
                    </p>
                    <p className={`mt-0.5 tabular-nums ${editMarginInsufficient ? "text-red-600 font-semibold" : "text-zinc-500"}`}>
                      Free margin: {freeMarginLoading ? "…" : freeMargin != null ? `₹${fmt(freeMargin)}` : "—"}
                    </p>
                  </>
                ) : (
                  <p className="text-amber-600">Enter valid lots and trigger to preview margin.</p>
                )}
              </div>
            )}
            <div className="flex gap-2">
              <button
                onClick={handleSaveGtt}
                disabled={
                  !limitGttEnabled ||
                  actionLoading != null ||
                  !editLots ||
                  editMarginLoading ||
                  editMarginInsufficient ||
                  (gttOpenNeedsMargin(editGtt) && editMarginTotal == null) ||
                  (editGtt.side === "BUY" && !editGtt.positionId
                    ? !editTrigger
                    : editGtt.side === "SELL" && !editGtt.positionId
                      ? !editTrigger
                      : !editTrigger && !editStopLoss)
                }
                className="flex-1 flex items-center justify-center gap-2 rounded-md bg-primary py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {actionLoading === editGtt.id ? <Loader2 className="size-4 animate-spin" /> : null}
                Save
              </button>
              <button
                onClick={() => handleCancelGtt(editGtt.id)}
                disabled={actionLoading != null}
                className="flex items-center justify-center gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-100 disabled:opacity-50"
              >
                {actionLoading === editGtt.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                Cancel order
              </button>
            </div>
          </div>
        </>
      )}

      <AnimatePresence>
        {!isLg && selectedItem && !selectedItem.isClosed && (
          <PositionBottomSheet
            key={selectedItem.id}
            position={portfolioItems.find((p) => p.id === selectedItem.id) ?? selectedItem}
            onClose={() => setSelectedItem(null)}
            onSuccess={handlePositionSuccess}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

export default function PortfolioPage() {
  return (
    <Suspense
      fallback={
        <div className={DASH_PAGE_FILL}>
          <div className="shrink-0 border-b border-zinc-200/90 px-3 pb-0 pt-2 dark:border-zinc-800">
            <div className="mx-auto mb-2.5 h-4 w-48 animate-pulse rounded bg-zinc-200/80 dark:bg-zinc-800" />
          </div>
          <div className={`px-3 pb-2 pt-1.5 ${DASH_CANVAS}`}>
            <div className={`h-[68px] animate-pulse ${DASH_ELEVATED_CARD}`} />
          </div>
          <PortfolioListSkeleton />
        </div>
      }
    >
      <PortfolioPageInner />
    </Suspense>
  );
}

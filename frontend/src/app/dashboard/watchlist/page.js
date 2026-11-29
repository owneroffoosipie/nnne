"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { usePathname } from "next/navigation";
import {
  Search, Trash2, BookmarkPlus, Check, GripVertical, X, Pencil, ArrowUpDown,
} from "lucide-react";
import {
  DASH_SEARCH,
  DASH_ICON_BTN,
  DASH_ICON_BTN_ACTIVE,
} from "@/lib/dashboardUi";
import { motion, Reorder, useDragControls, AnimatePresence } from "framer-motion";
import { useLtp, useLtpToken, useLtpTokens, fetchAndHydrateOhlc } from "@/hooks/useLtp";
import SwipePager from "@/components/SwipePager";
import { safeJson } from "@/lib/safeJson";
import OptionBottomSheet from "@/components/OptionBottomSheet";
import CryptoBottomSheet from "@/components/CryptoBottomSheet";
import StockBottomSheet from "@/components/StockBottomSheet";
import InternationalBottomSheet from "@/components/InternationalBottomSheet";
import BidAskStack from "@/components/BidAskStack";
import { WatchlistOhlcToggle, WatchlistOhlcExpandPanel } from "@/components/WatchlistOhlcDropdown";
import WatchlistChartPanel, { describeWatchlistSelection } from "@/components/WatchlistChartPanel";
import WatchlistTradePanel from "@/components/WatchlistTradePanel";
import RemoveFromWatchlistButton, { deleteWatchlistRow } from "@/components/RemoveFromWatchlistButton";
import { usePanelResize, ResizeHandle } from "@/components/usePanelResize";
import WatchlistTabBar from "@/components/WatchlistTabBar";
import {
  MarketQuoteListShell,
  MarketQuoteRow,
  EditWatchlistButton,
} from "@/components/market/MarketQuoteList";
import IndexTickerStrip from "@/components/market/IndexTickerStrip";
import { useAppSettings } from "@/context/AppSettingsContext";
import { resolveQuoteSpread } from "@/lib/spreadQuote";
import { isNfoIndexWatchlistItem, normalizeWatchlistItem } from "@/lib/watchlistItem";
import EmptyState from "@/components/EmptyState";

const API_BASE = "";
const TABS = [
  { id: "Watchlist 1", label: "Watchlist 1" },
  { id: "Watchlist 2", label: "Watchlist 2" },
  { id: "Watchlist 3", label: "Watchlist 3" },
];
const INTL_TYPES = new Set(["forex", "comex", "indices", "us_stocks"]);

function watchlistSegment(item) {
  if (item.segment) return item.segment;
  if (item.instrumentType === "forex" || item.type === "forex") return "FOREX";
  if (item.instrumentType === "comex" || item.type === "comex") return "COMEX";
  if (item.instrumentType === "indices" || item.type === "indices") return "INDICES";
  if (item.instrumentType === "us_stocks" || item.type === "us_stocks") return "US";
  if (item.instrumentType === "index" || item.type === "index") return "INDEX";
  if (item.instrumentType === "stock" || item.type === "stock") return "NSE";
  if (item.instrumentType === "mcx" || item.type === "mcx") return "MCX";
  if (item.instrumentType === "crypto" || item.type === "crypto") return "CRYPTO";
  if (item.instrumentType === "future" || item.optionType === "FUT" || item.type === "future") return "FUT";
  if (item.optionType === "IDX") return "INDEX";
  return "NFO";
}

function watchlistCurrency(item) {
  if (item?.instrumentType === "forex" || item?.type === "forex") return "";
  return "₹";
}

function intlMarketFromType(instrumentType) {
  if (instrumentType === "us_stocks") return "stocks";
  return instrumentType;
}

function searchResultKey(item) {
  return `${item.instrumentToken}-${item.strikeId ?? ""}-${item.expiryId ?? ""}-${item.instrumentId ?? ""}-${item.cryptoInstrumentId ?? ""}`;
}

function watchlistItemToken(item) {
  return item.instrumentToken ?? (item.type === "crypto" ? `crypto:${item.symbol}` : item.instrument_token);
}

function watchlistSymbol(item) {
  if (item.type === "crypto" || item.instrumentType === "crypto") {
    const sym = String(item.symbol || item.displayName || "").toUpperCase();
    if (sym.endsWith("USDT")) return `${sym.replace(/USDT$/, "")} /USDT`;
    return sym || "—";
  }
  return item.displayName || item.name || item.symbol || "—";
}

function watchlistSubtitle(item) {
  const segment = watchlistSegment(item);
  if (item.type === "crypto" || item.instrumentType === "crypto") {
    return item.displayName || item.name || "Crypto";
  }
  const optType = item.optionType ? String(item.optionType).toUpperCase() : null;
  if (optType && optType !== "IDX") {
    if (item.strikePrice != null && item.strikePrice !== "") {
      return `${segment} · ${item.strikePrice} ${optType}`;
    }
    return `${segment} · ${optType}`;
  }
  if (item.optionType === "FUT" || item.instrumentType === "future" || item.type === "future") {
    return `${segment} · Future`;
  }
  const primary = watchlistSymbol(item);
  const alt = item.symbol || item.name;
  if (alt && alt !== primary) return alt;
  return segment;
}

function resolveWatchlistRowId(item) {
  const id = item?.watchlistId ?? item?.id;
  const n = Number(id);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function WatchlistPriceStack({ item, compact = false }) {
  const token = watchlistItemToken(item);
  const { ltp } = useLtpToken(token);
  const appSettings = useAppSettings();
  const spread = resolveQuoteSpread({
    ltp,
    instrument: item,
    option: {
      type: item.optionType ?? item.type,
      optionType: item.optionType ?? item.type,
      strikeId: item.strikeId,
    },
    appSettings,
  });
  return (
    <BidAskStack
      ltp={ltp}
      spreadDeviation={spread}
      currency={watchlistCurrency(item)}
      compact={compact}
    />
  );
}

function WatchlistEditRow({ item, expanded, onToggleOhlc, onDelete }) {
  const controls = useDragControls();
  const currency = watchlistCurrency(item);
  const isExpanded = expanded === item.id;

  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      className="overflow-hidden rounded-2xl border border-zinc-100/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-zinc-800/80 dark:bg-zinc-900/40 lg:rounded-xl"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-3.5 sm:px-4 lg:px-3 lg:py-2">
        <button
          type="button"
          onPointerDown={(e) => controls.start(e)}
          className="flex size-9 shrink-0 touch-none cursor-grab items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 active:cursor-grabbing"
          aria-label="Drag to reorder"
        >
          <GripVertical className="size-4" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-[13px] font-medium leading-snug tracking-wide text-zinc-800 dark:text-zinc-200 lg:text-[12px]">
            {watchlistSymbol(item)}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-zinc-400 lg:mt-0 lg:text-[10px]">{watchlistSubtitle(item)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2 lg:gap-1.5">
          <WatchlistPriceStack item={item} compact="lg" />
          <WatchlistOhlcToggle open={isExpanded} onToggle={() => onToggleOhlc(item.id)} />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(item.id);
            }}
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-red-500 transition-colors hover:bg-red-50 dark:hover:bg-red-950/40"
            title="Remove from watchlist"
            aria-label="Remove from watchlist"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>
      <WatchlistOhlcExpandPanel
        open={isExpanded}
        instrumentToken={watchlistItemToken(item)}
        currency={currency}
      />
    </Reorder.Item>
  );
}

export default function WatchlistPage() {
  const pathname = usePathname();
  const { getLtp } = useLtp();

  const [activeTab, setActiveTab] = useState(TABS[0].id);
  const [search, setSearch] = useState("");
  const [deleteMode, setDeleteMode] = useState(false);
  const [orderDirty, setOrderDirty] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderSaveError, setOrderSaveError] = useState("");
  const [watchlist, setWatchlist] = useState({ 1: [], 2: [], 3: [] });
  const watchlistRef = useRef(watchlist);
  const searchInputRef = useRef(null);
  const [expandedOhlcId, setExpandedOhlcId] = useState(null);
  const [loadingWatchlist, setLoadingWatchlist] = useState(true);
  const [refreshingWatchlist, setRefreshingWatchlist] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [addingId, setAddingId] = useState(null);
  const [addedIds, setAddedIds] = useState(new Set());
  const [selectedOption, setSelectedOption] = useState(null);
  const [selectedCrypto, setSelectedCrypto] = useState(null);
  const [selectedStock, setSelectedStock] = useState(null);
  const [selectedInternational, setSelectedInternational] = useState(null);
  const [positions, setPositions] = useState([]);
  const [desktopSelected, setDesktopSelected] = useState(null);

  useEffect(() => {
    setSelectedOption(null);
    setSelectedCrypto(null);
    setSelectedStock(null);
    setSelectedInternational(null);
    setDesktopSelected(null);
  }, [pathname]);

  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";
  const desktopSelection = useMemo(
    () => describeWatchlistSelection(desktopSelected),
    [desktopSelected]
  );

  const listResize = usePanelResize("horizontal", {
    min: 280,
    max: 560,
    defaultSize: 390,
    storageKey: "watchlist-list-width",
  });
  const chartResize = usePanelResize("vertical", {
    min: 25,
    max: 70,
    defaultSize: 55,
    storageKey: "watchlist-chart-height",
    unit: "%",
  });

  const fetchPositions = useCallback(async () => {
    if (!token) return;
    const res = await fetch(`${API_BASE}/api/user/positions`, { headers: { Authorization: `Bearer ${token}` } });
    const data = await safeJson(res, { positions: [] });
    setPositions(data.positions || []);
  }, [token]);

  const fetchWatchlist = useCallback(async () => {
    if (!token) {
      setWatchlist({ 1: [], 2: [], 3: [] });
      setLoadingWatchlist(false);
      return;
    }
    setLoadingWatchlist(true);
    try {
      const res = await fetch(`${API_BASE}/api/user/watchlist`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeJson(res, { watchlist: { 1: [], 2: [], 3: [] } });
      const raw = data.watchlist || { 1: [], 2: [], 3: [] };
      const normalize = (list) =>
        (Array.isArray(list) ? list : []).map((item) =>
          normalizeWatchlistItem({
            ...item,
            id: item?.id != null ? Number(item.id) : item?.id,
          })
        );
      setWatchlist({
        1: normalize(raw[1]),
        2: normalize(raw[2]),
        3: normalize(raw[3]),
      });
    } catch {
      setWatchlist({ 1: [], 2: [], 3: [] });
    } finally {
      setLoadingWatchlist(false);
    }
  }, [token]);

  useEffect(() => {
    watchlistRef.current = watchlist;
  }, [watchlist]);

  useEffect(() => {
    fetchWatchlist();
    fetchPositions();
  }, [fetchWatchlist, fetchPositions]);

  const searchTrimmed = search.trim();
  const showSearchResults = searchTrimmed.length > 0;

  useEffect(() => {
    if (!showSearchResults) {
      setSearchResults([]);
      return;
    }
    setSearchLoading(true);
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ q: searchTrimmed });
      fetch(`${API_BASE}/api/market/search?${params}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
        .then((r) => safeJson(r, {}))
        .then((d) => setSearchResults(d.results || []))
        .catch(() => setSearchResults([]))
        .finally(() => setSearchLoading(false));
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTrimmed, showSearchResults, token]);

  const slotNum = Math.max(0, TABS.findIndex((t) => t.id === activeTab)) + 1;
  const watchlistItemsRaw = watchlist[slotNum] || [];
  const watchlistItems = watchlistItemsRaw;
  const total = watchlistItems.length;

  // Desktop: auto-select first instrument so chart/trade panel fills the right side
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.matchMedia("(min-width: 1024px)").matches) return;
    if (loadingWatchlist || showSearchResults || deleteMode) return;
    if (watchlistItems.length === 0) {
      setDesktopSelected(null);
      return;
    }
    setDesktopSelected((prev) => {
      if (prev && watchlistItems.some((i) => Number(i.id) === Number(prev.id))) return prev;
      return watchlistItems[0];
    });
  }, [watchlistItems, loadingWatchlist, showSearchResults, deleteMode, slotNum]);

  const [removeError, setRemoveError] = useState("");

  const handleDelete = async (id) => {
    const removeId = Number(id);
    if (!token || !Number.isFinite(removeId) || removeId <= 0) return;
    setRemoveError("");
    const prev = watchlistRef.current;
    setWatchlist((p) => ({
      ...p,
      [slotNum]: (p[slotNum] || []).filter((i) => Number(i.id) !== removeId),
    }));
    setDesktopSelected((p) => (p && Number(p.id) === removeId ? null : p));
    setExpandedOhlcId((p) => (Number(p) === removeId ? null : p));
    setSelectedOption((p) => (p?.watchlistId === removeId ? null : p));
    setSelectedCrypto((p) => (p?.watchlistId === removeId ? null : p));
    setSelectedStock((p) => (p?.watchlistId === removeId ? null : p));
    setSelectedInternational((p) => (p?.watchlistId === removeId ? null : p));
    const result = await deleteWatchlistRow(removeId, token);
    if (!result.ok) {
      setRemoveError(result.error || "Failed to remove from watchlist");
      setWatchlist(prev);
      fetchWatchlist();
    }
  };

  const handleAddToWatchlist = async (item) => {
    if (!token) return;
    const key = searchResultKey(item);
    setAddingId(key);
    const res = await fetch(`${API_BASE}/api/user/watchlist`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        slot: slotNum,
        instrumentToken: item.instrumentToken,
        displayName: item.displayName,
        instrumentType: item.instrumentType || "option",
        optionInstrumentId: item.optionInstrumentId ?? item.instrumentId ?? null,
        cryptoInstrumentId: item.cryptoInstrumentId ?? (item.instrumentType === "crypto" ? item.instrumentId : null),
        strikeId: item.strikeId ?? null,
        strikePrice: item.strikePrice ?? null,
        optionType: item.optionType ?? item.type ?? null,
      }),
    });
    setAddingId(null);
    if (res.ok) {
      setAddedIds((prev) => new Set([...prev, key]));
      fetchWatchlist();
      setTimeout(() => setAddedIds((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      }), 2000);
    }
  };

  const openMarketItem = (item) => {
    const watchlistRowId = resolveWatchlistRowId(item);
    // Desktop: select into chart + order workspace (no bottom sheet)
    if (typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches) {
      setSelectedOption(null);
      setSelectedCrypto(null);
      setSelectedStock(null);
      setSelectedInternational(null);
      setDesktopSelected(item);
      return;
    }

    const tok = item.instrumentToken != null ? String(item.instrumentToken) : null;
    const ltpVal = tok ? getLtp(tok) : item.ltp ?? null;
    const isCrypto = item.instrumentType === "crypto" || item.type === "crypto";
    const isIndex = isNfoIndexWatchlistItem(item);
    const isStock = !isIndex && (item.instrumentType === "stock" || item.type === "stock");

    if (isCrypto) {
      setSelectedOption(null);
      setSelectedStock(null);
      setSelectedInternational(null);
      setSelectedCrypto({
        id: item.cryptoInstrumentId ?? item.instrumentId ?? null,
        watchlistId: watchlistRowId,
        name: item.displayName ?? item.name,
        symbol: item.symbol || String(tok || "").replace(/^crypto:/, ""),
        instrumentToken: tok || `crypto:${item.symbol}`,
        tradingviewSymbol: item.tradingviewSymbol,
        spreadDeviation: item.spreadDeviation ?? 0,
      });
      return;
    }

    if (isStock) {
      setSelectedOption(null);
      setSelectedCrypto(null);
      setSelectedInternational(null);
      setSelectedStock({
        id: item.optionInstrumentId ?? item.instrumentId ?? null,
        watchlistId: watchlistRowId,
        name: item.displayName ?? item.name,
        instrument_token: tok ?? item.instrument_token,
        spreadDeviation: item.spreadDeviation ?? 0,
      });
      return;
    }

    if (INTL_TYPES.has(item.instrumentType) || INTL_TYPES.has(item.type)) {
      setSelectedOption(null);
      setSelectedCrypto(null);
      setSelectedStock(null);
      const market = intlMarketFromType(item.instrumentType ?? item.type);
      const chartBase =
        market === "stocks"
          ? "/dashboard/us-stocks/chart"
          : market === "forex"
            ? "/dashboard/forex/chart"
            : market === "comex"
              ? "/dashboard/comex/chart"
              : market === "indices"
                ? "/dashboard/indices/chart"
                : undefined;
      setSelectedInternational({
        watchlistId: watchlistRowId,
        inst: {
          id: item.optionInstrumentId ?? item.instrumentId ?? null,
          name: item.displayName ?? item.name,
          symbol: item.symbol,
          instrumentToken: tok,
          spreadDeviation: item.spreadDeviation ?? 0,
          tradingviewSymbol: item.tradingviewSymbol,
        },
        market,
        chartBase,
      });
      return;
    }

    setSelectedCrypto(null);
    setSelectedStock(null);
    setSelectedInternational(null);
    openOptionSheet(item, watchlistRowId);
  };

  const openOptionSheet = (item, watchlistRowId = null) => {
    const tok = item.instrumentToken != null ? String(item.instrumentToken) : null;
    const ltpVal = item.ltp != null ? item.ltp : (tok ? getLtp(tok) : null);
    const rawType = item.optionType ?? item.type ?? null;
    const isIndexSpot = isNfoIndexWatchlistItem(item);
    const isFuture =
      String(rawType || "").toUpperCase() === "FUT" ||
      item.instrumentType === "future";
    const resolvedType = isFuture ? "FUT" : isIndexSpot ? "IDX" : rawType;
    const resolvedInstrumentType =
      item.instrumentType === "crypto"
        ? "crypto"
        : item.instrumentType === "index"
          ? "index"
          : item.instrumentType === "stock"
            ? "stock"
            : item.instrumentType === "mcx"
              ? "mcx"
              : isFuture
                ? "future"
                : item.instrumentType || "option";
    setSelectedOption({
      displayName: item.displayName,
      ltp: ltpVal,
      instrumentToken: tok,
      strikePrice: item.strikePrice,
      type: resolvedType,
      strikeId: item.strikeId,
      watchlistId: watchlistRowId ?? resolveWatchlistRowId(item),
      optionInstrumentId: item.optionInstrumentId ?? item.instrumentId ?? null,
      instrumentType: resolvedInstrumentType,
      spreadDeviation: item.spreadDeviation ?? 0,
    });
  };

  const handleRemoved = (removedId) => {
    if (removedId != null && removedId !== "") {
      const removeId = Number(removedId);
      setWatchlist((prev) => ({
        ...prev,
        [slotNum]: (prev[slotNum] || []).filter((i) => Number(i.id) !== removeId),
      }));
      setDesktopSelected((prev) => (prev && Number(prev.id) === removeId ? null : prev));
      setExpandedOhlcId((prev) => (Number(prev) === removeId ? null : prev));
      setSelectedOption(null);
      setSelectedCrypto(null);
      setSelectedStock(null);
      setSelectedInternational(null);
    } else {
      fetchWatchlist();
    }
  };

  const saveWatchlistOrder = useCallback(
    async (slot) => {
      if (!token) return false;
      const items = watchlistRef.current[slot] || [];
      if (items.length === 0) return true;
      const orderedIds = items.map((i) => Number(i.id)).filter((id) => Number.isFinite(id) && id > 0);
      if (orderedIds.length !== items.length) {
        setOrderSaveError("Could not read watchlist item ids");
        return false;
      }
      setSavingOrder(true);
      setOrderSaveError("");
      try {
        const res = await fetch(`${API_BASE}/api/user/watchlist/reorder`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ slot, orderedIds }),
        });
        const data = await safeJson(res, {});
        if (!res.ok) {
          setOrderSaveError(data.error || `Failed to save order (${res.status})`);
          await fetchWatchlist();
          return false;
        }
        setOrderDirty(false);
        return true;
      } catch {
        setOrderSaveError("Network error while saving order");
        await fetchWatchlist();
        return false;
      } finally {
        setSavingOrder(false);
      }
    },
    [token, fetchWatchlist]
  );

  const handleReorder = useCallback(
    (newOrder) => {
      // Ignore Reorder sync that tries to restore a deleted item (framer-motion
      // can emit onReorder with the pre-delete list right after an external filter).
      const current = watchlistRef.current[slotNum] || [];
      if (!Array.isArray(newOrder) || newOrder.length !== current.length) return;
      const currentIds = new Set(current.map((i) => Number(i.id)));
      if (!newOrder.every((i) => currentIds.has(Number(i.id)))) return;
      setWatchlist((prev) => ({ ...prev, [slotNum]: newOrder }));
      setOrderDirty(true);
      setOrderSaveError("");
    },
    [slotNum]
  );

  const exitEditMode = useCallback(async () => {
    if (orderDirty) {
      const saved = await saveWatchlistOrder(slotNum);
      if (!saved) return;
    }
    setDeleteMode(false);
    setOrderDirty(false);
    setOrderSaveError("");
  }, [orderDirty, saveWatchlistOrder, slotNum]);

  const enterEditMode = useCallback(() => {
    setOrderDirty(false);
    setOrderSaveError("");
    setDeleteMode(true);
  }, []);

  const handleRefreshWatchlist = useCallback(async () => {
    setRefreshingWatchlist(true);
    try {
      await Promise.all([fetchWatchlist(), fetchPositions()]);
    } finally {
      setRefreshingWatchlist(false);
    }
  }, [fetchWatchlist, fetchPositions]);

  const handleTabChange = useCallback(
    async (tab) => {
      if (deleteMode) {
        if (orderDirty) {
          const saved = await saveWatchlistOrder(slotNum);
          if (!saved) return;
        }
        setDeleteMode(false);
        setOrderDirty(false);
        setOrderSaveError("");
      }
      setExpandedOhlcId(null);
      setActiveTab(tab);
    },
    [deleteMode, orderDirty, saveWatchlistOrder, slotNum]
  );

  const toggleOhlc = useCallback((id) => {
    setExpandedOhlcId((prev) => (prev === id ? null : id));
  }, []);

  const hasWatchlistItems = watchlistItems.length > 0 && !showSearchResults;
  const hasSearchItems = searchResults.length > 0;

  const allSubscribedTokens = useMemo(() => {
    const tokensSet = new Set();

    for (const slot of [1, 2, 3]) {
      (watchlist[slot] || []).forEach((i) => {
        const tok = watchlistItemToken(i);
        if (tok) tokensSet.add(String(tok));
      });
    }

    searchResults.forEach((i) => {
      if (i.instrumentToken) tokensSet.add(String(i.instrumentToken));
    });

    if (selectedOption?.instrumentToken) tokensSet.add(String(selectedOption.instrumentToken));

    if (desktopSelected) {
      const tok = watchlistItemToken(desktopSelected);
      if (tok) tokensSet.add(String(tok));
    }

    return [...tokensSet];
  }, [watchlist, searchResults, selectedOption, desktopSelected]);

  useLtpTokens(allSubscribedTokens);

  useEffect(() => {
    if (!allSubscribedTokens.length) return;
    fetchAndHydrateOhlc(allSubscribedTokens);
  }, [allSubscribedTokens]);

  const activeTabIndex = Math.max(0, TABS.findIndex((t) => t.id === activeTab));

  const renderWatchlistPage = useCallback(
    (pageIndex) => {
      const pageTab = TABS[pageIndex]?.id || activeTab;
      const pageSlot = pageIndex + 1;
      const isActivePage = pageTab === activeTab;
      const itemsRaw = watchlist[pageSlot] || [];
      const items = itemsRaw;

      if (loadingWatchlist && isActivePage) {
        return (
          <div className="flex flex-col items-center justify-center py-16">
            <span className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            <p className="mt-2 text-xs font-semibold text-zinc-500">Loading watchlist...</p>
          </div>
        );
      }

      if (!items.length) {
        return (
          <div className="overflow-hidden rounded-2xl border border-dashed border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900/40">
            <EmptyState
              title="No instruments in this watchlist"
              subtitle="Search above to add any market instrument"
            />
          </div>
        );
      }

      return (
        <div className="space-y-2 lg:space-y-1.5">
          {items.map((item) => {
            const isDeskActive = desktopSelected?.id === item.id;
            return (
              <MarketQuoteRow
                key={item.id}
                compact="lg"
                token={watchlistItemToken(item)}
                symbol={watchlistSymbol(item)}
                subtitle={watchlistSubtitle(item)}
                showAvatar={false}
                currency={watchlistCurrency(item)}
                spreadInstrument={item}
                decimals={
                  item.instrumentType === "forex" || item.type === "forex"
                    ? item.pricePrecision ?? 4
                    : 2
                }
                onClick={() => openMarketItem(item)}
                className={isDeskActive ? "bg-primary/[0.06]" : ""}
                showMenu
              />
            );
          })}
          {isActivePage && !deleteMode ? (
            <EditWatchlistButton onClick={enterEditMode} />
          ) : null}
        </div>
      );
    },
    [
      activeTab,
      watchlist,
      loadingWatchlist,
      desktopSelected,
      deleteMode,
      openMarketItem,
      enterEditMode,
    ]
  );

  return (
    <div className="relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-[var(--dash-bg)] dark:bg-background lg:flex-row">
      <div
        className="wl-list-pane flex min-h-0 w-full flex-col overflow-hidden lg:h-full lg:shrink-0 lg:flex-none"
        style={{ ["--wl-list-w"]: `${listResize.size}px` }}
      >
        <style>{`@media (min-width: 1024px) { .wl-list-pane { width: var(--wl-list-w); } }`}</style>

      {/* Tabs + search — pinned; list scrolls below */}
      <div className="z-10 shrink-0 bg-[var(--dash-bg)] dark:bg-background">
        <WatchlistTabBar
          items={TABS}
          value={activeTab}
          onChange={handleTabChange}
          className="lg:static"
        />

        {!showSearchResults && !deleteMode ? <IndexTickerStrip limit={4} /> : null}

        <div className="px-4 pb-2 pt-2">
          <div className="flex items-center gap-2">
            <div className={DASH_SEARCH}>
              <Search className="size-4 shrink-0 text-[#8E95A1]" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search stocks, indices, forex, crypto…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="search-no-focus min-w-0 flex-1 bg-transparent text-sm font-medium text-zinc-800 placeholder:text-[#8E95A1] dark:text-zinc-200"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-zinc-200/70 text-zinc-500 dark:bg-zinc-800"
                  aria-label="Clear search"
                >
                  <X className="size-3" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => (deleteMode ? exitEditMode() : enterEditMode())}
              disabled={savingOrder}
              className={`${deleteMode ? DASH_ICON_BTN_ACTIVE : DASH_ICON_BTN} disabled:opacity-50`}
              aria-label={deleteMode ? "Done editing" : "Edit watchlist"}
              title={deleteMode ? "Done" : "Edit"}
            >
              {deleteMode ? <Pencil className="size-4" /> : <ArrowUpDown className="size-4" />}
            </button>
          </div>
          {deleteMode && hasWatchlistItems && (
            <div className="mt-2 flex items-center justify-between gap-3">
              <p className="text-xs text-zinc-500">Drag ⋮⋮ to reorder. Changes save when you tap Done.</p>
              <button
                type="button"
                onClick={exitEditMode}
                disabled={savingOrder}
                className="shrink-0 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
              >
                {savingOrder ? "Saving…" : orderDirty ? "Save order" : "Done"}
              </button>
            </div>
          )}
          {orderSaveError && (
            <p className="mt-2 text-xs text-red-600">{orderSaveError}</p>
          )}
          {removeError && (
            <p className="mt-2 text-xs text-red-600">{removeError}</p>
          )}
        </div>
      </div>

      {/* Watchlist list — scrolls independently */}
      {showSearchResults || deleteMode ? (
      <MarketQuoteListShell
        variant="cards"
        compact="lg"
        data-sheet-lock-scroll=""
        className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain touch-pan-y pb-3 lg:overflow-y-auto [-webkit-overflow-scrolling:touch]"
      >
        {showSearchResults ? (
          searchLoading ? (
            <div className="flex flex-col items-center justify-center py-16">
              <span className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              <p className="mt-2 text-xs text-zinc-500">Searching...</p>
            </div>
          ) : !hasSearchItems ? (
            <div className="overflow-hidden rounded-2xl border border-dashed border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900/40">
              <EmptyState
                title="No instruments found"
                subtitle="Try stocks, crypto, indices or options (e.g. nifty 24500 pe)"
                compact
              />
            </div>
          ) : (
            searchResults.map((item) => {
              const key = searchResultKey(item);
              const isAdding = addingId === key;
              const justAdded = addedIds.has(key);
              const isDeskActive =
                desktopSelected &&
                searchResultKey(desktopSelected) === key;
              return (
                <MarketQuoteRow
                  key={key}
                  compact="lg"
                  token={watchlistItemToken(item)}
                  symbol={watchlistSymbol(item)}
                  subtitle={watchlistSubtitle(item)}
                  showAvatar={false}
                  currency={watchlistCurrency(item)}
                  spreadInstrument={item}
                  decimals={
                    item.instrumentType === "forex" || item.type === "forex"
                      ? item.pricePrecision ?? 4
                      : 2
                  }
                  onClick={() => openMarketItem(item)}
                  className={isDeskActive ? "bg-primary/[0.06]" : ""}
                  trailing={
                    justAdded ? (
                      <motion.div
                        initial={{ scale: 0.8, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="flex items-center gap-1 rounded-md bg-emerald-500 px-2 py-1 text-[11px] font-semibold text-white"
                      >
                        <Check className="size-3" />
                        Added
                      </motion.div>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAddToWatchlist(item);
                        }}
                        disabled={isAdding}
                        className="inline-flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-[11px] font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
                      >
                        {isAdding ? (
                          <span className="size-3 animate-spin rounded-full border-2 border-white border-t-transparent" />
                        ) : (
                          <BookmarkPlus className="size-3" />
                        )}
                        {isAdding ? "…" : "Add"}
                      </button>
                    )
                  }
                />
              );
            })
          )
        ) : (
          <div className="space-y-2.5 lg:space-y-1.5">
          <Reorder.Group
            axis="y"
            values={watchlistItems}
            onReorder={handleReorder}
            className="space-y-2.5"
          >
            {watchlistItems.map((item) => (
              <WatchlistEditRow
                key={item.id}
                item={item}
                expanded={expandedOhlcId}
                onToggleOhlc={toggleOhlc}
                onDelete={handleDelete}
              />
            ))}
          </Reorder.Group>
          </div>
        )}
      </MarketQuoteListShell>
      ) : (
        <SwipePager
          className="px-3 pb-3 pt-1"
          index={activeTabIndex}
          pageCount={TABS.length}
          enabled
          onIndexChange={(i) => {
            const next = TABS[i]?.id;
            if (next) handleTabChange(next);
          }}
          renderPage={(i) => renderWatchlistPage(i)}
        />
      )}
      </div>

      <ResizeHandle
        axis="horizontal"
        className="hidden lg:flex"
        isDragging={listResize.isDragging}
        {...listResize.handleProps}
      />

      {/* Desktop workspace: chart (top) + trade (bottom) — both resizable */}
      <div
        ref={chartResize.containerRef}
        className="hidden h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--dash-bg)] dark:bg-background lg:flex"
      >
        <div
          className="relative z-0 min-h-0 flex-shrink-0 overflow-hidden"
          style={{ height: `${chartResize.size}%`, minHeight: 120, touchAction: "none" }}
        >
          <WatchlistChartPanel selection={desktopSelection} />
        </div>
        <ResizeHandle
          axis="vertical"
          isDragging={chartResize.isDragging}
          {...chartResize.handleProps}
        />
        <div className="min-h-0 flex-1 overflow-hidden" style={{ minHeight: 160 }}>
          <WatchlistTradePanel
            selection={desktopSelection}
            watchlistRowId={desktopSelected?.id ? Number(desktopSelected.id) : null}
            onRemoved={handleRemoved}
          />
        </div>
      </div>

      <AnimatePresence>
        {selectedCrypto && (
          <CryptoBottomSheet
            coin={selectedCrypto}
            onClose={() => setSelectedCrypto(null)}
            fromWatchlist
            watchlistId={selectedCrypto.watchlistId ?? resolveWatchlistRowId(selectedCrypto)}
            onRemoved={handleRemoved}
          />
        )}
        {selectedStock && (
          <StockBottomSheet
            instrument={selectedStock}
            onClose={() => setSelectedStock(null)}
            fromWatchlist
            watchlistId={selectedStock.watchlistId ?? resolveWatchlistRowId(selectedStock)}
            onRemoved={handleRemoved}
          />
        )}
        {selectedInternational && (
          <InternationalBottomSheet
            inst={selectedInternational.inst}
            market={selectedInternational.market}
            chartBase={selectedInternational.chartBase}
            onClose={() => setSelectedInternational(null)}
            fromWatchlist
            watchlistId={selectedInternational.watchlistId ?? resolveWatchlistRowId(selectedInternational.inst)}
            onRemoved={handleRemoved}
          />
        )}
        {selectedOption && (
          <OptionBottomSheet
            key="watchlist-option-sheet"
            option={selectedOption}
            onClose={() => setSelectedOption(null)}
            instrument={
              selectedOption.optionInstrumentId ? { id: selectedOption.optionInstrumentId } : null
            }
            fromWatchlist
            watchlistId={selectedOption.watchlistId ?? resolveWatchlistRowId(selectedOption)}
            onRemoved={handleRemoved}
            buyPosition={
              positions.find(
                (p) => p.side === "BUY" && (p.instrumentToken === selectedOption.instrumentToken || p.instrumentToken === selectedOption.instrument_token)
              ) ?? null
            }
          />
        )}
      </AnimatePresence>
    </div>
  );
}

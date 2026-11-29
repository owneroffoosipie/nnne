"use client";

import { useEffect, useState, useCallback, useMemo, Suspense, memo } from "react";
import Link from "next/link";
import { useSearchParams, usePathname } from "next/navigation";
import { useLtpTokens, fetchAndHydrateOhlc } from "@/hooks/useLtp";
import SwipePager from "@/components/SwipePager";
import { safeJson } from "@/lib/safeJson";
import { readCachedUser } from "@/lib/cachedUser";
import {
  BarChart3,
  Link2,
  AlertTriangle,
  Globe,
  Coins,
  LineChart,
  Landmark,
  Search,
  X,
} from "lucide-react";
import OptionBottomSheet from "@/components/OptionBottomSheet";
import CryptoBottomSheet from "@/components/CryptoBottomSheet";
import StockBottomSheet from "@/components/StockBottomSheet";
import InternationalBottomSheet from "@/components/InternationalBottomSheet";
import { readSpreadDeviation } from "@/lib/spreadQuote";
import { isValidMarketTab, readMarketReturnTab, replaceMarketTabUrl, storeMarketReturnTab } from "@/lib/marketTab";
import { isInstrumentBlocked, isMarketEnabledForUser } from "@/lib/instrumentAccess";
import { clearStaleSheetScrollLock } from "@/hooks/useSheetScrollLock";
import SegmentTabs from "@/components/SegmentTabs";
import { MarketQuoteListShell, MarketQuoteRow } from "@/components/market/MarketQuoteList";
import MarketsOverviewPanel from "@/components/market/MarketsOverviewPanel";
import McxDualPrices from "@/components/McxDualPrices";
import { cryptoBaseSymbol, cryptoTradingViewSymbol } from "@/lib/cryptoSymbol";
import { futureTokenFromExpiry, mcxSpotToken, nearestOptionExpiry, resolveMcxListFutureToken } from "@/lib/mcxPrices";
import EmptyState from "@/components/EmptyState";

const API_BASE = "";

function formatExpiryDate(dateStr) {
  if (!dateStr) return "";
  try {
    const parts = dateStr.split("-");
    if (parts.length === 3) {
      const monthNames = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
      const monthIdx = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      if (monthIdx >= 0 && monthIdx < 12) {
        return `${day} ${monthNames[monthIdx]}`;
      }
    }
  } catch (_) {}
  return dateStr;
}

function MarketList({ children, noResults, searchQuery }) {
  if (noResults) {
    return (
      <div className="px-3 pt-2">
        <div className="overflow-hidden rounded-2xl border border-dashed border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900/40">
          <EmptyState
            title="No results found"
            subtitle={`Nothing matched “${searchQuery}”`}
            compact
          />
        </div>
      </div>
    );
  }

  return (
    <MarketQuoteListShell variant="cards">{children}</MarketQuoteListShell>
  );
}

function MarketSearchBar({ search, onSearchChange, total, filtered, marketOpen }) {
  const countLabel = search.trim() ? `${filtered} of ${total}` : `${total}`;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-11 items-center gap-2 rounded-xl bg-[var(--dash-muted)] px-3.5 dark:bg-zinc-900/60">
        <Search className="size-4 shrink-0 text-[#8E95A1]" />
        <input
          type="search"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search instruments…"
          className="search-no-focus min-w-0 flex-1 bg-transparent text-sm font-medium text-zinc-800 placeholder:text-[#8E95A1] dark:text-zinc-200"
        />
        {search && (
          <button
            type="button"
            onClick={() => onSearchChange("")}
            className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-zinc-200/70 text-zinc-500 dark:bg-zinc-800"
            aria-label="Clear search"
          >
            <X className="size-3" />
          </button>
        )}
      </div>
      <div className="flex items-center justify-between px-0.5">
        <div className="flex items-center gap-1.5">
          <span
            className={`size-1.5 rounded-full ${marketOpen ? "bg-emerald-500" : "bg-zinc-400"}`}
          />
          <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-zinc-500">
            {marketOpen ? "Live" : "Closed"}
          </span>
        </div>
        <span className="text-[11px] font-medium tabular-nums text-zinc-400">
          {countLabel} instruments
        </span>
      </div>
    </div>
  );
}

function MarketRowSkeleton() {
  return (
    <div className="flex animate-pulse items-center gap-3.5 border-b border-zinc-100/70 px-4 py-3.5 dark:border-zinc-800/60">
      <div className="size-11 shrink-0 rounded-full bg-zinc-100 dark:bg-zinc-800" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="h-4 w-28 rounded-md bg-zinc-100 dark:bg-zinc-800" />
        <div className="h-3 w-16 rounded-md bg-zinc-50 dark:bg-zinc-800/60" />
      </div>
      <div className="space-y-1.5">
        <div className="h-6 w-[72px] rounded-lg bg-zinc-100 dark:bg-zinc-800" />
        <div className="h-6 w-[72px] rounded-lg bg-zinc-50 dark:bg-zinc-800/60" />
      </div>
    </div>
  );
}

function MarketListSkeleton({ count = 8 }) {
  return (
    <div className="pt-0.5 pb-2">
      {Array.from({ length: count }, (_, i) => (
        <MarketRowSkeleton key={i} />
      ))}
    </div>
  );
}

function MarketEmpty({ icon, title, subtitle, action }) {
  return (
    <div className="px-3 pt-2">
      <div className="overflow-hidden rounded-2xl border border-dashed border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900/40">
        <EmptyState icon={icon} title={title} subtitle={subtitle} action={action} />
      </div>
    </div>
  );
}

/* ─── Futures Row ───────────────────────────────────────────── */
const FutureRow = memo(function FutureRow({ row, onSelect }) {
  const token = row.futureToken ? String(row.futureToken) : null;
  return (
    <MarketQuoteRow
      token={token}
      symbol={row.name}
      subtitle={`${row.inst?.exchange || "NFO"} Future`}
      logoUrl={row.logo_url}
      spreadDeviation={readSpreadDeviation(row.inst)}
      onClick={() => onSelect(row)}
    />
  );
});

const OptionRow = memo(function OptionRow({ inst, showPrice, isMcx, futureToken, onSelect }) {
  const token = inst.instrument_token ? String(inst.instrument_token).trim() : null;
  const chainHref = `/dashboard/live-market/options/${inst.id}`;
  const mcxTok = isMcx ? mcxSpotToken(inst) : null;
  const futTok = isMcx ? futureToken : null;
  const useMcxDual = showPrice && isMcx && (mcxTok || futTok);

  return (
    <MarketQuoteRow
      token={showPrice && !useMcxDual ? token : null}
      symbol={inst.name}
      subtitle={isMcx ? "MCX" : "NFO Index"}
      logoUrl={inst.logo_url}
      spreadDeviation={readSpreadDeviation(inst)}
      onClick={() => onSelect(inst)}
      priceSlot={
        useMcxDual ? (
          <McxDualPrices mcxToken={mcxTok} futureToken={futTok} />
        ) : undefined
      }
      trailing={
        <Link
          href={chainHref}
          onClick={(e) => {
            e.stopPropagation();
            storeMarketReturnTab(isMcx ? "mcx" : "options");
          }}
          className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/10 transition-colors hover:bg-primary/15"
          title="Option chain"
          aria-label="Option chain"
        >
          <Link2 className="size-3.5" />
        </Link>
      }
    />
  );
});

const StockRow = memo(function StockRow({ inst, onSelect }) {
  const token = inst.instrument_token ? String(inst.instrument_token).trim() : null;
  return (
    <MarketQuoteRow
      token={token}
      symbol={inst.symbol || inst.name}
      subtitle={inst.name || "NSE Equity"}
      logoUrl={inst.logo_url}
      spreadDeviation={readSpreadDeviation(inst)}
      onClick={() => onSelect(inst)}
    />
  );
});

const InternationalRow = memo(function InternationalRow({ inst, market, onSelect }) {
  const token = inst.instrumentToken ? String(inst.instrumentToken) : null;
  const currency = market === "forex" ? "" : "₹";
  return (
    <MarketQuoteRow
      token={token}
      symbol={inst.symbol || inst.name}
      subtitle={inst.name}
      logoUrl={inst.logoUrl}
      currency={currency}
      decimals={inst.pricePrecision ?? 4}
      spreadDeviation={readSpreadDeviation(inst)}
      onClick={() => onSelect(inst)}
    />
  );
});

const CryptoRow = memo(function CryptoRow({ coin, onSelect }) {
  const token = coin?.symbol ? `crypto:${coin.symbol}` : null;
  const baseSymbol = cryptoBaseSymbol(coin?.symbol) || coin?.symbol;
  return (
    <MarketQuoteRow
      token={token}
      symbol={baseSymbol ? `${baseSymbol} /USDT` : coin?.name}
      subtitle={coin?.name || "Crypto"}
      logoUrl={coin?.logoUrl}
      currency="₹"
      spreadDeviation={readSpreadDeviation(coin)}
      onClick={() => onSelect(coin)}
    />
  );
});

const TAB_LABELS = {
  overview: "Overview",
  stocks: "Stocks",
  options: "Options",
  mcx: "MCX",
  futures: "Futures",
  crypto: "Crypto",
  forex: "Forex",
  comex: "COMEX",
  indices: "Indices",
  us_stocks: "US Stocks",
};

function matchesSearch(query, ...fields) {
  if (!query?.trim()) return true;
  const q = query.trim().toLowerCase();
  return fields.filter(Boolean).join(" ").toLowerCase().includes(q);
}

function matchesMarketSearch(inst, query) {
  return matchesSearch(query, inst.name, inst.symbol, inst.tradingviewSymbol, inst.tradingview_symbol);
}

function matchesStockSearch(inst, query) {
  return matchesSearch(query, inst.name, inst.symbol, inst.trading_symbol);
}

function matchesFutureSearch(row, query) {
  return matchesSearch(query, row.name, row.inst?.name, row.inst?.exchange);
}

function matchesCryptoSearch(coin, query) {
  return matchesSearch(query, coin.name, coin.symbol, cryptoBaseSymbol(coin.symbol));
}

function InternationalPanel({ list, market, search, onSelect, emptyTitle, emptySubtitle, showStreamingHint }) {
  const filtered = useMemo(
    () => list.filter((inst) => matchesMarketSearch(inst, search)),
    [list, search]
  );

  if (list.length === 0) {
    return (
      <MarketEmpty
        icon={Globe}
        title={emptyTitle}
        subtitle={emptySubtitle}
      />
    );
  }

  const noResults = filtered.length === 0 && search.trim();

  return (
    <div className="pt-1">
      {showStreamingHint && list.length > 0 && (
        <div className="mx-3 mb-3 rounded-2xl border border-amber-200/80 bg-amber-50/80 px-4 py-3 text-xs font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          Live prices need London Strategic Edge enabled in Admin → Settings → Strategic Edge.
        </div>
      )}
      {noResults ? (
        <MarketList noResults searchQuery={search}>
          {null}
        </MarketList>
      ) : (
        <MarketQuoteListShell variant="cards">
          {filtered.map((inst) => (
            <InternationalRow
              key={inst.id}
              inst={inst}
              market={market}
              onSelect={onSelect}
            />
          ))}
        </MarketQuoteListShell>
      )}
    </div>
  );
}

export default function MarketsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center">
          <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      }
    >
      <MarketsPageInner />
    </Suspense>
  );
}

function MarketsPageInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlTab = searchParams.get("tab");
  const [tab, setTabState] = useState(() => {
    if (isValidMarketTab(urlTab)) return urlTab;
    const stored = readMarketReturnTab();
    return stored || "overview";
  });

  // Local tab state + history.replaceState only — never router.replace on swipe
  // (Next navigation remounts this Suspense tree and looks like a full page refresh).
  const setTab = useCallback((nextTab) => {
    if (!isValidMarketTab(nextTab)) return;
    setTabState((prev) => (prev === nextTab ? prev : nextTab));
    storeMarketReturnTab(nextTab);
    replaceMarketTabUrl(nextTab);
  }, []);
  const [stocks, setStocks] = useState([]);
  const [optionInstruments, setOptionInstruments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [selectedFuture, setSelectedFuture] = useState(null);
  const [selectedCrypto, setSelectedCrypto] = useState(null);
  const [selectedStock, setSelectedStock] = useState(null);
  const [selectedOptionInst, setSelectedOptionInst] = useState(null);
  const [selectedInternational, setSelectedInternational] = useState(null);
  const [cryptoList, setCryptoList] = useState([]);

  useEffect(() => {
    setSelectedFuture(null);
    setSelectedCrypto(null);
    setSelectedStock(null);
    setSelectedOptionInst(null);
    setSelectedInternational(null);
    clearStaleSheetScrollLock();
  }, [pathname]);
  const [forexList, setForexList] = useState([]);
  const [comexList, setComexList] = useState([]);
  const [indicesList, setIndicesList] = useState([]);
  const [usStocksList, setUsStocksList] = useState([]);
  const [binanceEnabled, setBinanceEnabled] = useState(false);
  const [forexEnabled, setForexEnabled] = useState(false);
  const [comexEnabled, setComexEnabled] = useState(false);
  const [indicesEnabled, setIndicesEnabled] = useState(false);
  const [usStocksEnabled, setUsStocksEnabled] = useState(false);
  const [lseEnabled, setLseEnabled] = useState(false);
  const [marketOpen, setMarketOpen] = useState(true);
  const [tabSearch, setTabSearch] = useState("");
  const [user, setUser] = useState(() => readCachedUser());
  const [userLoaded, setUserLoaded] = useState(true);

  useEffect(() => {
    const authToken = typeof window !== "undefined" ? localStorage.getItem("token") : "";
    if (!authToken) {
      try {
        const u = localStorage.getItem("user");
        if (u) setUser(JSON.parse(u));
      } catch {}
      setUserLoaded(true);
      return;
    }
    fetch(`${API_BASE}/api/user/me`, { headers: { Authorization: `Bearer ${authToken}` } })
      .then((r) => safeJson(r, {}))
      .then((d) => {
        if (d.user) {
          setUser(d.user);
          localStorage.setItem("user", JSON.stringify(d.user));
        }
      })
      .catch(() => {
        try {
          const u = localStorage.getItem("user");
          if (u) setUser(JSON.parse(u));
        } catch {}
      })
      .finally(() => setUserLoaded(true));

    const onAccessRefresh = (evt) => {
      const next = evt?.detail?.user;
      if (next) {
        setUser(next);
        return;
      }
      fetch(`${API_BASE}/api/user/me`, { headers: { Authorization: `Bearer ${authToken}` } })
        .then((r) => safeJson(r, {}))
        .then((d) => {
          if (d.user) {
            setUser(d.user);
            localStorage.setItem("user", JSON.stringify(d.user));
          }
        })
        .catch(() => {});
    };
    window.addEventListener("user:access-refresh", onAccessRefresh);
    return () => window.removeEventListener("user:access-refresh", onAccessRefresh);
  }, []);

  useEffect(() => {
    fetch(`${API_BASE}/api/settings`)
      .then((r) => safeJson(r, {}))
      .then((d) => {
        const s = d?.settings || {};
        setForexEnabled(s.forex_enabled === "1");
        setComexEnabled(s.comex_enabled === "1");
        setIndicesEnabled(s.indices_enabled === "1");
        setUsStocksEnabled(s.us_stocks_enabled === "1");
        setLseEnabled(s.lse_enabled === "1");
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetch(`${API_BASE}/api/market-status`)
      .then((r) => safeJson(r, { open: true }))
      .then((d) => setMarketOpen(!!d?.open))
      .catch(() => setMarketOpen(true));
  }, []);

  const loadData = useCallback(() => {
    setLoadError(false);
    setLoading(true);
    Promise.all([
      fetch(`${API_BASE}/api/instruments`).then((r) => safeJson(r, {})),
      fetch(`${API_BASE}/api/option-instruments`).then((r) => safeJson(r, {})),
      fetch(`${API_BASE}/api/crypto-instruments`).then((r) => safeJson(r, {})),
      fetch(`${API_BASE}/api/forex-instruments`).then((r) => safeJson(r, {})),
      fetch(`${API_BASE}/api/comex-instruments`).then((r) => safeJson(r, {})),
      fetch(`${API_BASE}/api/indices-instruments`).then((r) => safeJson(r, {})),
      fetch(`${API_BASE}/api/us-stocks-instruments`).then((r) => safeJson(r, {})),
    ])
      .then(([stocksData, optionsData, cryptoData, forexData, comexData, indicesData, usStocksData]) => {
        setStocks((stocksData?.instruments || []).filter((i) => i.is_active !== 0));
        setOptionInstruments(optionsData?.instruments || []);
        setCryptoList(cryptoData?.instruments || []);
        setBinanceEnabled(!!cryptoData?.binanceEnabled);
        setForexList(forexData?.instruments || []);
        setComexList(comexData?.instruments || []);
        setIndicesList(indicesData?.instruments || []);
        setUsStocksList(usStocksData?.instruments || []);
      })
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const visibleStocks = useMemo(
    () => stocks.filter((inst) => !isInstrumentBlocked(user, "stocks", inst.id)),
    [stocks, user]
  );
  const visibleCrypto = useMemo(
    () => cryptoList.filter((coin) => !isInstrumentBlocked(user, "crypto", coin.id)),
    [cryptoList, user]
  );
  const visibleForex = useMemo(
    () => forexList.filter((inst) => !isInstrumentBlocked(user, "forex", inst.id)),
    [forexList, user]
  );
  const visibleComex = useMemo(
    () => comexList.filter((inst) => !isInstrumentBlocked(user, "comex", inst.id)),
    [comexList, user]
  );
  const visibleIndices = useMemo(
    () => indicesList.filter((inst) => !isInstrumentBlocked(user, "indices", inst.id)),
    [indicesList, user]
  );
  const visibleUsStocks = useMemo(
    () => usStocksList.filter((inst) => !isInstrumentBlocked(user, "us_stocks", inst.id)),
    [usStocksList, user]
  );

  const isFutureInstrument = (inst) => !!(inst?.is_future || inst?.isFuture);

  const optionsIndices = optionInstruments.filter(
    (i) => i.is_active !== 0 && !i.is_mcx && !isFutureInstrument(i) && !isInstrumentBlocked(user, "options", i.id)
  );
  const mcxIndices = optionInstruments.filter(
    (i) => i.is_active !== 0 && i.is_mcx && !isFutureInstrument(i) && !isInstrumentBlocked(user, "mcx", i.id)
  );

  const futureInstruments = useMemo(
    () =>
      optionInstruments.filter(
        (i) => i.is_active !== 0 && isFutureInstrument(i) && !isInstrumentBlocked(user, "futures", i.id)
      ),
    [optionInstruments, user]
  );

  const futuresRows = useMemo(() => {
    const list = [];
    optionInstruments.forEach((inst) => {
      if (inst.is_active !== 0 && isFutureInstrument(inst) && !isInstrumentBlocked(user, "futures", inst.id)) {
        const expiries = inst.expires || [];
        expiries.forEach((exp) => {
          const futureToken = exp.futureToken || exp.future_token || null;
          if (!futureToken) return; // no Kite token → chart/LTP cannot load
          list.push({
            id: `${inst.id}-${exp.id}`,
            instrumentId: inst.id,
            name: `${inst.name} ${formatExpiryDate(exp.expiryDate)}`,
            logo_url: inst.logo_url,
            futureToken: String(futureToken).trim(),
            lot_size: inst.lot_size,
            inst: inst,
            expiryDate: exp.expiryDate,
            expiryId: exp.id
          });
        });
      }
    });
    return list;
  }, [optionInstruments, user]);

  const activeTabLtpTokens = useMemo(() => {
    const tokens = [];
    const add = (raw) => {
      if (raw == null || raw === "") return;
      tokens.push(String(raw));
    };

    switch (tab) {
      case "overview":
        visibleStocks.slice(0, 24).forEach((inst) => add(inst.instrument_token));
        visibleCrypto.slice(0, 12).forEach((coin) => {
          if (coin.symbol) add(`crypto:${coin.symbol}`);
        });
        visibleIndices.slice(0, 12).forEach((inst) => add(inst.instrumentToken));
        visibleForex.slice(0, 8).forEach((inst) => add(inst.instrumentToken));
        break;
      case "stocks":
        visibleStocks.forEach((inst) => add(inst.instrument_token));
        break;
      case "options":
        optionsIndices.forEach((inst) => add(inst.instrument_token));
        break;
      case "mcx":
        mcxIndices.forEach((inst) => {
          const mcxTok = mcxSpotToken(inst);
          if (mcxTok) add(mcxTok);
          const futTok = resolveMcxListFutureToken(inst, optionInstruments);
          if (futTok) add(futTok);
        });
        break;
      case "futures":
        futuresRows.forEach((row) => add(row.futureToken));
        break;
      case "crypto":
        visibleCrypto.forEach((coin) => {
          if (coin.symbol) add(`crypto:${coin.symbol}`);
        });
        break;
      case "forex":
        visibleForex.forEach((inst) => add(inst.instrumentToken));
        break;
      case "comex":
        visibleComex.forEach((inst) => add(inst.instrumentToken));
        break;
      case "indices":
        visibleIndices.forEach((inst) => add(inst.instrumentToken));
        break;
      case "us_stocks":
        visibleUsStocks.forEach((inst) => add(inst.instrumentToken));
        break;
      default:
        break;
    }
    return tokens;
  }, [
    tab,
    visibleStocks,
    optionsIndices,
    mcxIndices,
    futuresRows,
    visibleCrypto,
    visibleForex,
    visibleComex,
    visibleIndices,
    visibleUsStocks,
    optionInstruments,
  ]);
  useLtpTokens(activeTabLtpTokens);

  useEffect(() => {
    if (!activeTabLtpTokens?.length) return;
    fetchAndHydrateOhlc(activeTabLtpTokens);
  }, [activeTabLtpTokens]);

  const tabs = useMemo(() => {
    if (!userLoaded) return ["overview"];
    const list = ["overview"];
    if (isMarketEnabledForUser(user, "stocks") && visibleStocks.length > 0) list.push("stocks");
    if (isMarketEnabledForUser(user, "options") && optionsIndices.length > 0) list.push("options");
    if (isMarketEnabledForUser(user, "mcx") && mcxIndices.length > 0) list.push("mcx");
    if (isMarketEnabledForUser(user, "futures") && futureInstruments.length > 0) list.push("futures");
    if (isMarketEnabledForUser(user, "crypto") && binanceEnabled && visibleCrypto.length > 0) list.push("crypto");
    if (isMarketEnabledForUser(user, "forex") && forexEnabled && visibleForex.length > 0) list.push("forex");
    if (isMarketEnabledForUser(user, "comex") && comexEnabled && visibleComex.length > 0) list.push("comex");
    if (isMarketEnabledForUser(user, "indices") && indicesEnabled && visibleIndices.length > 0) list.push("indices");
    if (isMarketEnabledForUser(user, "us_stocks") && usStocksEnabled && visibleUsStocks.length > 0) list.push("us_stocks");
    return list;
  }, [
    user,
    userLoaded,
    visibleStocks,
    optionsIndices,
    mcxIndices,
    futureInstruments,
    visibleCrypto,
    visibleForex,
    visibleComex,
    visibleIndices,
    visibleUsStocks,
    binanceEnabled,
    forexEnabled,
    comexEnabled,
    indicesEnabled,
    usStocksEnabled,
  ]);

  const tabCounts = useMemo(() => ({
    overview: undefined,
    stocks: visibleStocks.length,
    options: optionsIndices.length,
    mcx: mcxIndices.length,
    futures: futureInstruments.length,
    crypto: visibleCrypto.length,
    forex: visibleForex.length,
    comex: visibleComex.length,
    indices: visibleIndices.length,
    us_stocks: visibleUsStocks.length,
  }), [
    visibleStocks,
    optionsIndices,
    mcxIndices,
    futureInstruments,
    futuresRows,
    visibleCrypto,
    visibleForex,
    visibleComex,
    visibleIndices,
    visibleUsStocks,
  ]);

  useEffect(() => {
    if (!userLoaded || tabs.length === 0) return;
    if (!tabs.includes(tab)) {
      setTab(tabs[0]);
    }
  }, [userLoaded, tabs, tab, setTab]);

  useEffect(() => {
    setTabSearch("");
  }, [tab]);

  const openInternationalSheet = useCallback((inst, market) => {
    setSelectedInternational({ inst, market });
  }, []);

  const intlPanelProps = {
    search: tabSearch,
    showStreamingHint: !lseEnabled,
  };

  const tabTotals = useMemo(() => {
    switch (tab) {
      case "overview": return { total: 0, filtered: 0 };
      case "stocks": return { total: visibleStocks.length, filtered: visibleStocks.filter((i) => matchesStockSearch(i, tabSearch)).length };
      case "options": return { total: optionsIndices.length, filtered: optionsIndices.filter((i) => matchesStockSearch(i, tabSearch)).length };
      case "mcx": return { total: mcxIndices.length, filtered: mcxIndices.filter((i) => matchesStockSearch(i, tabSearch)).length };
      case "futures": return { total: futuresRows.length, filtered: futuresRows.filter((r) => matchesFutureSearch(r, tabSearch)).length };
      case "crypto": return { total: visibleCrypto.length, filtered: visibleCrypto.filter((c) => matchesCryptoSearch(c, tabSearch)).length };
      case "forex": return { total: visibleForex.length, filtered: visibleForex.filter((i) => matchesMarketSearch(i, tabSearch)).length };
      case "comex": return { total: visibleComex.length, filtered: visibleComex.filter((i) => matchesMarketSearch(i, tabSearch)).length };
      case "indices": return { total: visibleIndices.length, filtered: visibleIndices.filter((i) => matchesMarketSearch(i, tabSearch)).length };
      case "us_stocks": return { total: visibleUsStocks.length, filtered: visibleUsStocks.filter((i) => matchesMarketSearch(i, tabSearch)).length };
      default: return { total: 0, filtered: 0 };
    }
  }, [tab, tabSearch, visibleStocks, optionsIndices, mcxIndices, futuresRows, visibleCrypto, visibleForex, visibleComex, visibleIndices, visibleUsStocks]);

  const showPinnedSearch = tabs.length > 0 && tab !== "overview" && tabTotals.total > 0;

  const tabIndex = Math.max(0, tabs.indexOf(tab));

  if (loading && stocks.length === 0 && optionInstruments.length === 0 && cryptoList.length === 0) {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--dash-bg)] dark:bg-background">
        <div className="shrink-0 px-4 py-3">
          <div className="h-10 animate-pulse rounded-2xl bg-white shadow-sm ring-1 ring-zinc-100 dark:bg-zinc-900 dark:ring-zinc-800" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto touch-pan-y">
          <MarketListSkeleton />
        </div>
      </div>
    );
  }

  const hasAnyMarketTab = tabs.some((t) => t !== "overview");
  if (!loading && !hasAnyMarketTab) {
    return (
      <div className="flex flex-col items-center justify-center p-6 text-center min-h-[50vh] bg-white">
        <AlertTriangle className="size-16 text-amber-500 mb-4 animate-bounce" />
        <h2 className="text-xl font-bold text-zinc-900 mb-2">No Markets Available</h2>
        <p className="text-sm text-zinc-500 max-w-xs">
          Your access to trading markets is currently stopped. Please contact support to activate them.
        </p>
      </div>
    );
  }

  const renderOverviewPanel = () => (
    <MarketsOverviewPanel
      stocks={visibleStocks}
      crypto={visibleCrypto}
      indices={visibleIndices}
      forex={visibleForex}
      indianIndices={optionsIndices}
      onOpenStock={setSelectedStock}
      onOpenCrypto={setSelectedCrypto}
      onOpenIndex={(inst) => openInternationalSheet(inst, "indices")}
      onOpenForex={(inst) => openInternationalSheet(inst, "forex")}
      onOpenIndianIndex={setSelectedOptionInst}
      onGoTab={setTab}
    />
  );

  const renderTabPanel = (panelTab = tab) => {
    if (panelTab === "overview") {
      return renderOverviewPanel();
    }
    if (panelTab === "stocks") {
      if (stocks.length === 0) {
        return (
          <MarketEmpty
            icon={BarChart3}
            title={loadError ? "Could not load" : "No stocks configured"}
            subtitle="Admin can add instruments from Admin Panel."
            action={loadError && (
              <button onClick={loadData} className="mt-4 rounded-lg border border-zinc-300 px-5 py-2.5 text-sm dark:border-border">
                Retry
              </button>
            )}
          />
        );
      }
      const filtered = visibleStocks.filter((inst) => matchesStockSearch(inst, tabSearch));
      const noResults = filtered.length === 0 && tabSearch.trim();
      return (
        <MarketList noResults={noResults} searchQuery={tabSearch}>
          {filtered.map((inst) => (
              <StockRow
                key={inst.id}
                inst={inst}
                onSelect={setSelectedStock}
              />
            ))}
        </MarketList>
      );
    }
    if (panelTab === "options") {
      if (optionsIndices.length === 0) {
        return (
          <MarketEmpty
            icon={BarChart3}
            title="No NFO indices configured"
            subtitle="Admin can add option instruments from Admin Panel."
          />
        );
      }
      const filtered = optionsIndices.filter((inst) => matchesStockSearch(inst, tabSearch));
      const noResults = filtered.length === 0 && tabSearch.trim();
      return (
        <MarketList noResults={noResults} searchQuery={tabSearch}>
          {filtered.map((inst) => (
              <OptionRow
                key={inst.id}
                inst={inst}
                showPrice={true}
                onSelect={setSelectedOptionInst}
              />
            ))}
        </MarketList>
      );
    }
    if (panelTab === "mcx") {
      if (mcxIndices.length === 0) {
        return (
          <MarketEmpty
            icon={BarChart3}
            title="No MCX indices configured"
            subtitle="Admin can add MCX option instruments from Admin Panel."
          />
        );
      }
      const filtered = mcxIndices.filter((inst) => matchesStockSearch(inst, tabSearch));
      const noResults = filtered.length === 0 && tabSearch.trim();
      return (
        <MarketList noResults={noResults} searchQuery={tabSearch}>
          {filtered.map((inst) => (
              <OptionRow
                key={inst.id}
                inst={inst}
                showPrice
                isMcx={true}
                futureToken={resolveMcxListFutureToken(inst, optionInstruments)}
                onSelect={setSelectedOptionInst}
              />
            ))}
        </MarketList>
      );
    }
    if (panelTab === "futures") {
      if (futureInstruments.length === 0) {
        return (
          <MarketEmpty
            icon={BarChart3}
            title="No Futures configured"
            subtitle="Admin can add Future instruments from Admin Panel."
          />
        );
      }
      if (futuresRows.length === 0) {
        return (
          <MarketEmpty
            icon={BarChart3}
            title="Futures expiries need tokens"
            subtitle="Contracts are set up but Kite future tokens are missing. Ask admin to sync expiries (Instrument maintain → Run now) or add tokens on each expiry in Option instruments."
          />
        );
      }
      const filtered = futuresRows.filter((row) => matchesFutureSearch(row, tabSearch));
      const noResults = filtered.length === 0 && tabSearch.trim();
      return (
        <MarketList noResults={noResults} searchQuery={tabSearch}>
          {filtered.map((row) => (
              <FutureRow
                key={row.id}
                row={row}
                onSelect={(r) => setSelectedFuture(r)}
              />
            ))}
        </MarketList>
      );
    }
    if (panelTab === "crypto") {
      if (cryptoList.length === 0) {
        return (
          <MarketEmpty
            icon={Coins}
            title="No crypto pairs configured"
            subtitle="Admin can add crypto instruments from Admin Panel."
          />
        );
      }
      const filtered = visibleCrypto.filter((coin) => matchesCryptoSearch(coin, tabSearch));
      const noResults = filtered.length === 0 && tabSearch.trim();
      return (
        <MarketList noResults={noResults} searchQuery={tabSearch}>
          {filtered.map((coin) => (
              <CryptoRow
                key={coin.id}
                coin={coin}
                onSelect={setSelectedCrypto}
              />
            ))}
        </MarketList>
      );
    }
    if (panelTab === "forex") {
      return (
        <InternationalPanel
          list={visibleForex}
          market="forex"
          onSelect={(inst) => openInternationalSheet(inst, "forex")}
          emptyTitle="No forex pairs"
          emptySubtitle="Enable Forex in Admin → Settings → Markets and add instruments."
          {...intlPanelProps}
        />
      );
    }
    if (panelTab === "comex") {
      return (
        <InternationalPanel
          list={visibleComex}
          market="comex"
          onSelect={(inst) => openInternationalSheet(inst, "comex")}
          emptyTitle="No COMEX contracts"
          emptySubtitle="Enable COMEX in Admin → Settings → Markets and add instruments."
          {...intlPanelProps}
        />
      );
    }
    if (panelTab === "indices") {
      return (
        <InternationalPanel
          list={visibleIndices}
          market="indices"
          onSelect={(inst) => openInternationalSheet(inst, "indices")}
          emptyTitle="No indices"
          emptySubtitle="Enable Indices in Admin → Settings → Markets and add instruments."
          {...intlPanelProps}
        />
      );
    }
    if (panelTab === "us_stocks") {
      return (
        <InternationalPanel
          list={visibleUsStocks}
          market="stocks"
          onSelect={(inst) => openInternationalSheet(inst, "stocks")}
          emptyTitle="No US stocks"
          emptySubtitle="Enable US Stocks in Admin → Settings → Markets and add instruments."
          {...intlPanelProps}
        />
      );
    }
    return null;
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--dash-bg)] dark:bg-background">
      {/* Tabs + search — pinned; only instrument list scrolls */}
      <div className="z-10 shrink-0 bg-[var(--dash-bg)] dark:bg-background">
        <SegmentTabs
          items={tabs.map((t) => ({
            id: t,
            label: TAB_LABELS[t] || t,
            badge: tabCounts[t] || undefined,
          }))}
          value={tab}
          onChange={setTab}
        />
        {showPinnedSearch && (
          <div className="px-4 pb-3 pt-1">
            <MarketSearchBar
              search={tabSearch}
              onSearchChange={setTabSearch}
              total={tabTotals.total}
              filtered={tabTotals.filtered}
              marketOpen={marketOpen}
            />
          </div>
        )}
      </div>

      <SwipePager
        className="pb-3"
        index={tabIndex}
        pageCount={Math.max(tabs.length, 1)}
        enabled={!loading && tabs.length > 1}
        keepAllMounted
        onIndexChange={(i) => {
          const next = tabs[i];
          if (next) setTab(next);
        }}
        renderPage={(i) => {
          if (loading) return <MarketListSkeleton count={6} />;
          const panelTab = tabs[i] || tab;
          return <div className="px-0 pb-1">{renderTabPanel(panelTab)}</div>;
        }}
      />

      {selectedInternational && (
        <InternationalBottomSheet
          inst={selectedInternational.inst}
          market={selectedInternational.market}
          marketTab={tab}
          onClose={() => setSelectedInternational(null)}
        />
      )}

      {selectedCrypto && (
        <CryptoBottomSheet coin={selectedCrypto} marketTab={tab} onClose={() => setSelectedCrypto(null)} />
      )}

      {selectedStock && (
        <StockBottomSheet instrument={selectedStock} marketTab={tab} onClose={() => setSelectedStock(null)} />
      )}

      {selectedOptionInst && (
        <OptionBottomSheet
          option={{
            displayName: selectedOptionInst.name,
            instrumentToken: selectedOptionInst.instrument_token,
            instrumentType: selectedOptionInst.is_mcx ? "mcx" : "index",
            optionInstrumentId: selectedOptionInst.id,
          }}
          instrument={selectedOptionInst}
          marketTab={tab}
          onClose={() => setSelectedOptionInst(null)}
        />
      )}

      {selectedFuture && (
        <OptionBottomSheet
          option={{
            displayName: selectedFuture.name,
            instrumentToken: selectedFuture.futureToken,
            strikePrice: null,
            type: "FUT",
            strikeId: null,
            instrumentType: "future",
            optionInstrumentId: selectedFuture.instrumentId,
          }}
          instrument={selectedFuture.inst}
          marketTab={tab}
          onClose={() => setSelectedFuture(null)}
        />
      )}
    </div>
  );
}

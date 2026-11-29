"use client";

import { useEffect } from "react";
import { LineChart } from "lucide-react";
import TradingChart from "@/components/TradingChart";
import TradingViewWidget from "@/components/TradingViewWidget";
import { useSubscription } from "@/context/SubscriptionContext";
import { cryptoTradingViewSymbol } from "@/lib/cryptoSymbol";

const INTL_TYPES = new Set(["forex", "comex", "indices", "us_stocks"]);

function isNfoIndexItem(item) {
  const type = String(item.instrumentType || item.type || "").toLowerCase();
  const opt = String(item.optionType ?? "").toUpperCase();
  return type === "index" || opt === "IDX";
}

/** Normalize a watchlist row into chart + trade descriptors for the desktop workspace. */
export function describeWatchlistSelection(item) {
  if (!item) return null;
  const tok =
    item.instrumentToken != null
      ? String(item.instrumentToken)
      : item.instrument_token != null
        ? String(item.instrument_token)
        : item.type === "crypto" || item.instrumentType === "crypto"
          ? `crypto:${item.symbol}`
          : null;
  const type = item.instrumentType || item.type || "option";
  const displayName = item.displayName || item.name || "Instrument";

  if (type === "crypto" || item.type === "crypto") {
    const symbol = item.symbol || String(tok || "").replace(/^crypto:/i, "");
    const instrumentToken = tok?.startsWith("crypto:")
      ? tok
      : symbol
        ? `crypto:${symbol}`
        : tok;
    // Never use watchlist row id — only real crypto_instruments.id
    const cryptoId = item.cryptoInstrumentId ?? item.instrumentId ?? null;
    return {
      key: `crypto:${instrumentToken || symbol}`,
      displayName,
      segment: "CRYPTO",
      chart: {
        kind: "tv",
        symbol,
        tv: cryptoTradingViewSymbol({ symbol, tradingviewSymbol: item.tradingviewSymbol }),
        title: displayName,
      },
      trade: {
        kind: "lots",
        market: "crypto",
        instrument: {
          id: cryptoId != null && Number(cryptoId) > 0 ? Number(cryptoId) : null,
          name: displayName,
          symbol,
          instrumentToken,
          spreadDeviation: item.spreadDeviation ?? 0,
          lotSize: item.lotSize ?? 1,
          minLots: item.minLots ?? 1,
          market: "crypto",
          segment: "crypto",
        },
      },
    };
  }

  if ((type === "stock" || item.type === "stock") && !isNfoIndexItem(item)) {
    const stockId = item.optionInstrumentId ?? item.instrumentId ?? null;
    return {
      key: `stock:${tok}`,
      displayName,
      segment: "NSE",
      chart: { kind: "kite", token: tok, title: displayName, interval: "15", type: "stock" },
      trade: {
        kind: "stock",
        instrument: {
          id: stockId != null && Number(stockId) > 0 ? Number(stockId) : null,
          name: displayName,
          instrument_token: tok,
          spreadDeviation: item.spreadDeviation ?? 0,
        },
      },
    };
  }

  if (INTL_TYPES.has(type) || INTL_TYPES.has(item.type)) {
    const market = type === "us_stocks" || item.type === "us_stocks" ? "stocks" : type;
    const symbol = item.symbol;
    const tv = item.tradingviewSymbol || "";
    const refId = item.optionInstrumentId ?? item.instrumentId ?? null;
    const realId = refId != null && Number(refId) > 0 ? Number(refId) : null;
    // Ensure LTP token has market prefix (forex:EURUSD, stocks:AAPL, …)
    let instrumentToken = tok;
    if (instrumentToken && !/^(forex|comex|indices|stocks|crypto):/i.test(instrumentToken)) {
      const bare = String(instrumentToken).split(":").pop();
      instrumentToken = market === "stocks" ? `stocks:${bare}` : `${market}:${bare}`;
    }
    if (market === "stocks") {
      return {
        key: `us:${instrumentToken}`,
        displayName,
        segment: "US",
        chart: { kind: "tv", symbol, tv, title: displayName },
        trade: {
          kind: "stock",
          instrument: {
            id: realId,
            name: displayName,
            instrument_token: instrumentToken,
            spreadDeviation: item.spreadDeviation ?? 0,
            minQty: Math.max(1, Number(item.minLots ?? item.min_lots) || 1),
            segment: "us_stocks",
            market: "us_stocks",
            currency: "₹",
          },
        },
      };
    }
    return {
      key: `intl:${market}:${instrumentToken}`,
      displayName,
      segment: String(market).toUpperCase(),
      chart: { kind: "tv", symbol, tv, title: displayName },
      trade: {
        kind: "lots",
        market,
        instrument: {
          id: realId,
          name: displayName,
          symbol,
          instrumentToken,
          spreadDeviation: item.spreadDeviation ?? 0,
          lotSize: item.lotSize ?? 1,
          minLots: item.minLots ?? 1,
          market,
          segment: market,
        },
      },
    };
  }

  // Options / index / mcx / futures → Kite chart
  const rawType = item.optionType ?? item.type ?? null;
  const instType = String(item.instrumentType || item.type || "").toLowerCase();
  const isIndexSpot = isNfoIndexItem(item);
  const isFuture =
    String(rawType || "").toUpperCase() === "FUT" ||
    instType === "future";
  const resolvedType = isFuture ? "FUT" : isIndexSpot ? "IDX" : rawType;
  const isMcxItem = type === "mcx" || instType === "mcx" || item.instrumentType === "mcx";
  return {
    key: `opt:${tok}:${item.strikeId ?? ""}:${resolvedType ?? ""}`,
    displayName,
    segment: resolvedType === "FUT" ? "FUT" : resolvedType === "IDX" || type === "index" ? "INDEX" : isMcxItem ? "MCX" : "NFO",
    chart: {
      kind: "kite",
      token: tok,
      title: displayName,
      interval: "15",
      type: "option",
      isMcx: isMcxItem,
      optionInstrumentId: item.optionInstrumentId ?? item.instrumentId ?? null,
      strikeId: item.strikeId ?? null,
      strikePrice: item.strikePrice ?? null,
      optionType: resolvedType,
    },
    trade: {
      kind: "option",
      option: {
        displayName,
        instrumentToken: tok,
        strikeId: item.strikeId ?? null,
        strikePrice: item.strikePrice ?? null,
        type: resolvedType,
        optionType: resolvedType,
        optionInstrumentId: item.optionInstrumentId ?? item.instrumentId ?? null,
        spreadDeviation: item.spreadDeviation ?? 0,
        instrumentType: type,
      },
      instrument: item.optionInstrumentId || item.instrumentId
        ? { id: item.optionInstrumentId ?? item.instrumentId }
        : null,
    },
  };
}

export default function WatchlistChartPanel({ selection }) {
  const { canTrade, openUpgrade } = useSubscription();
  const chart = selection?.chart;
  useEffect(() => {
    if (!canTrade && chart) openUpgrade();
  }, [canTrade, chart, openUpgrade]);

  if (!selection || !chart) {
    return (
      <div className="flex h-full min-h-0 flex-col items-center justify-center gap-2 bg-zinc-50/80 px-6 text-center dark:bg-zinc-900/40">
        <LineChart className="size-8 text-zinc-300 dark:text-zinc-600" />
        <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">Select an instrument</p>
        <p className="max-w-xs text-[11px] text-zinc-500">
          Click any watchlist item to load its chart here.
        </p>
      </div>
    );
  }

  if (!canTrade) {
    return (
      <div className="flex h-full min-h-0 flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">Premium required</p>
        <button
          type="button"
          onClick={openUpgrade}
          className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white"
        >
          Upgrade to Premium
        </button>
      </div>
    );
  }

  if (chart.kind === "kite") {
    if (!chart.token) {
      return (
        <div className="flex h-full items-center justify-center text-xs text-zinc-500">
          Chart token unavailable
        </div>
      );
    }
    return (
      <div
        className="relative z-0 flex h-full min-h-0 flex-col overflow-hidden"
        style={{ touchAction: "none", overscrollBehavior: "contain" }}
      >
        <TradingChart
          token={chart.token}
          title={chart.title || selection.displayName}
          initialInterval={chart.interval || "15"}
          isMcx={!!chart.isMcx}
          variant="immersive"
        />
      </div>
    );
  }

  // TradingView
  if (!chart.tv && !chart.symbol) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-zinc-500">
        Chart symbol unavailable
      </div>
    );
  }

  return (
    <div
      className="relative z-0 flex h-full min-h-0 flex-col overflow-hidden border-b border-zinc-200/80 dark:border-zinc-800"
      style={{ touchAction: "none", overscrollBehavior: "contain" }}
    >
      <div className="shrink-0 border-b border-zinc-200/80 px-3 py-1.5 dark:border-zinc-800">
        <p className="truncate text-[12px] font-semibold text-zinc-800 dark:text-zinc-100">{selection.displayName}</p>
        <p className="truncate text-[10px] text-zinc-500">{chart.tv || chart.symbol}</p>
      </div>
      <div className="min-h-0 flex-1">
        <TradingViewWidget symbol={chart.tv || chart.symbol} fill />
      </div>
    </div>
  );
}

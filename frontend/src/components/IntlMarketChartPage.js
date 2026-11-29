"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, LineChart, Loader2 } from "lucide-react";
import TradingViewWidget from "@/components/TradingViewWidget";
import { useSubscription } from "@/context/SubscriptionContext";
import { clearStaleSheetScrollLock } from "@/hooks/useSheetScrollLock";
import { mapIntlToLotsCoin, mapUsStockToInstrument } from "@/lib/tradeNavigation";
import { storeMarketReturnTab } from "@/lib/marketTab";
import { BTN_BUY, BTN_SELL } from "@/lib/tradeUi";

function ChartInner({ market, backPath, marketLabel }) {
  const router = useRouter();
  const params = useSearchParams();
  const { requirePremium } = useSubscription();
  const chartWrapRef = useRef(null);
  const [chartHeight, setChartHeight] = useState(0);
  const symbol = params.get("symbol");
  const tv = params.get("tv") || "";
  const title = params.get("title") || symbol || marketLabel;
  const id = params.get("id");

  useEffect(() => {
    clearStaleSheetScrollLock();
  }, []);

  useEffect(() => {
    const el = chartWrapRef.current;
    if (!el) return;
    const measure = () => {
      const h = el.clientHeight;
      if (h > 120) setChartHeight((prev) => (Math.abs(prev - h) > 4 ? h : prev));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [symbol]);

  const buildInst = () => {
    const bare = String(symbol || "").split(":").pop();
    const instrumentToken = market === "stocks" ? `stocks:${bare}` : `${market}:${bare}`;
    return {
      id: id ? Number(id) : null,
      name: decodeURIComponent(title),
      symbol: bare,
      instrumentToken,
      tradingviewSymbol: tv,
      spreadDeviation: 0,
    };
  };

  const goBuy = () => {
    if (!requirePremium() || !symbol) return;
    const inst = buildInst();
    storeMarketReturnTab(market === "stocks" ? "us_stocks" : market);
    if (market === "stocks") {
      sessionStorage.setItem("buyStock", JSON.stringify({ instrument: mapUsStockToInstrument(inst) }));
      router.push("/dashboard/stocks/buy");
      return;
    }
    sessionStorage.setItem("buyCrypto", JSON.stringify({ coin: mapIntlToLotsCoin(inst, market) }));
    router.push("/dashboard/crypto/buy");
  };

  const goSell = () => {
    if (!requirePremium() || !symbol) return;
    const inst = buildInst();
    storeMarketReturnTab(market === "stocks" ? "us_stocks" : market);
    if (market === "stocks") {
      sessionStorage.setItem("sellStock", JSON.stringify({ instrument: mapUsStockToInstrument(inst) }));
      router.push("/dashboard/stocks/sell");
      return;
    }
    sessionStorage.setItem("sellCrypto", JSON.stringify({ coin: mapIntlToLotsCoin(inst, market) }));
    router.push("/dashboard/crypto/sell");
  };

  if (!symbol || !tv) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 p-6 text-center">
        <LineChart className="size-10 text-zinc-400" />
        <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">No chart symbol</p>
        <button
          type="button"
          onClick={() => router.push(backPath)}
          className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white"
        >
          Back to {marketLabel}
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--dash-bg)] dark:bg-background">
      <header className="flex shrink-0 items-center gap-2 border-b border-zinc-200/90 px-3 py-2.5 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => router.back()}
          className="flex size-9 shrink-0 items-center justify-center rounded-lg text-zinc-600 active:bg-zinc-100 dark:text-zinc-300 dark:active:bg-zinc-800"
        >
          <ArrowLeft className="size-4" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] font-bold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
            {decodeURIComponent(title)}
          </h1>
          <p className="truncate font-mono text-[11px] text-zinc-500">{tv}</p>
        </div>
      </header>

      <div ref={chartWrapRef} className="relative z-0 min-h-0 flex-1 overflow-hidden">
        {chartHeight > 120 ? (
          <TradingViewWidget symbol={tv} height={chartHeight} fill />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="size-8 animate-spin text-primary" />
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-zinc-200/90 bg-[var(--dash-bg)] px-3 py-2.5 dark:border-zinc-800 dark:bg-background">
        <div className="mx-auto grid max-w-md grid-cols-2 gap-2">
          <button type="button" onClick={goBuy} className={BTN_BUY}>
            Buy
          </button>
          <button type="button" onClick={goSell} className={BTN_SELL}>
            Sell
          </button>
        </div>
      </div>
    </div>
  );
}

export default function IntlMarketChartPage({ market, backPath, marketLabel }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center bg-[var(--dash-bg)] dark:bg-background">
          <Loader2 className="size-8 animate-spin text-primary" />
        </div>
      }
    >
      <ChartInner market={market} backPath={backPath} marketLabel={marketLabel} />
    </Suspense>
  );
}
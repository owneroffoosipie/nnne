"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, LineChart } from "lucide-react";
import TradingViewWidget from "@/components/TradingViewWidget";
import { cryptoTradingViewSymbol } from "@/lib/cryptoSymbol";
import ChartChatFloatingToggle from "@/components/ChartChatFloatingToggle";
import { useSubscription } from "@/context/SubscriptionContext";
import { clearStaleSheetScrollLock } from "@/hooks/useSheetScrollLock";
import { BTN_BUY, BTN_SELL } from "@/lib/tradeUi";

function ChartInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { requirePremium } = useSubscription();
  const chartWrapRef = useRef(null);
  const [chartHeight, setChartHeight] = useState(0);
  const symbol = params.get("symbol");
  const tv = params.get("tv") || cryptoTradingViewSymbol(symbol);
  const title = params.get("title") || symbol || "Crypto";
  const id = params.get("id");

  useEffect(() => {
    clearStaleSheetScrollLock();
  }, []);

  useEffect(() => {
    const el = chartWrapRef.current;
    if (!el) return;

    const measure = () => {
      const h = el.clientHeight;
      if (h > 200) {
        setChartHeight((prev) => (Math.abs(prev - h) > 4 ? h : prev));
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [symbol]);

  const goBuy = () => {
    if (!requirePremium()) return;
    sessionStorage.setItem(
      "buyCrypto",
      JSON.stringify({
        coin: {
          id: id ? Number(id) : null,
          name: decodeURIComponent(title),
          symbol,
          instrumentToken: `crypto:${symbol}`,
        },
      })
    );
    router.push("/dashboard/crypto/buy");
  };

  const goSell = () => {
    if (!requirePremium()) return;
    sessionStorage.setItem(
      "sellCrypto",
      JSON.stringify({
        coin: {
          id: id ? Number(id) : null,
          name: decodeURIComponent(title),
          symbol,
          instrumentToken: `crypto:${symbol}`,
        },
      })
    );
    router.push("/dashboard/crypto/sell");
  };

  if (!symbol) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="flex size-14 items-center justify-center rounded-2xl border border-zinc-200 bg-card shadow-sm dark:border-border">
          <LineChart className="size-7 text-zinc-400" />
        </div>
        <div>
          <p className="text-sm font-semibold text-zinc-800 dark:text-foreground">No symbol selected</p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-muted-foreground">Open a chart from the crypto markets list.</p>
        </div>
        <button
          type="button"
          onClick={() => router.back()}
          className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white shadow-sm"
        >
          Go back
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100dvh-11rem)] min-h-0 flex-col bg-background lg:h-[calc(100dvh-6.5rem)]">
      <header className="shrink-0 px-3 pt-2 pb-2 sm:px-4 lg:px-5 lg:pt-3">
        <div className="flex items-center gap-2.5 rounded-xl border border-zinc-200 bg-card px-3 py-2.5 shadow-sm dark:border-border sm:gap-3 sm:px-4">
          <button
            type="button"
            onClick={() => router.back()}
            className="flex size-9 shrink-0 items-center justify-center rounded-full border border-zinc-200 text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-border dark:text-zinc-300 dark:hover:bg-zinc-800"
            aria-label="Back"
          >
            <ArrowLeft className="size-4" />
          </button>
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <LineChart className="size-4" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold text-zinc-900 dark:text-foreground sm:text-base">
                {decodeURIComponent(title)}
              </h1>
              <p className="truncate text-[11px] font-mono text-zinc-500 dark:text-muted-foreground sm:text-xs">{tv}</p>
            </div>
          </div>
        </div>
      </header>

      <div className="px-3 sm:px-4 lg:px-5 pb-2">
        <ChartChatFloatingToggle />
      </div>

      <div
        ref={chartWrapRef}
        className="relative z-0 min-h-0 flex-1 touch-auto px-3 pb-2 sm:px-4 lg:px-5 lg:pb-3"
        style={{ touchAction: "auto" }}
      >
        {chartHeight > 200 ? (
          <TradingViewWidget symbol={tv} height={chartHeight} />
        ) : (
          <div className="flex h-full min-h-[280px] items-center justify-center rounded-xl border border-zinc-200 bg-card dark:border-border">
            <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-zinc-200 bg-card px-3 py-3 dark:border-border sm:px-4 lg:px-5">
        <div className="mx-auto grid max-w-md grid-cols-2 gap-2">
          <button
            type="button"
            onClick={goBuy}
            className={BTN_BUY}
          >
            Buy
          </button>
          <button
            type="button"
            onClick={goSell}
            className={BTN_SELL}
          >
            Sell
          </button>
        </div>
      </div>
    </div>
  );
}

export default function CryptoChartPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center bg-background">
          <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      }
    >
      <ChartInner />
    </Suspense>
  );
}

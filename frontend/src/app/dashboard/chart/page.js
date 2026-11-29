"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Crown, LineChart, List, Loader2 } from "lucide-react";
import TradingChart from "@/components/TradingChart";
import { useSubscription } from "@/context/SubscriptionContext";
import { storeMarketReturnTab } from "@/lib/marketTab";
import { BTN_BUY, BTN_SELL } from "@/lib/tradeUi";
import { safeJson } from "@/lib/safeJson";

function ChartContent() {
  const router = useRouter();
  const { canTrade, requirePremium, openUpgrade, loading: subscriptionLoading } = useSubscription();
  const params = useSearchParams();
  const token = params.get("token");
  const title = params.get("title") || "Chart";
  const interval = params.get("interval") || "15";
  const instrumentType = params.get("type");
  const isOption = instrumentType === "option";
  const isIndex = instrumentType === "index";
  const isStock = instrumentType === "stock";
  const isFuture = instrumentType === "future";
  const isIndian = isOption || isIndex || isStock || isFuture;
  const isMcx = params.get("mcx") === "1";
  const [chartIsMcx, setChartIsMcx] = useState(isMcx);
  // Delay first chart mount until MCX flag is known — flipping isMcx mid-pan used to remount.
  const [mcxReady, setMcxReady] = useState(() => isMcx || !params.get("optionInstrumentId"));
  const optionInstrumentId = params.get("optionInstrumentId");
  const stockInstrumentId = params.get("instrumentId");
  const strikeId = params.get("strikeId");
  const strikePrice = params.get("strikePrice");
  const optionType = params.get("optionType");
  const optTypeUpper = String(optionType || "").toUpperCase();
  const isFut = isFuture || optTypeUpper === "FUT";
  const isMcxUnderlying = isIndex && chartIsMcx && !strikeId && !isFut;
  const isNfoIndexUnderlying = isIndex && !chartIsMcx && !strikeId && !isFut;
  const showOptionChain =
    !!optionInstrumentId &&
    !isFut &&
    (isNfoIndexUnderlying || isMcxUnderlying || isOption);
  const showTradeFooter = isIndian;

  useEffect(() => {
    setChartIsMcx(isMcx);
    if (isMcx || !optionInstrumentId) setMcxReady(true);
  }, [isMcx, optionInstrumentId]);

  useEffect(() => {
    if (isMcx || !optionInstrumentId) {
      setMcxReady(true);
      return;
    }
    let cancelled = false;
    fetch("/api/option-instruments")
      .then((r) => safeJson(r, {}))
      .then((d) => {
        if (cancelled) return;
        const found = (d.instruments || []).find((i) => String(i.id) === String(optionInstrumentId));
        if (found?.is_mcx || found?.isMcx) setChartIsMcx(true);
        setMcxReady(true);
      })
      .catch(() => {
        if (!cancelled) setMcxReady(true);
      });
    return () => { cancelled = true; };
  }, [isMcx, optionInstrumentId]);

  // Chart-only overscroll lock — do NOT freeze body (that broke profile/markets scroll after leaving).
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtml = html.style.overscrollBehaviorY;
    const prevBody = body.style.overscrollBehaviorY;
    html.style.overscrollBehaviorY = "none";
    body.style.overscrollBehaviorY = "none";
    return () => {
      html.style.overscrollBehaviorY = prevHtml;
      body.style.overscrollBehaviorY = prevBody;
    };
  }, []);

  useEffect(() => {
    if (token && !canTrade) openUpgrade();
  }, [token, canTrade, openUpgrade]);

  const goBuy = () => {
    if (!requirePremium()) return;
    if (isMcxUnderlying) {
      goOptionChain();
      return;
    }
    if (isNfoIndexUnderlying && optionInstrumentId && token) {
      storeMarketReturnTab(isMcx ? "mcx" : "options");
      const opt = {
        displayName: decodeURIComponent(title),
        instrumentToken: token,
        type: "IDX",
        optionType: "IDX",
        optionInstrumentId: Number(optionInstrumentId),
        strikeId: null,
      };
      sessionStorage.setItem(
        "buyOption",
        JSON.stringify({
          option: opt,
          instrument: { id: Number(optionInstrumentId) },
        })
      );
      router.push("/dashboard/options/buy");
      return;
    }
    if (isFut && token) {
      storeMarketReturnTab("futures");
      const opt = {
        displayName: decodeURIComponent(title),
        instrumentToken: token,
        type: "FUT",
        optionType: "FUT",
        optionInstrumentId: optionInstrumentId ? Number(optionInstrumentId) : null,
        strikeId: null,
        instrumentType: "future",
      };
      sessionStorage.setItem(
        "buyOption",
        JSON.stringify({
          option: opt,
          instrument: optionInstrumentId ? { id: Number(optionInstrumentId) } : null,
        })
      );
      router.push("/dashboard/options/buy");
      return;
    }
    if (isStock && token) {
      if (!stockInstrumentId) return;
      storeMarketReturnTab("stocks");
      sessionStorage.setItem(
        "buyStock",
        JSON.stringify({
          instrument: {
            id: Number(stockInstrumentId),
            name: decodeURIComponent(title),
            instrument_token: token,
          },
        })
      );
      router.push("/dashboard/stocks/buy");
      return;
    }
    if (!isOption || !token) return;
    storeMarketReturnTab("options");
    const opt = {
      displayName: decodeURIComponent(title),
      instrumentToken: token,
      strikeId: strikeId ? Number(strikeId) : null,
      strikePrice: strikePrice != null ? Number(strikePrice) : null,
      type: optionType,
      optionInstrumentId: optionInstrumentId ? Number(optionInstrumentId) : null,
    };
    sessionStorage.setItem(
      "buyOption",
      JSON.stringify({
        option: opt,
        instrument: optionInstrumentId ? { id: Number(optionInstrumentId) } : null,
      })
    );
    router.push("/dashboard/options/buy");
  };

  const goSell = () => {
    if (!requirePremium()) return;
    if (isMcxUnderlying) {
      goOptionChain();
      return;
    }
    if (isNfoIndexUnderlying && optionInstrumentId && token) {
      storeMarketReturnTab(isMcx ? "mcx" : "options");
      const opt = {
        displayName: decodeURIComponent(title),
        instrumentToken: token,
        type: "IDX",
        optionType: "IDX",
        optionInstrumentId: Number(optionInstrumentId),
        strikeId: null,
      };
      sessionStorage.setItem(
        "sellOption",
        JSON.stringify({
          option: opt,
          instrument: { id: Number(optionInstrumentId) },
        })
      );
      router.push("/dashboard/options/sell");
      return;
    }
    if (isFut && token) {
      storeMarketReturnTab("futures");
      const opt = {
        displayName: decodeURIComponent(title),
        instrumentToken: token,
        type: "FUT",
        optionType: "FUT",
        optionInstrumentId: optionInstrumentId ? Number(optionInstrumentId) : null,
        strikeId: null,
        instrumentType: "future",
      };
      sessionStorage.setItem(
        "sellOption",
        JSON.stringify({
          option: opt,
          instrument: optionInstrumentId ? { id: Number(optionInstrumentId) } : null,
        })
      );
      router.push("/dashboard/options/sell");
      return;
    }
    if (isStock && token) {
      if (!stockInstrumentId) return;
      storeMarketReturnTab("stocks");
      sessionStorage.setItem(
        "sellStock",
        JSON.stringify({
          instrument: {
            id: Number(stockInstrumentId),
            name: decodeURIComponent(title),
            instrument_token: token,
          },
        })
      );
      router.push("/dashboard/stocks/sell");
      return;
    }
    if (!isOption || !token) return;
    storeMarketReturnTab("options");
    const opt = {
      displayName: decodeURIComponent(title),
      instrumentToken: token,
      strikeId: strikeId ? Number(strikeId) : null,
      strikePrice: strikePrice != null ? Number(strikePrice) : null,
      type: optionType,
      optionInstrumentId: optionInstrumentId ? Number(optionInstrumentId) : null,
    };
    sessionStorage.setItem(
      "sellOption",
      JSON.stringify({
        option: opt,
        instrument: optionInstrumentId ? { id: Number(optionInstrumentId) } : null,
      })
    );
    router.push("/dashboard/options/sell");
  };

  const goOptionChain = () => {
    if (!optionInstrumentId) return;
    storeMarketReturnTab(isMcx ? "mcx" : "options");
    router.push(`/dashboard/live-market/options/${optionInstrumentId}`);
  };

  if (!token) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 bg-[var(--dash-bg)] p-6 text-center dark:bg-background">
        <LineChart className="size-10 text-zinc-400" />
        <div>
          <p className="text-sm font-semibold text-zinc-800">No instrument selected</p>
          <p className="mt-1 text-xs text-zinc-500">Open a chart from watchlist or option chain.</p>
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
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--dash-bg)] dark:bg-background">
      <header className="flex shrink-0 items-center gap-2 border-b border-zinc-200/90 px-3 py-2.5 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => router.back()}
          className="flex size-9 shrink-0 items-center justify-center rounded-lg text-zinc-600 transition-colors active:bg-zinc-100 dark:text-zinc-300 dark:active:bg-zinc-800"
          aria-label="Back"
        >
          <ArrowLeft className="size-4" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] font-bold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
            {decodeURIComponent(title)}
          </h1>
          <p className="truncate text-[11px] text-zinc-500">1m/5m · today · 15m+ · last sessions (pinch or zoom out)</p>
        </div>
      </header>

      <div className="relative z-0 min-h-0 flex-1 overflow-hidden">
        {subscriptionLoading ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-zinc-500">
            <Loader2 className="size-8 animate-spin text-primary" />
            <p className="text-xs font-medium">Loading chart access…</p>
          </div>
        ) : !canTrade ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
              <Crown className="size-6" />
            </div>
            <div>
              <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">Premium required</p>
              <p className="mt-1 max-w-xs text-xs text-zinc-500">Upgrade to view live charts and trade.</p>
            </div>
            <button type="button" onClick={openUpgrade} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white">
              Upgrade
            </button>
          </div>
        ) : mcxReady ? (
          <TradingChart
            token={token}
            title={title}
            initialInterval={interval}
            isMcx={chartIsMcx}
            variant="immersive"
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="size-8 animate-spin text-primary" />
          </div>
        )}
      </div>

      {showTradeFooter ? (
        <div className="shrink-0 border-t border-zinc-200/90 bg-[var(--dash-bg)] px-3 py-2.5 dark:border-zinc-800 dark:bg-background">
          {isMcxUnderlying ? (
            <button
              type="button"
              onClick={goOptionChain}
              className="mx-auto flex w-full max-w-md items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-white"
            >
              <List className="size-4" />
              Option chain
            </button>
          ) : (
            <div className="mx-auto max-w-md space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={goBuy} disabled={isStock && !stockInstrumentId} className={BTN_BUY}>
                  Buy
                </button>
                <button type="button" onClick={goSell} disabled={isStock && !stockInstrumentId} className={BTN_SELL}>
                  Sell
                </button>
              </div>
              {showOptionChain ? (
                <button
                  type="button"
                  onClick={goOptionChain}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 py-2.5 text-sm font-semibold text-primary dark:border-zinc-700"
                >
                  <List className="size-4" />
                  Option chain
                </button>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

export default function ChartPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center bg-[var(--dash-bg)] dark:bg-background">
          <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      }
    >
      <ChartContent />
    </Suspense>
  );
}

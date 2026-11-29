"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useLtp, useLtpTokens } from "@/hooks/useLtp";
import { safeJson } from "@/lib/safeJson";
import OrderMarginSummary, { fmt, FreeMarginStrip } from "@/components/OrderMarginSummary";
import { useAppSettings, useShowLtpUi, useIsLtpTradingMode } from "@/context/AppSettingsContext";
import { useLeverageSettings } from "@/hooks/useLeverageSettings";
import { marketPriceWithSpread, readSpreadDeviation } from "@/lib/spreadQuote";
import { isUsStock, stockCurrency, stockSegment } from "@/lib/tradeNavigation";
import { liveMarketHref, marketTabFromInstrument, storeMarketReturnTab } from "@/lib/marketTab";
import { computeOrderTotalRequired, resolveOrderBonusUsed, resolveOrderMainRequired } from "@/lib/leverageMargin";
import { resolveHoldMinutes, getSyncedPolicyState } from "@/lib/tradingPolicy";
import { useFreeMargin } from "@/hooks/useFreeMargin";
import { checkMinFreeMarginToTrade, isMinFreeMarginBlockedForNewTrade } from "@/lib/minFreeMarginTrade";
import MinFreeMarginNotice from "@/components/MinFreeMarginNotice";
import { useOrderCharges } from "@/hooks/useOrderCharges";
import { useSubscription } from "@/context/SubscriptionContext";
import { dispatchWalletRefresh } from "@/lib/walletRefresh";
import { TradePageHeader, TradeOrderTabs } from "@/components/TradeOrderUi";
import TradeConfirmBar from "@/components/TradeConfirmBar";
import {
  INPUT_CLASS,
  LABEL_CLASS,
  PAGE_BG,
  TRADE_ALERT_ERROR,
  TRADE_CARD,
  TRADE_SHELL,
} from "@/lib/tradeUi";


const API_BASE = "";
const TABS = ["Market Order", "Limit Order"];

export default function SellStockPage() {
  const router = useRouter();
  const settings = useAppSettings();
  const showLtp = useShowLtpUi();
  const ltpMode = useIsLtpTradingMode();
  const bidLabel = ltpMode ? "LTP" : "Bid";
  const bidLower = ltpMode ? "LTP" : "bid";
  const { limitGttEnabled } = useSubscription();
  const { getLtp } = useLtp();
  const [instrument, setInstrument] = useState(null);
  const [longHolding, setLongHolding] = useState(null);
  const [qtyStr, setQtyStr] = useState("1");
  const [activeTab, setActiveTab] = useState(TABS[0]);
  const [triggerPrice, setTriggerPrice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [showSuccess, setShowSuccess] = useState(false);
  const [policyNow, setPolicyNow] = useState(() => Date.now());
  const [policyAnchorAt, setPolicyAnchorAt] = useState(null);
  const [sellMargin, setSellMargin] = useState(null);

  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";
  const leverageSettings = useLeverageSettings(token);
  useEffect(() => {
    if (!limitGttEnabled && activeTab === "Limit Order") setActiveTab("Market Order");
  }, [limitGttEnabled, activeTab]);
  const { freeMargin, bonusWalletBalance, bonusUsagePercent, loading: freeMarginLoading } = useFreeMargin(token);
  const bonusInfo = { bonus_wallet_balance: bonusWalletBalance, bonus_usage_percent: bonusUsagePercent };

  useLtpTokens(instrument?.instrument_token ? [instrument.instrument_token] : []);

  useEffect(() => {
    const raw = typeof window !== "undefined" ? sessionStorage.getItem("sellStock") : null;
    if (!raw) {
      router.replace("/dashboard/watchlist");
      return;
    }
    try {
      const data = JSON.parse(raw);
      setInstrument(data.instrument);
      storeMarketReturnTab(marketTabFromInstrument(data.instrument));
    } catch {
      router.replace("/dashboard/watchlist");
    }
  }, [router]);

  useEffect(() => {
    if (!instrument?.id || !token) return;
    fetch(`${API_BASE}/api/user/holdings`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => safeJson(r, {}))
      .then((d) => {
        const h = (d.holdings || []).find((x) => {
          if (isUsStock(instrument)) {
            return String(x.usStockInstrumentId || x.instrumentId) === String(instrument.id) && (x.side === "BUY" || !x.side);
          }
          return String(x.instrumentId) === String(instrument.id) && (x.side === "BUY" || !x.side);
        });
        setLongHolding(h || null);
      })
      .catch(() => setLongHolding(null));
  }, [instrument?.id, token]);

  useEffect(() => {
    const id = setInterval(() => setPolicyNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const tok = instrument?.instrument_token;
  const ltpRaw = tok ? getLtp(tok) : null;
  const spread = readSpreadDeviation(instrument);
  const ltpVal = marketPriceWithSpread(ltpRaw, spread, "SELL", settings);
  const priceNum = ltpVal != null && !isNaN(Number(ltpVal)) ? Number(ltpVal) : 0;
  const triggerPriceNum = Number(triggerPrice);
  const limitPriceNum = triggerPriceNum > 0 && Number.isFinite(triggerPriceNum) ? triggerPriceNum : 0;
  const isLimit = activeTab === "Limit Order";
  const orderPriceNum = isLimit ? limitPriceNum : priceNum;
  const qtyNum = parseInt(qtyStr, 10) || 0;
  const longQty = Number(longHolding?.quantity) || 0;
  // Limit tab only opens a short (exits use SL/TP from portfolio)
  const exitQty = isLimit ? 0 : qtyNum > 0 ? Math.min(qtyNum, longQty) : 0;
  const openShortQty = isLimit ? Math.max(0, qtyNum) : Math.max(0, qtyNum - exitQty);
  const minFreeBlockedForOpen = isMinFreeMarginBlockedForNewTrade(freeMargin, settings, {
    loading: freeMarginLoading,
    opensNewExposure: openShortQty > 0,
  });
  const shortTurnover = openShortQty > 0 ? openShortQty * orderPriceNum : 0;
  const exitPnl =
    exitQty > 0 && longHolding && priceNum > 0
      ? (priceNum - Number(longHolding.avgPrice)) * exitQty
      : null;

  const segment = stockSegment(instrument);
  const currency = stockCurrency(instrument);
  const shortTurnoverForCharges = openShortQty > 0 ? openShortQty * orderPriceNum : (exitQty > 0 ? exitQty * priceNum : 0);
  const { charges: orderCharges } = useOrderCharges(
    shortTurnoverForCharges,
    "sell",
    { segment, token }
  );
  const brokerage = orderCharges?.brokerage ?? 0;
  const { leverage, marginPortion, totalRequired } = computeOrderTotalRequired({
    turnover: shortTurnover,
    settings: leverageSettings,
    segment,
    charges: openShortQty > 0 ? brokerage : 0,
  });

  const stockMarket = isUsStock(instrument) ? "us_stocks" : "stocks";
  const fetchSellMargin = useCallback(() => {
    if (!isLimit || !instrument?.id || openShortQty <= 0 || orderPriceNum <= 0) {
      setSellMargin(null);
      return;
    }
    fetch(
      `${API_BASE}/api/user/market/buy-margin?` +
        new URLSearchParams({
          market: stockMarket,
          instrumentId: String(instrument.id),
          lots: String(openShortQty),
          price: String(orderPriceNum),
        }),
      { headers: { Authorization: `Bearer ${token}` } }
    )
      .then((r) => safeJson(r, {}))
      .then((d) => setSellMargin(d.error ? null : d))
      .catch(() => setSellMargin(null));
  }, [isLimit, instrument?.id, openShortQty, orderPriceNum, token, stockMarket]);

  useEffect(() => {
    fetchSellMargin();
  }, [fetchSellMargin]);

  const displayLeverage = sellMargin?.leverage ?? leverage;
  const displayMarginPortion = sellMargin?.marginRequired ?? sellMargin?.margin ?? marginPortion;
  const displayTotalRequired = sellMargin?.totalRequired ?? totalRequired;
  const displayMainRequired = resolveOrderMainRequired(sellMargin, displayTotalRequired, bonusInfo);
  const displayBonusUsed = resolveOrderBonusUsed(sellMargin, displayTotalRequired, bonusInfo);

  const positionPnl =
    longHolding && priceNum > 0
      ? (priceNum - Number(longHolding.avgPrice)) * longQty
      : longHolding?.pnl ?? null;

  const exitPolicy = useMemo(
    () => getSyncedPolicyState({
      serverPolicy: longHolding?.policy,
      waitKey: "exitWaitSeconds",
      canKey: "canExit",
      openedAt: longHolding?.createdAt,
      holdMinutes: resolveHoldMinutes(longHolding, "exit", settings),
      unrealizedPnl: positionPnl,
      anchorAt: policyAnchorAt,
      now: policyNow,
    }),
    [longHolding, settings, positionPnl, policyAnchorAt, policyNow]
  );

  useEffect(() => {
    const p = longHolding?.policy;
    if (p?.canExit === false && Number(p.exitWaitSeconds) > 0) {
      setPolicyAnchorAt(Date.now());
    } else {
      setPolicyAnchorAt(null);
    }
  }, [longHolding?.instrumentId, longHolding?.policy?.canExit, longHolding?.policy?.exitWaitSeconds]);

  const exitBlockedByPolicy = exitQty > 0 && !exitPolicy.allowed;

  const handleSell = async () => {
    if (isLimit && !limitGttEnabled) {
      setError("Limit, GTT and SL/TP orders are disabled for your account.");
      return;
    }
    if (!instrument || (!isLimit && exitBlockedByPolicy)) return;
    if (qtyNum < 1) {
      setError("Enter at least 1 quantity");
      return;
    }
    if (isLimit) {
      if (!(limitPriceNum > 0)) {
        setError("Enter a valid trigger price");
        return;
      }
      if (priceNum > 0 && limitPriceNum <= priceNum) {
        setError(`Trigger must be higher than current ${bidLower} (${currency}${fmt(priceNum)})`);
        return;
      }
    } else if (priceNum <= 0) {
      setError(`${bidLabel} price not available. Please try again when market is open.`);
      return;
    }
    if (openShortQty > 0) {
      const minCheck = checkMinFreeMarginToTrade(freeMargin, settings);
      if (!minCheck.ok) {
        setError(minCheck.error);
        return;
      }
    }
    setSubmitting(true);
    setError("");
    try {
      let res;
      if (isLimit) {
        res = await fetch(`${API_BASE}/api/user/market/gtt/sell-open`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            market: isUsStock(instrument) ? "us_stocks" : "stocks",
            instrumentId: Number(instrument.id),
            lots: qtyNum,
            triggerPrice: limitPriceNum,
          }),
        });
      } else {
        const body = isUsStock(instrument)
          ? { usStockInstrumentId: instrument.id, quantity: qtyNum, price: priceNum }
          : { instrumentId: instrument.id, quantity: qtyNum, price: priceNum };
        res = await fetch(`${API_BASE}/api/user/stocks/sell`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        });
      }
      const data = await safeJson(res, {});
      if (!res.ok) {
        setError(data.error || "Failed to place order");
        return;
      }
      if (isLimit) dispatchWalletRefresh();
      sessionStorage.removeItem("sellStock");
      setShowSuccess(true);
      setTimeout(() => router.replace(isLimit ? "/dashboard/portfolio?tab=pending" : "/dashboard/portfolio"), 1800);
    } catch {
      setError("Network error");
    } finally {
      setSubmitting(false);
    }
  };

  if (!instrument) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const displayBid = ltpVal != null ? fmt(ltpVal) : "—";
  const usingBid = priceNum > 0;

  return (
    <div className={`${PAGE_BG} relative`}>

      <TradePageHeader
        title={instrument.name}
        subtitle={`${isUsStock(instrument) ? "US Equity" : "NSE / BSE"}${longQty > 0 ? ` · Hold ${longQty}` : ""}`}
        backHref={liveMarketHref(marketTabFromInstrument(instrument))}
        badge="Sell"
      />

      <div className={TRADE_SHELL}>
        <div className={TRADE_CARD}>
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-zinc-400">
                {ltpMode ? "LTP" : "Bid"}
              </p>
              <p className="mt-1 text-[28px] font-bold tabular-nums tracking-[-0.04em] text-[#0B1220] dark:text-zinc-50">
                {displayBid}
              </p>
            </div>
          </div>
        </div>

        <TradeOrderTabs
          tabs={TABS.filter((tab) => tab !== "Limit Order" || limitGttEnabled)}
          activeTab={activeTab}
          onChange={(tab) => {
            setActiveTab(tab);
            setError("");
          }}
        />

        <div className={`${TRADE_CARD} space-y-5`}>
          {isLimit && (
            <div>
              <label className={LABEL_CLASS}>
                Trigger price <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                min={0}
                step="any"
                placeholder={`Must be above ${bidLower}`}
                value={triggerPrice}
                onChange={(e) => setTriggerPrice(e.target.value)}
                onWheel={(e) => e.target.blur()}
                className={INPUT_CLASS}
              />
              <p className="mt-1 text-[11px] text-zinc-400">
                Opens a short when {bidLower} rises to your trigger. Current {bidLower}: {currency}{displayBid}
              </p>
              {longQty > 0 && (
                <p className="mt-1 text-[11px] text-amber-600">
                  Limit sell opens a short only. To exit longs on limit, set SL/TP from Portfolio.
                </p>
              )}
            </div>
          )}

          <div>
            <label className={LABEL_CLASS}>
              Quantity <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={qtyStr}
              onChange={(e) => setQtyStr(e.target.value.replace(/\D/g, ""))}
              className={INPUT_CLASS}
            />
          </div>

          {exitQty > 0 && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/50 p-3 text-sm">
              <p className="font-semibold text-emerald-900 dark:text-emerald-300">Exiting {exitQty} long share(s)</p>
              {exitPnl != null && (
                <p className={`mt-1 tabular-nums ${exitPnl >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
                  Est. P&amp;L: {exitPnl >= 0 ? "+" : ""}{currency}{fmt(exitPnl)}
                </p>
              )}
              {openShortQty > 0 && (
                <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-400">
                  Remaining {openShortQty} will open a new short position.
                </p>
              )}
            </div>
          )}

          {openShortQty > 0 ? (
            <OrderMarginSummary
              rows={[
                {
                  label: "Short exposure",
                  value: `${openShortQty} × ${currency}${isLimit ? (limitPriceNum > 0 ? fmt(limitPriceNum) : displayBid) : displayBid} = ${currency}${fmt(shortTurnover)}`,
                },
                { label: "Margin required", value: displayMarginPortion },
              ]}
              leverage={displayLeverage}
              brokerage={brokerage}
              otherTaxes={0}
              totalMargin={openShortQty > 0 ? displayTotalRequired : 0}
              mainRequired={openShortQty > 0 ? displayMainRequired : 0}
              bonusUsed={openShortQty > 0 ? displayBonusUsed : 0}
              bonusUsagePercent={sellMargin?.bonus_usage_percent ?? bonusUsagePercent}
              bonusWalletBalance={sellMargin?.bonus_wallet_balance ?? bonusWalletBalance}
              freeMargin={freeMargin}
              freeMarginLoading={freeMarginLoading}
            />
          ) : exitQty > 0 ? (
            <>
              <FreeMarginStrip freeMargin={freeMargin} loading={freeMarginLoading} />
              <div className="rounded-lg bg-zinc-50 dark:bg-zinc-900/50 p-3 text-sm text-zinc-600 dark:text-muted-foreground">
                No new margin — this order only exits your long position.
              </div>
            </>
          ) : null}

          {error && <div className={TRADE_ALERT_ERROR}>{error}</div>}

          {exitBlockedByPolicy && exitPolicy.waitLabel && (
            <p className="text-center text-xs text-amber-700 dark:text-amber-400">
              Profit exit hold: available in {exitPolicy.waitLabel}
            </p>
          )}

          <MinFreeMarginNotice
            freeMargin={freeMargin}
            loading={freeMarginLoading}
            settings={settings}
            opensNewExposure={openShortQty > 0}
          />
        </div>
      </div>

      <TradeConfirmBar
        side="sell"
        label={
          isLimit
            ? "Slide to place limit sell"
            : exitBlockedByPolicy && exitPolicy.waitLabel
              ? `Exit in ${exitPolicy.waitLabel}`
              : exitQty > 0 && openShortQty === 0
                ? "Slide to exit"
                : "Slide to sell"
        }
        loadingLabel="Placing order…"
        loading={submitting}
        success={showSuccess}
        requiredAmount={openShortQty > 0 ? displayMainRequired : 0}
        availableAmount={freeMargin}
        currency={currency}
        disabled={
          submitting ||
          showSuccess ||
          (openShortQty > 0 && minFreeBlockedForOpen) ||
          (!isLimit && (priceNum <= 0 || exitBlockedByPolicy)) ||
          (isLimit && (!sellMargin || (freeMargin != null && displayMainRequired > freeMargin)))
        }
        onConfirm={handleSell}
      />
    </div>
  );
}

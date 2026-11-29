"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useLtp, useLtpTokens } from "@/hooks/useLtp";
import { safeJson } from "@/lib/safeJson";
import OrderMarginSummary, { FreeMarginStrip } from "@/components/OrderMarginSummary";
import { useFreeMargin } from "@/hooks/useFreeMargin";
import { useOrderCharges } from "@/hooks/useOrderCharges";
import { useSubscription } from "@/context/SubscriptionContext";
import { dispatchWalletRefresh } from "@/lib/walletRefresh";
import { INPUT_CLASS, LABEL_CLASS, PAGE_BG, TRADE_CARD, TRADE_SHELL, TRADE_ALERT_ERROR, TRADE_ALERT_WARN, ORDER_TAB_ACTIVE, ORDER_TAB_INACTIVE, ORDER_TAB_WRAP } from "@/lib/tradeUi";
import { TradePageHeader, TradeOrderTabs } from "@/components/TradeOrderUi";
import TradeConfirmBar from "@/components/TradeConfirmBar";
import { useAppSettings, useIsLtpTradingMode } from "@/context/AppSettingsContext";
import { useLeverageSettings } from "@/hooks/useLeverageSettings";
import { checkMinFreeMarginToTrade, isMinFreeMarginBlockedForNewTrade } from "@/lib/minFreeMarginTrade";
import MinFreeMarginNotice from "@/components/MinFreeMarginNotice";
import { computeOrderTotalRequired, resolveOrderBonusUsed, resolveOrderMainRequired } from "@/lib/leverageMargin";
import { resolveCryptoLotSize, resolveMarketLotSize } from "@/lib/marketLotSize";
import QuoteDepthRow from "@/components/QuoteDepthRow";
import { marketPriceWithSpread, readSpreadDeviation } from "@/lib/spreadQuote";
import { tradeSegmentForMarket } from "@/lib/tradeNavigation";
import { liveMarketHref, marketTabFromCoin, readMarketReturnTab, storeMarketReturnTab } from "@/lib/marketTab";
import {
  parseOptionLots,
  formatOptionLots,
  isValidLotStep,
  isAllowedLotInput,
  LOT_STEP_ERROR,
} from "@/lib/optionLots";

const API_BASE = "";
const TABS = ["Market Order", "Limit Order"];


function fmtUsd(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num) ? "—" : num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
}

export default function CryptoSellPage() {
  const router = useRouter();
  const settings = useAppSettings();
  const ltpMode = useIsLtpTradingMode();
  const bidLower = ltpMode ? "LTP" : "bid";
  const { requirePremium, limitGttEnabled } = useSubscription();
  const { getLtp, getChange, getChangePct } = useLtp();
  const [coin, setCoin] = useState(null);
  const [lotsStr, setLotsStr] = useState("1");
  const [activeTab, setActiveTab] = useState(TABS[0]);
  const [triggerPrice, setTriggerPrice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [showSuccess, setShowSuccess] = useState(false);
  const [sellMargin, setSellMargin] = useState(null);

  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";
  const leverageSettings = useLeverageSettings(token);
  useEffect(() => {
    if (!limitGttEnabled && activeTab === "Limit Order") setActiveTab("Market Order");
  }, [limitGttEnabled, activeTab]);
  const { freeMargin, bonusWalletBalance, bonusUsagePercent, loading: freeMarginLoading } = useFreeMargin(token);
  const bonusInfo = { bonus_wallet_balance: bonusWalletBalance, bonus_usage_percent: bonusUsagePercent };
  const minFreeBlocked = isMinFreeMarginBlockedForNewTrade(freeMargin, settings, {
    loading: freeMarginLoading,
    opensNewExposure: true,
  });
  const instrumentToken = coin?.instrumentToken || (coin?.symbol ? `crypto:${coin.symbol}` : null);
  useLtpTokens(instrumentToken ? [instrumentToken] : []);

  useEffect(() => {
    const raw = typeof window !== "undefined" ? sessionStorage.getItem("sellCrypto") : null;
    if (!raw) {
      router.replace(liveMarketHref(readMarketReturnTab() || "crypto"));
      return;
    }
    try {
      const data = JSON.parse(raw);
      const c = data.coin;
      c.instrumentToken = c.instrumentToken || `crypto:${c.symbol}`;
      setCoin(c);
      storeMarketReturnTab(marketTabFromCoin(c));
    } catch {
      router.replace(liveMarketHref(readMarketReturnTab() || "crypto"));
    }
  }, [router]);

  const lotSize = resolveCryptoLotSize(coin);
  const ltp = instrumentToken ? getLtp(instrumentToken) : null;
  const spread = readSpreadDeviation(coin);
  const price = marketPriceWithSpread(ltp, spread, "SELL", settings);
  const priceNum = price != null && !isNaN(Number(price)) ? Number(price) : 0;
  const lotsNum = parseOptionLots(lotsStr);
  const qty = lotsNum * lotSize;
  const triggerPriceNum = Number(triggerPrice);
  const limitPriceNum = triggerPriceNum > 0 && Number.isFinite(triggerPriceNum) ? triggerPriceNum : 0;
  const isLimit = activeTab === "Limit Order";
  const orderPriceNum = isLimit ? limitPriceNum : priceNum;
  const turnover = lotsNum > 0 && orderPriceNum > 0 ? qty * orderPriceNum : 0;
  const market = coin?.market || "crypto";
  const segment = coin?.segment || tradeSegmentForMarket(market);
  const quoteCurrency = market === "forex" ? "" : "₹";
  const { charges: orderCharges } = useOrderCharges(turnover, "sell", { segment, token });
  const brokerage = orderCharges?.brokerage ?? 0;
  const { marginPortion, totalRequired, leverage } = computeOrderTotalRequired({
    turnover,
    settings: leverageSettings,
    segment,
    charges: brokerage,
  });

  const fetchSellMargin = useCallback(() => {
    if (!coin?.id || lotsNum <= 0 || orderPriceNum <= 0) {
      setSellMargin(null);
      return;
    }
    fetch(
      `${API_BASE}/api/user/market/buy-margin?` +
        new URLSearchParams({
          market,
          instrumentId: String(coin.id),
          lots: String(lotsNum),
          price: String(orderPriceNum),
          side: "sell",
        }),
      { headers: { Authorization: `Bearer ${token}` } }
    )
      .then((r) => safeJson(r, {}))
      .then((d) => setSellMargin(d.error ? null : d))
      .catch(() => setSellMargin(null));
  }, [coin?.id, lotsNum, orderPriceNum, token, market]);

  useEffect(() => {
    fetchSellMargin();
  }, [fetchSellMargin]);

  const displayLeverage = sellMargin?.leverage ?? leverage;
  const displayMarginPortion = sellMargin?.marginRequired ?? sellMargin?.margin ?? marginPortion;
  const displayTotalRequired = sellMargin?.totalRequired ?? totalRequired;
  const displayMainRequired = resolveOrderMainRequired(sellMargin, displayTotalRequired, bonusInfo);
  const displayBonusUsed = resolveOrderBonusUsed(sellMargin, displayTotalRequired, bonusInfo);

  const submit = async () => {
    if (isLimit && !limitGttEnabled) {
      setError("Limit, GTT and SL/TP orders are disabled for your account.");
      return;
    }
    if (!requirePremium()) return;
    const minCheck = checkMinFreeMarginToTrade(freeMargin, settings);
    if (!minCheck.ok) {
      setError(minCheck.error);
      return;
    }
    if (!isValidLotStep(lotsNum)) {
      setError(LOT_STEP_ERROR);
      return;
    }
    if (lotsNum <= 0) {
      setError("Enter valid lots");
      return;
    }
    if (isLimit) {
      if (!(limitPriceNum > 0)) {
        setError("Enter a valid trigger price");
        return;
      }
      if (priceNum > 0 && limitPriceNum <= priceNum) {
        setError(`Trigger must be higher than current ${bidLower} (${fmtUsd(priceNum)})`);
        return;
      }
    } else if (priceNum <= 0) {
      setError("Wait for live price");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(
        isLimit ? `${API_BASE}/api/user/market/gtt/sell-open` : `${API_BASE}/api/user/market/sell`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(
            isLimit
              ? {
                  market,
                  instrumentId: coin.id,
                  lots: lotsNum,
                  triggerPrice: limitPriceNum,
                }
              : {
                  market,
                  instrumentId: coin.id,
                  lots: lotsNum,
                  price: priceNum,
                }
          ),
        }
      );
      const data = await safeJson(res, {});
      if (!res.ok) {
        setError(data.error || (isLimit ? "Limit order failed" : "Sell failed"));
        return;
      }
      if (isLimit) dispatchWalletRefresh();
      sessionStorage.removeItem("sellCrypto");
      setShowSuccess(true);
      setTimeout(() => router.replace(isLimit ? "/dashboard/portfolio?tab=pending" : "/dashboard/portfolio"), 1800);
    } catch {
      setError("Network error");
    } finally {
      setSubmitting(false);
    }
  };

  if (!coin) return null;

  return (
    <div className={`${PAGE_BG} relative`}>

      <TradePageHeader
        title={coin.name}
        subtitle={coin.symbol}
        backHref={liveMarketHref(marketTabFromCoin(coin))}
        badge="Sell"
      />

      <div className={TRADE_SHELL}>
        <div className={TRADE_CARD}>
          <QuoteDepthRow
            ltp={ltp}
            spreadDeviation={spread}
            currency={quoteCurrency}
            change={instrumentToken ? getChange(instrumentToken) : null}
            changePct={instrumentToken ? getChangePct(instrumentToken) : null}
            variant="light"
          />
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
            <label className="block">
              <span className="text-xs font-semibold text-zinc-500 dark:text-muted-foreground uppercase tracking-wide">
                Trigger price <span className="text-red-500">*</span>
              </span>
              <input
                type="number"
                min={0}
                step="any"
                placeholder={`Must be above ${bidLower}`}
                value={triggerPrice}
                onChange={(e) => setTriggerPrice(e.target.value)}
                onWheel={(e) => e.target.blur()}
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-background px-3 py-2.5 text-sm text-foreground dark:border-border"
              />
              <p className="mt-1 text-[11px] text-zinc-400">
                Opens a short when {bidLower} rises to your trigger. Current {bidLower}: {quoteCurrency}{fmtUsd(priceNum)}
              </p>
            </label>
          )}

          <label className="block">
            <span className="text-xs font-semibold text-zinc-500 dark:text-muted-foreground">Lots (0.1 steps)</span>
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={lotsStr}
              onChange={(e) => {
                const val = e.target.value;
                if (isAllowedLotInput(val)) setLotsStr(val);
              }}
              onBlur={() => setLotsStr((prev) => formatOptionLots(prev))}
              className="mt-1 w-full rounded-lg border border-zinc-200 bg-background px-3 py-2.5 text-sm text-foreground dark:border-border"
            />
            <p className="mt-1 text-[11px] text-zinc-400 dark:text-muted-foreground">
              1 lot = {lotSize} · Qty = {fmtUsd(qty)} · Short
              {isLimit ? "" : ""} · {isLimit ? "Trigger" : "Price"}: {quoteCurrency}{fmtUsd(orderPriceNum)}
            </p>
          </label>
        </div>

        <OrderMarginSummary
          rows={[
            { label: "Margin required", value: displayMarginPortion },
            { label: "Exposure", value: turnover },
          ]}
          leverage={displayLeverage}
          brokerage={brokerage}
          totalMargin={displayTotalRequired}
          mainRequired={displayMainRequired}
          bonusUsed={displayBonusUsed}
          bonusUsagePercent={sellMargin?.bonus_usage_percent ?? bonusUsagePercent}
          bonusWalletBalance={sellMargin?.bonus_wallet_balance ?? bonusWalletBalance}
          freeMargin={freeMargin}
          currency={quoteCurrency}
        />
        <FreeMarginStrip freeMargin={freeMargin} currency={quoteCurrency || "₹"} />

        {error && <p className="text-sm text-red-600">{error}</p>}

        <MinFreeMarginNotice
          freeMargin={freeMargin}
          loading={freeMarginLoading}
          settings={settings}
        />
      </div>

      <TradeConfirmBar
        side="sell"
        label={isLimit ? `Slide to limit sell · ${coin.symbol}` : `Slide to sell · ${coin.symbol}`}
        loadingLabel="Placing order…"
        loading={submitting}
        success={showSuccess}
        requiredAmount={displayMainRequired}
        availableAmount={freeMargin}
        currency={quoteCurrency || "₹"}
        disabled={
          submitting ||
          showSuccess ||
          minFreeBlocked ||
          (!isLimit &&
            (priceNum <= 0 || !sellMargin || (freeMargin != null && displayMainRequired > freeMargin))) ||
          (isLimit && (!sellMargin || (freeMargin != null && displayMainRequired > freeMargin)))
        }
        onConfirm={submit}
      />
    </div>
  );
}

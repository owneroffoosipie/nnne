"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useLtp, useLtpTokens } from "@/hooks/useLtp";
import { safeJson } from "@/lib/safeJson";
import OrderMarginSummary, { FreeMarginStrip } from "@/components/OrderMarginSummary";
import { useFreeMargin } from "@/hooks/useFreeMargin";
import { useSubscription } from "@/context/SubscriptionContext";
import { dispatchWalletRefresh } from "@/lib/walletRefresh";
import { INPUT_CLASS, LABEL_CLASS, PAGE_BG, TRADE_CARD, TRADE_SHELL, TRADE_ALERT_ERROR, TRADE_ALERT_WARN, ORDER_TAB_ACTIVE, ORDER_TAB_INACTIVE, ORDER_TAB_WRAP } from "@/lib/tradeUi";
import { TradePageHeader, TradeOrderTabs } from "@/components/TradeOrderUi";
import TradeConfirmBar from "@/components/TradeConfirmBar";
import { useAppSettings, useIsLtpTradingMode } from "@/context/AppSettingsContext";
import { useLeverageSettings } from "@/hooks/useLeverageSettings";
import { checkNewTradeMarginRules, isNewTradeMarginBlocked } from "@/lib/minFreeMarginTrade";
import MinFreeMarginNotice from "@/components/MinFreeMarginNotice";
import { resolveCryptoLotSize } from "@/lib/marketLotSize";
import { computeOrderTotalRequired, resolveOrderBonusUsed, resolveOrderMainRequired } from "@/lib/leverageMargin";
import QuoteDepthRow from "@/components/QuoteDepthRow";
import { marketPriceWithSpread, readSpreadDeviation } from "@/lib/spreadQuote";
import { tradeSegmentForMarket } from "@/lib/tradeNavigation";
import { fetchMarketStatus, marketStatusBannerText } from "@/lib/marketStatusClient";
import { liveMarketHref, marketTabFromCoin, readMarketReturnTab, storeMarketReturnTab } from "@/lib/marketTab";
import {
  OPTION_LOT_STEP,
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

export default function CryptoBuyPage() {
  const router = useRouter();
  const settings = useAppSettings();
  const ltpMode = useIsLtpTradingMode();
  const askLower = ltpMode ? "LTP" : "ask";
  const { requirePremium, limitGttEnabled } = useSubscription();
  const { getLtp, getChange, getChangePct } = useLtp();
  const [coin, setCoin] = useState(null);
  const [lotsStr, setLotsStr] = useState("1");
  const [tradeMode, setTradeMode] = useState("lots");
  const [activeTab, setActiveTab] = useState(TABS[0]);
  const [triggerPrice, setTriggerPrice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [showSuccess, setShowSuccess] = useState(false);
  const [buyMargin, setBuyMargin] = useState(null);
  const [canOpenMarket, setCanOpenMarket] = useState(true);
  const [marketMessage, setMarketMessage] = useState("");

  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";
  const leverageSettings = useLeverageSettings(token);
  useEffect(() => {
    if (!limitGttEnabled && activeTab === "Limit Order") setActiveTab("Market Order");
  }, [limitGttEnabled, activeTab]);
  const { freeMargin, bonusWalletBalance, bonusUsagePercent, loading: freeMarginLoading } = useFreeMargin(token);
  const bonusInfo = { bonus_wallet_balance: bonusWalletBalance, bonus_usage_percent: bonusUsagePercent };
  const instrumentToken = coin?.instrumentToken || (coin?.symbol ? `crypto:${coin.symbol}` : null);
  useLtpTokens(instrumentToken ? [instrumentToken] : []);

  useEffect(() => {
    const raw = typeof window !== "undefined" ? sessionStorage.getItem("buyCrypto") : null;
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
  const price = marketPriceWithSpread(ltp, spread, "BUY", settings);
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

  useEffect(() => {
    if (!coin || market === "crypto") {
      setCanOpenMarket(true);
      setMarketMessage("");
      return;
    }
    let cancelled = false;
    fetchMarketStatus(segment, API_BASE, { instrumentId: coin.id }).then((d) => {
      if (cancelled) return;
      setCanOpenMarket(!!d.canOpen);
      setMarketMessage(marketStatusBannerText(d));
    });
    return () => { cancelled = true; };
  }, [coin?.id, market, segment]);

  const fetchMargin = useCallback(() => {
    if (!coin?.id || lotsNum <= 0 || orderPriceNum <= 0) {
      setBuyMargin(null);
      return;
    }
    fetch(
      `${API_BASE}/api/user/market/buy-margin?` +
        new URLSearchParams({
          market,
          instrumentId: String(coin.id),
          lots: String(lotsNum),
          price: String(orderPriceNum),
        }),
      { headers: { Authorization: `Bearer ${token}` } }
    )
      .then((r) => safeJson(r, {}))
      .then((d) => setBuyMargin(d))
      .catch(() => setBuyMargin(null));
  }, [coin?.id, lotsNum, orderPriceNum, token, market]);

  useEffect(() => {
    fetchMargin();
  }, [fetchMargin]);

  const charges = buyMargin?.charges ?? 0;
  const { marginPortion, totalRequired, leverage } = computeOrderTotalRequired({
    turnover,
    settings: leverageSettings,
    segment,
    charges,
  });
  const tradeMarginRequired = buyMargin?.marginRequired ?? buyMargin?.margin ?? marginPortion;
  const displayTotalRequired = buyMargin?.totalRequired ?? totalRequired;
  const displayMainRequired = resolveOrderMainRequired(buyMargin, displayTotalRequired, bonusInfo);
  const displayBonusUsed = resolveOrderBonusUsed(buyMargin, displayTotalRequired, bonusInfo);
  const minFreeBlocked = isNewTradeMarginBlocked({
    freeMargin,
    marginRequired: tradeMarginRequired,
    settings,
    loading: freeMarginLoading,
    opensNewExposure: true,
  });

  const submit = async () => {
    if (!canOpenMarket) {
      setError(marketMessage || "Market is closed for new trades.");
      return;
    }
    if (isLimit && !limitGttEnabled) {
      setError("Limit, GTT and SL/TP orders are disabled for your account.");
      return;
    }
    if (!requirePremium()) return;
    const minCheck = checkNewTradeMarginRules({
      freeMargin,
      marginRequired: tradeMarginRequired,
      settings,
      opensNewExposure: true,
    });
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
      if (priceNum > 0 && limitPriceNum >= priceNum) {
        setError(`Trigger must be lower than current ${askLower} (${fmtUsd(priceNum)})`);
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
        isLimit ? `${API_BASE}/api/user/market/gtt` : `${API_BASE}/api/user/market/buy`,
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
        setError(data.error || (isLimit ? "Limit order failed" : "Buy failed"));
        return;
      }
      if (isLimit) dispatchWalletRefresh();
      sessionStorage.removeItem("buyCrypto");
      setShowSuccess(true);
      setTimeout(() => router.replace(isLimit ? "/dashboard/portfolio?tab=pending" : "/dashboard/portfolio"), 1800);
    } catch {
      setError("Network error");
    } finally {
      setSubmitting(false);
    }
  };

  if (!coin) return null;

  const quoteCurrency = market === "forex" ? "" : "₹";

  return (
    <div className={`${PAGE_BG} relative`}>

      <TradePageHeader
        title={coin.name}
        subtitle={coin.symbol}
        backHref={liveMarketHref(marketTabFromCoin(coin))}
        badge="Buy"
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

        {!canOpenMarket && marketMessage && (
          <div className={TRADE_ALERT_WARN}>{marketMessage}</div>
        )}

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
                placeholder={`Must be below ${askLower}`}
                value={triggerPrice}
                onChange={(e) => setTriggerPrice(e.target.value)}
                onWheel={(e) => e.target.blur()}
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-background px-3 py-2.5 text-sm text-foreground dark:border-border"
              />
              <p className="mt-1 text-[11px] text-zinc-400">
                Executes when {askLower} falls to your trigger. Current {askLower}: {quoteCurrency}{fmtUsd(priceNum)}
              </p>
            </label>
          )}

          <div className="flex gap-2">
            {["lots", "qty"].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setTradeMode(m)}
                className={`flex-1 rounded-lg py-2 text-xs font-bold uppercase ${tradeMode === m ? "bg-primary text-white" : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"}`}
              >
                {m === "lots" ? "Lots" : "Quantity"}
              </button>
            ))}
          </div>

          {tradeMode === "lots" ? (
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
              <p className="mt-1 text-[11px] text-zinc-400 dark:text-muted-foreground">1 lot = {lotSize} base · Qty = {fmtUsd(qty)}</p>
            </label>
          ) : (
            <label className="block">
              <span className="text-xs font-semibold text-zinc-500 dark:text-muted-foreground">Quantity (base asset)</span>
              <input
                type="number"
                min="0"
                step="any"
                value={fmtUsd(qty)}
                readOnly
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm dark:border-border dark:bg-zinc-800/50"
              />
            </label>
          )}

          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            {isLimit ? "Trigger" : "Price"}: <strong>{quoteCurrency}{fmtUsd(orderPriceNum)}</strong> · Turnover: <strong>{quoteCurrency}{fmtUsd(turnover)}</strong>
          </p>
        </div>

        <OrderMarginSummary
          rows={[
            { label: "Margin required", value: buyMargin?.marginRequired ?? marginPortion },
            { label: "Exposure", value: turnover },
          ]}
          leverage={buyMargin?.leverage ?? leverage}
          brokerage={buyMargin?.brokerage ?? charges}
          totalMargin={displayTotalRequired}
          mainRequired={displayMainRequired}
          bonusUsed={displayBonusUsed}
          bonusUsagePercent={buyMargin?.bonus_usage_percent ?? bonusUsagePercent}
          bonusWalletBalance={buyMargin?.bonus_wallet_balance ?? bonusWalletBalance}
          freeMargin={freeMargin}
          currency={quoteCurrency}
        />
        <FreeMarginStrip freeMargin={freeMargin} currency={quoteCurrency || "₹"} />

        {error && <p className="text-sm text-red-600">{error}</p>}

        <MinFreeMarginNotice
          freeMargin={freeMargin}
          marginRequired={tradeMarginRequired}
          loading={freeMarginLoading}
          settings={settings}
        />
      </div>

      <TradeConfirmBar
        side="buy"
        label={isLimit ? `Slide to limit buy · ${coin.symbol}` : `Slide to buy · ${coin.symbol}`}
        loadingLabel="Placing order…"
        loading={submitting}
        success={showSuccess}
        requiredAmount={displayMainRequired}
        availableAmount={freeMargin}
        currency={quoteCurrency || "₹"}
        disabled={
          submitting ||
          showSuccess ||
          !canOpenMarket ||
          minFreeBlocked ||
          (!isLimit && priceNum <= 0) ||
          (isLimit && (!buyMargin || (freeMargin != null && displayMainRequired > freeMargin)))
        }
        onConfirm={submit}
      />
    </div>
  );
}

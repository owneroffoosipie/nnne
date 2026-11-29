"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useLtp, useLtpTokens } from "@/hooks/useLtp";
import { safeJson } from "@/lib/safeJson";
import OrderMarginSummary, { fmt } from "@/components/OrderMarginSummary";
import QuoteDepthRow from "@/components/QuoteDepthRow";
import { marketPriceWithSpread, readSpreadDeviation } from "@/lib/spreadQuote";
import { isUsStock, stockCurrency, stockSegment } from "@/lib/tradeNavigation";
import { fetchMarketStatus, marketStatusBannerText } from "@/lib/marketStatusClient";
import { liveMarketHref, marketTabFromInstrument, storeMarketReturnTab } from "@/lib/marketTab";
import { useAppSettings, useIsLtpTradingMode } from "@/context/AppSettingsContext";
import { useLeverageSettings } from "@/hooks/useLeverageSettings";
import { checkMinFreeMarginToTrade, isMinFreeMarginBlockedForNewTrade } from "@/lib/minFreeMarginTrade";
import MinFreeMarginNotice from "@/components/MinFreeMarginNotice";
import { computeOrderTotalRequired, resolveOrderBonusUsed, resolveOrderMainRequired } from "@/lib/leverageMargin";
import { computeOrderHoldingMargin } from "@/lib/holdingMargin";
import { useFreeMargin } from "@/hooks/useFreeMargin";
import { useOrderCharges } from "@/hooks/useOrderCharges";
import { useSubscription } from "@/context/SubscriptionContext";
import { dispatchWalletRefresh } from "@/lib/walletRefresh";
import { TradePageHeader, TradeOrderTabs, TradeQtyStepper } from "@/components/TradeOrderUi";
import TradeConfirmBar from "@/components/TradeConfirmBar";
import {
  INPUT_CLASS,
  LABEL_CLASS,
  PAGE_BG,
  TRADE_ALERT_ERROR,
  TRADE_ALERT_WARN,
  TRADE_CARD,
  TRADE_SHELL,
} from "@/lib/tradeUi";


const API_BASE = "";
const TABS = ["Market Order", "Limit Order"];

export default function BuyStockPage() {
  const router = useRouter();
  const settings = useAppSettings();
  const ltpMode = useIsLtpTradingMode();
  const askLabel = ltpMode ? "LTP" : "Ask";
  const askLower = ltpMode ? "LTP" : "ask";
  const { limitGttEnabled } = useSubscription();
  const { getLtp } = useLtp();
  const [instrument, setInstrument] = useState(null);
  const [qtyStr, setQtyStr] = useState("1");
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
  const minFreeBlocked = isMinFreeMarginBlockedForNewTrade(freeMargin, settings, {
    loading: freeMarginLoading,
    opensNewExposure: true,
  });

  useLtpTokens(instrument?.instrument_token ? [instrument.instrument_token] : []);

  useEffect(() => {
    const raw = typeof window !== "undefined" ? sessionStorage.getItem("buyStock") : null;
    if (!raw) {
      router.replace("/dashboard/watchlist");
      return;
    }
    try {
      const data = JSON.parse(raw);
      const inst = data.instrument;
      storeMarketReturnTab(marketTabFromInstrument(inst));

      const applyInstrument = (resolved) => {
        if (resolved?.id) setInstrument(resolved);
        else setInstrument(inst);
      };

      if (inst?.id) {
        applyInstrument(inst);
        return;
      }

      const token = inst?.instrument_token || inst?.instrumentToken;
      if (!token) {
        applyInstrument(inst);
        return;
      }

      const listUrl = isUsStock(inst) ? "/api/us-stocks-instruments" : "/api/instruments";
      fetch(listUrl)
        .then((r) => safeJson(r, {}))
        .then((d) => {
          const list = d.instruments || [];
          const tok = String(token).trim();
          const found = list.find((row) => {
            const rowTok = String(row.instrument_token || row.instrumentToken || "").trim();
            return rowTok === tok;
          });
          if (!found) {
            applyInstrument(inst);
            return;
          }
          if (isUsStock(inst)) {
            applyInstrument({
              id: found.id,
              name: found.name || inst.name,
              instrument_token: found.instrumentToken || found.instrument_token || tok,
              spreadDeviation: found.spreadDeviation ?? inst.spreadDeviation ?? 0,
              minQty: Math.max(1, Number(found.minLots ?? found.min_lots) || 1),
              segment: "us_stocks",
              market: "us_stocks",
              currency: "₹",
            });
          } else {
            applyInstrument({
              id: found.id,
              name: found.name || inst.name,
              instrument_token: found.instrument_token || tok,
              spreadDeviation: found.spreadDeviation ?? found.spread_deviation ?? inst.spreadDeviation ?? 0,
              minQty: Math.max(1, Number(found.min_qty ?? found.minQty) || 1),
            });
          }
        })
        .catch(() => applyInstrument(inst));
    } catch {
      router.replace("/dashboard/watchlist");
    }
  }, [router]);

  const tok = instrument?.instrument_token;
  const ltpRaw = tok ? getLtp(tok) : null;
  const spread = readSpreadDeviation(instrument);
  const ltpVal = marketPriceWithSpread(ltpRaw, spread, "BUY", settings);
  const priceNum = ltpVal != null && !isNaN(Number(ltpVal)) ? Number(ltpVal) : 0;
  const qtyNum = parseInt(qtyStr, 10) || 0;
  const triggerPriceNum = Number(triggerPrice);
  const limitPriceNum = triggerPriceNum > 0 && Number.isFinite(triggerPriceNum) ? triggerPriceNum : 0;
  const isLimit = activeTab === "Limit Order";
  const orderPriceNum = isLimit ? limitPriceNum : priceNum;
  const turnover = qtyNum > 0 && orderPriceNum > 0 ? qtyNum * orderPriceNum : 0;
  const segment = stockSegment(instrument);
  const currency = stockCurrency(instrument);
  const { charges: orderCharges } = useOrderCharges(turnover, "buy", { segment, token });
  const brokerage = orderCharges?.brokerage ?? 0;
  const { leverage, marginPortion, totalRequired } = computeOrderTotalRequired({
    turnover,
    settings: leverageSettings,
    segment,
    charges: brokerage,
  });
  const holdingMargin = computeOrderHoldingMargin({
    turnover,
    settings: leverageSettings,
    segment,
    side: "BUY",
  });

  const minQty = Math.max(1, Number(instrument?.minQty ?? instrument?.min_qty) || 1);
  const stockMarket = isUsStock(instrument) ? "us_stocks" : "stocks";

  useEffect(() => {
    if (!instrument?.id) {
      setCanOpenMarket(true);
      setMarketMessage("");
      return;
    }
    const segment = isUsStock(instrument) ? "us_stocks" : "equity";
    let cancelled = false;
    fetchMarketStatus(segment, API_BASE, isUsStock(instrument) ? { instrumentId: instrument.id } : undefined).then((d) => {
      if (cancelled) return;
      setCanOpenMarket(!!d.canOpen);
      setMarketMessage(marketStatusBannerText(d));
    });
    return () => { cancelled = true; };
  }, [instrument?.id, instrument?.segment, instrument?.market]);

  const fetchBuyMargin = useCallback(() => {
    if (!instrument?.id || qtyNum <= 0 || orderPriceNum <= 0) {
      setBuyMargin(null);
      return;
    }
    fetch(
      `${API_BASE}/api/user/market/buy-margin?` +
        new URLSearchParams({
          market: stockMarket,
          instrumentId: String(instrument.id),
          lots: String(qtyNum),
          price: String(orderPriceNum),
        }),
      { headers: { Authorization: `Bearer ${token}` } }
    )
      .then((r) => safeJson(r, {}))
      .then((d) => setBuyMargin(d.error ? null : d))
      .catch(() => setBuyMargin(null));
  }, [instrument?.id, qtyNum, orderPriceNum, token, stockMarket]);

  useEffect(() => {
    fetchBuyMargin();
  }, [fetchBuyMargin]);

  const displayLeverage = buyMargin?.leverage ?? leverage;
  const displayMarginPortion = buyMargin?.marginRequired ?? buyMargin?.margin ?? marginPortion;
  const displayTotalRequired = buyMargin?.totalRequired ?? totalRequired;
  const displayMainRequired = resolveOrderMainRequired(buyMargin, displayTotalRequired, bonusInfo);
  const displayBonusUsed = resolveOrderBonusUsed(buyMargin, displayTotalRequired, bonusInfo);
  const displayBrokerage = buyMargin?.brokerage ?? brokerage;

  const handleBuy = async () => {
    if (!canOpenMarket) {
      setError(marketMessage || "Market is closed for new trades.");
      return;
    }
    if (isLimit && !limitGttEnabled) {
      setError("Limit, GTT and SL/TP orders are disabled for your account.");
      return;
    }
    if (!instrument) return;
    if (!instrument.id) {
      setError("Instrument not found. Please open it again from Markets or Watchlist.");
      return;
    }
    const minCheck = checkMinFreeMarginToTrade(freeMargin, settings);
    if (!minCheck.ok) {
      setError(minCheck.error);
      return;
    }
    if (qtyNum < minQty) {
      setError(`Minimum buy quantity is ${minQty} shares`);
      return;
    }
    if (isLimit) {
      if (!(limitPriceNum > 0)) {
        setError("Enter a valid trigger price");
        return;
      }
      if (priceNum > 0 && limitPriceNum >= priceNum) {
        setError(`Trigger must be lower than current ${askLower} (${currency}${fmt(priceNum)})`);
        return;
      }
    } else if (priceNum <= 0) {
      setError(`${askLabel} price not available. Please try again when market is open.`);
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      let res;
      if (isLimit) {
        res = await fetch(`${API_BASE}/api/user/market/gtt`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            market: stockMarket,
            instrumentId: Number(instrument.id),
            lots: qtyNum,
            triggerPrice: limitPriceNum,
          }),
        });
      } else {
        const body = isUsStock(instrument)
          ? { usStockInstrumentId: Number(instrument.id), quantity: qtyNum, price: priceNum }
          : { instrumentId: Number(instrument.id), quantity: qtyNum, price: priceNum };
        res = await fetch(`${API_BASE}/api/user/stocks/buy`, {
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
      sessionStorage.removeItem("buyStock");
      setShowSuccess(true);
      setTimeout(() => router.replace("/dashboard/portfolio"), 1800);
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

  const displayAsk = ltpVal != null ? fmt(ltpVal) : "—";
  const usingAsk = ltpVal != null && ltpVal > 0;

  return (
    <div className={`${PAGE_BG} relative`}>

      <TradePageHeader
        title={instrument.name}
        subtitle={`${isUsStock(instrument) ? "US Equity" : "NSE / BSE"} · Min qty ${minQty}`}
        backHref={liveMarketHref(marketTabFromInstrument(instrument))}
        badge="Buy"
      />

      <div className={TRADE_SHELL}>
        <div className={TRADE_CARD}>
          <QuoteDepthRow
            ltp={ltpRaw}
            spreadDeviation={spread}
            currency={currency}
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

        <div className={`${TRADE_CARD} space-y-3.5`}>
          {isLimit && (
            <div>
              <label className={LABEL_CLASS}>
                Trigger price <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min={0}
                step="0.05"
                placeholder={`Must be below ${askLower}`}
                value={triggerPrice}
                onChange={(e) => setTriggerPrice(e.target.value)}
                onWheel={(e) => e.target.blur()}
                className={INPUT_CLASS}
              />
              <p className="mt-1 text-[11px] font-medium text-zinc-400">
                Executes when {askLower} ≤ trigger · Now {currency}{displayAsk}
              </p>
            </div>
          )}

          <TradeQtyStepper
            label="Quantity"
            required
            value={qtyStr}
            inputMode="numeric"
            hint={`Minimum ${minQty} share${minQty !== 1 ? "s" : ""}`}
            onChange={(e) => setQtyStr(e.target.value.replace(/\D/g, ""))}
            onDecrement={() => {
              const n = Math.max(minQty, (parseInt(qtyStr, 10) || minQty) - 1);
              setQtyStr(String(n));
            }}
            onIncrement={() => {
              const n = (parseInt(qtyStr, 10) || 0) + 1;
              setQtyStr(String(Math.max(minQty, n)));
            }}
          />

          <OrderMarginSummary
            rows={[
              {
                label: "Exposure",
                value: `${qtyNum} × ${currency}${isLimit ? (limitPriceNum > 0 ? fmt(limitPriceNum) : "—") : displayAsk} = ${currency}${fmt(turnover)}`,
              },
              { label: "Margin required", value: displayMarginPortion },
              ...(Number(displayLeverage) > 1
                ? [{ label: "Leverage note", value: `${currency}${fmt(turnover)} ÷ ${displayLeverage}x` }]
                : []),
            ]}
            leverage={displayLeverage}
            brokerage={displayBrokerage}
            otherTaxes={0}
            totalMargin={displayTotalRequired}
            mainRequired={displayMainRequired}
            bonusUsed={displayBonusUsed}
            bonusUsagePercent={buyMargin?.bonus_usage_percent ?? bonusUsagePercent}
            bonusWalletBalance={buyMargin?.bonus_wallet_balance ?? bonusWalletBalance}
            freeMargin={freeMargin}
            freeMarginLoading={freeMarginLoading}
            holdingMargin={holdingMargin}
          />

          {error && <div className={TRADE_ALERT_ERROR}>{error}</div>}

          <MinFreeMarginNotice
            freeMargin={freeMargin}
            loading={freeMarginLoading}
            settings={settings}
          />
        </div>
      </div>

      <TradeConfirmBar
        side="buy"
        label={isLimit ? "Slide to place limit buy" : "Slide to buy"}
        loadingLabel="Placing order…"
        loading={submitting}
        success={showSuccess}
        requiredAmount={displayMainRequired}
        availableAmount={freeMargin}
        currency={currency}
        disabled={
          submitting ||
          showSuccess ||
          !canOpenMarket ||
          minFreeBlocked ||
          (!isLimit && priceNum <= 0) ||
          (isLimit && (!buyMargin || (freeMargin != null && displayMainRequired > freeMargin)))
        }
        onConfirm={handleBuy}
      />
    </div>
  );
}

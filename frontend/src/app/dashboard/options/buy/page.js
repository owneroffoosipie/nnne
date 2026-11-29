"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { useLtp, useLtpTokens } from "@/hooks/useLtp";
import { safeJson } from "@/lib/safeJson";
import { marketSegmentForInstrument } from "@/lib/marketSegment";
import { fetchMarketStatus } from "@/lib/marketStatusClient";
import OrderMarginSummary, { fmt, FreeMarginStrip } from "@/components/OrderMarginSummary";
import { useOrderCharges } from "@/hooks/useOrderCharges";
import { useFreeMargin } from "@/hooks/useFreeMargin";
import { useSubscription } from "@/context/SubscriptionContext";
import { dispatchWalletRefresh } from "@/lib/walletRefresh";
import {
  INPUT_CLASS,
  LABEL_CLASS,
  PAGE_BG,
  TRADE_ALERT_ERROR,
  TRADE_ALERT_WARN,
  TRADE_CARD,
  TRADE_SHELL,
} from "@/lib/tradeUi";
import { TradePageHeader, TradeOrderTabs } from "@/components/TradeOrderUi";
import TradeConfirmBar from "@/components/TradeConfirmBar";
import { useAppSettings, useIsLtpTradingMode } from "@/context/AppSettingsContext";
import { useLeverageSettings } from "@/hooks/useLeverageSettings";
import {
  checkNewTradeMarginRules,
  isNewTradeMarginBlocked,
} from "@/lib/minFreeMarginTrade";
import MinFreeMarginNotice from "@/components/MinFreeMarginNotice";
import { resolveTradingSegment, computeOrderTotalRequired, resolveOrderBonusUsed, resolveOrderMainRequired } from "@/lib/leverageMargin";
import { computeOrderHoldingMargin } from "@/lib/holdingMargin";
import QuoteDepthRow from "@/components/QuoteDepthRow";
import {
  marketPriceWithSpread,
  resolveQuoteSpread,
} from "@/lib/spreadQuote";
import { liveMarketHref, marketTabFromOptionInstrument, readMarketReturnTab } from "@/lib/marketTab";
import {
  OPTION_LOT_STEP,
  parseOptionLots,
  formatOptionLots,
  snapToLotStep,
  isValidLotStep,
  isAllowedLotInput,
  isAllowedQtyInput,
  parseIntegerQty,
  lotsToIntegerQty,
  integerQtyToLots,
  LOT_STEP_ERROR,
  QTY_INTEGER_ERROR,
  resolveInstrumentLotSize,
  resolveMinOpenLots,
} from "@/lib/optionLots";
import { fetchOptionHedgeCheck } from "@/lib/optionHedge";


const API_BASE = "";
const TABS = ["Market Order", "Limit Order"];

export default function BuyOptionPage() {
  const router = useRouter();
  const settings = useAppSettings();
  const ltpMode = useIsLtpTradingMode();
  const askLabel = ltpMode ? "LTP" : "Ask";
  const askLower = ltpMode ? "LTP" : "ask";
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";
  const leverageSettings = useLeverageSettings(token);
  const { canTrade, requirePremium, openUpgrade, limitGttEnabled } = useSubscription();
  const { getLtp, getBid, getAsk, getMarketPrice } = useLtp();
  const [option, setOption] = useState(null);
  const [instrument, setInstrument] = useState(null);
  const [activeTab, setActiveTab] = useState(TABS[0]);
  const [lotsStr, setLotsStr] = useState("1");
  const [tradeMode, setTradeMode] = useState("lots");
  const [qtyStr, setQtyStr] = useState("");
  const [triggerPrice, setTriggerPrice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [hedgeWarning, setHedgeWarning] = useState("");
  const [instrumentLoading, setInstrumentLoading] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [marketOpen, setMarketOpen] = useState(true);
  const [marketMessage, setMarketMessage] = useState("");
  const [shortPosition, setShortPosition] = useState(null);
  const [buyMargin, setBuyMargin] = useState(null);
  const [buyMarginLoading, setBuyMarginLoading] = useState(false);
  const buyMarginLoadedRef = useRef(false);
  const [gttBuyMargin, setGttBuyMargin] = useState(null);
  const [gttBuyMarginLoading, setGttBuyMarginLoading] = useState(false);

  useEffect(() => {
    if (!limitGttEnabled && activeTab === "Limit Order") setActiveTab("Market Order");
  }, [limitGttEnabled, activeTab]);
  const { freeMargin, bonusWalletBalance, bonusUsagePercent, loading: freeMarginLoading } = useFreeMargin(token);
  const bonusInfo = { bonus_wallet_balance: bonusWalletBalance, bonus_usage_percent: bonusUsagePercent };

  useLtpTokens(option?.instrumentToken ? [option.instrumentToken] : []);

  useEffect(() => {
    if (instrument) {
      const optType = option?.type || option?.optionType || "CE";
      const ls = Math.round(Number(resolveInstrumentLotSize(instrument, optType))) || 1;
      setQtyStr(String(ls));
    }
  }, [instrument, option?.type, option?.optionType]);

  useEffect(() => {
    if (!instrument) return;
    let segment = marketSegmentForInstrument(instrument);
    if (segment === "equity" && String(option?.instrumentType || "").toLowerCase() === "mcx") {
      segment = "mcx";
    }
    let cancelled = false;
    fetchMarketStatus(segment, API_BASE).then((d) => {
      if (cancelled) return;
      setMarketOpen(!!d?.canOpen);
      setMarketMessage(d?.message || "");
    });
    return () => { cancelled = true; };
  }, [instrument, option?.instrumentType]);

  useEffect(() => {
    if (!canTrade) openUpgrade();
  }, [canTrade, openUpgrade]);

  useEffect(() => {
    if (!option?.instrumentToken || !token) return;
    fetch(`${API_BASE}/api/user/positions`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => safeJson(r, {}))
      .then((d) => {
        const pos = (d.positions || []).find(
          (p) =>
            String(p.instrumentToken) === String(option.instrumentToken) &&
            p.side === "SELL"
        );
        setShortPosition(pos || null);
      })
      .catch(() => setShortPosition(null));
  }, [option?.instrumentToken, token]);

  useEffect(() => {
    const raw = typeof window !== "undefined" ? sessionStorage.getItem("buyOption") : null;
    if (!raw) {
      router.replace("/dashboard/watchlist");
      return;
    }
    try {
      const data = JSON.parse(raw);
      setOption(data.option);
      const inst = data.instrument;
      if (inst?.lot_size != null || inst?.lotSize != null || inst?.optionLotSize != null || inst?.futureLotSize != null) {
        setInstrument(inst);
      } else if (inst?.id || data.option?.optionInstrumentId) {
        const id = inst?.id || data.option?.optionInstrumentId;
        setInstrumentLoading(true);
        fetch(`${API_BASE}/api/option-instruments`)
          .then((r) => safeJson(r, {}))
          .then((d) => {
            const found = d.instruments?.find((i) => String(i.id) === String(id));
            if (found) setInstrument(found);
          })
          .catch(() => {})
          .finally(() => setInstrumentLoading(false));
      }
    } catch {
      router.replace("/dashboard/watchlist");
    }
  }, [router]);

  useEffect(() => {
    setError("");
  }, [activeTab]);

  useEffect(() => {
    const ot = String(option?.type || option?.optionType || "").toUpperCase();
    const oid = instrument?.id;
    const sid = option?.strikeId;
    if (!token || !oid || !sid || (ot !== "CE" && ot !== "PE")) {
      setHedgeWarning("");
      return;
    }
    let cancelled = false;
    fetchOptionHedgeCheck({
      token,
      optionInstrumentId: oid,
      strikeId: sid,
      optionType: ot,
    }).then((r) => {
      if (!cancelled) setHedgeWarning(r.blocked ? r.message || "" : "");
    });
    return () => {
      cancelled = true;
    };
  }, [token, instrument?.id, option?.strikeId, option?.type, option?.optionType]);

  const optionType = option?.type || option?.optionType || "CE";
  const lotSize = Math.round(Number(resolveInstrumentLotSize(instrument, optionType))) || 1;
  const minLots = resolveMinOpenLots(instrument?.min_lots ?? instrument?.minLots);
  const tok = option?.instrumentToken;
  const ltpRaw = tok ? getLtp(tok) : null;
  const spread = resolveQuoteSpread({ ltp: ltpRaw, instrument, option, appSettings: settings });
  const ltpVal = marketPriceWithSpread(ltpRaw, spread, "BUY", settings);
  const priceNum = ltpVal != null && !isNaN(Number(ltpVal)) ? Number(ltpVal) : 0;
  const lotsParsed = parseOptionLots(lotsStr);
  const lotsNum =
    lotsStr.trim() === "" || Number.isNaN(lotsParsed) ? 0 : lotsParsed;
  const shortLots = Number(shortPosition?.lots) || 0;
  const exitLots = lotsNum > 0 ? Math.min(lotsNum, shortLots) : 0;
  const openLots = Math.max(0, lotsNum - exitLots);
  const exitPnl =
    exitLots > 0 && shortPosition && priceNum > 0
      ? (Number(shortPosition.avgPrice) - priceNum) * exitLots * lotSize
      : null;
  const turnover = openLots > 0 ? openLots * lotSize * priceNum : 0;
  const segment = resolveTradingSegment({ instrument, optionType });
  const isIndexSpot = optionType === "IDX";
  const isFuture = optionType === "FUT" || isIndexSpot || !!(instrument?.is_future ?? instrument?.isFuture);
  const contractLabel = isIndexSpot ? "Index" : isFuture ? "Future" : "Option";
  const exchangeLabel =
    instrument?.exchange ||
    (instrument?.is_mcx ?? instrument?.isMcx ? "MCX" : "NFO");

  const fetchBuyMargin = useCallback(() => {
    if (!instrument?.id || openLots <= 0 || priceNum <= 0) {
      setBuyMargin(null);
      buyMarginLoadedRef.current = false;
      setBuyMarginLoading(false);
      return;
    }
    if (!buyMarginLoadedRef.current) setBuyMarginLoading(true);
    fetch(
      `${API_BASE}/api/option-instruments/${instrument.id}/buy-margin?` +
        new URLSearchParams({
          lots: String(openLots),
          price: String(priceNum),
          optionType,
        }),
      { headers: token ? { Authorization: `Bearer ${token}` } : {} }
    )
      .then((r) => safeJson(r, {}))
      .then((d) => {
        if (d.error) setBuyMargin(null);
        else {
          setBuyMargin(d);
          buyMarginLoadedRef.current = true;
        }
      })
      .catch(() => setBuyMargin(null))
      .finally(() => setBuyMarginLoading(false));
  }, [instrument?.id, openLots, priceNum, optionType, token]);

  useEffect(() => {
    fetchBuyMargin();
  }, [fetchBuyMargin]);

  const { charges: marketCharges, loading: marketChargesLoading } = useOrderCharges(turnover, "buy", {
    segment,
    token,
  });
  const marketMarginCalc = computeOrderTotalRequired({
    turnover,
    settings: leverageSettings,
    segment,
    charges: buyMargin?.totalRequired != null
      ? (buyMargin.totalRequired - (buyMargin.margin ?? 0))
      : (marketCharges?.total ?? 0),
    instrument,
  });
  const marketExposure = buyMargin?.turnover ?? turnover;
  const marketLeverage = buyMargin?.leverage ?? marketMarginCalc.leverage;
  const marketMarginPortion = buyMargin?.margin ?? marketMarginCalc.marginPortion;
  const marketTotalMargin = buyMargin?.totalRequired ?? marketMarginCalc.totalRequired;
  const marketMainRequired = resolveOrderMainRequired(buyMargin, marketTotalMargin, bonusInfo);
  const marketBonusUsed = resolveOrderBonusUsed(buyMargin, marketTotalMargin, bonusInfo);
  const marketBrokerage = buyMargin?.brokerage ?? marketCharges?.brokerage ?? 0;
  const marketOtherTaxes = buyMargin?.otherTaxes ?? marketCharges?.otherTaxes ?? 0;
  const marketMarginLoading = buyMarginLoading && openLots > 0 && !buyMargin;
  const marketHoldingMargin = computeOrderHoldingMargin({
    turnover: marketExposure,
    settings: leverageSettings,
    segment,
    side: "BUY",
    instrument,
  });

  const normalizeLotsBlur = () => {
    setLotsStr((prev) => {
      const formatted = formatOptionLots(prev || OPTION_LOT_STEP);
      setQtyStr(String(lotsToIntegerQty(formatted, lotSize)));
      return formatted;
    });
  };

  const normalizeQtyBlur = () => {
    setQtyStr((prev) => {
      const q = parseIntegerQty(prev) || lotSize;
      const formatted = String(q);
      setLotsStr(formatOptionLots(integerQtyToLots(q, lotSize)));
      return formatted;
    });
  };

  const handleBuy = async () => {
    if (!option || !instrument) return;
    if (!requirePremium()) return;
    if (openLots > 0) {
      const minCheck = checkNewTradeMarginRules({
        freeMargin,
        marginRequired: marketMarginPortion,
        settings,
        opensNewExposure: true,
      });
      if (!minCheck.ok) {
        setError(minCheck.error);
        return;
      }
    }
    if (!isValidLotStep(lotsNum)) {
      setError(LOT_STEP_ERROR);
      return;
    }
    if (openLots > 0 && openLots < minLots) {
      setError(`Minimum buy quantity is ${minLots} lots`);
      return;
    }
    if (lotsNum <= 0) {
      setError("Enter a valid quantity or lots");
      return;
    }
    if (priceNum <= 0) {
      setError(`${askLabel} price not available. Please try again when market is open.`);
      return;
    }
    const optionType = option.type ?? option.optionType;
    const isNonStrike = optionType === "FUT" || optionType === "IDX";
    if (!option.instrumentToken || !option.displayName || !instrument?.id || !optionType) {
      setError("Instrument data is incomplete. Remove from watchlist and add again from Markets.");
      return;
    }
    if (!isNonStrike && (option.strikeId == null || option.strikePrice == null)) {
      setError("Strike data missing for this option. Re-add it from the option chain.");
      return;
    }
    if (optionType === "CE" || optionType === "PE") {
      const hedge = await fetchOptionHedgeCheck({
        token,
        optionInstrumentId: instrument.id,
        strikeId: option.strikeId,
        optionType,
      });
      if (hedge.blocked) {
        setHedgeWarning(hedge.message || "");
        setError(hedge.message || "Opposite-side trade blocked by no-hedging rule.");
        return;
      }
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/user/options/buy`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          instrumentToken: option.instrumentToken,
          displayName: option.displayName,
          optionInstrumentId: instrument.id,
          strikeId: option.strikeId,
          strikePrice: option.strikePrice,
          optionType,
          lots: lotsNum,
          price: priceNum,
        }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        if (data.code === "PREMIUM_REQUIRED") openUpgrade();
        else setError(data.error || "Failed to place order");
        return;
      }
      sessionStorage.removeItem("buyOption");
      setShowSuccess(true);
      setTimeout(() => router.replace("/dashboard/portfolio"), 1800);
    } catch {
      setError("Network error");
    } finally {
      setSubmitting(false);
    }
  };

  const triggerPriceNum = triggerPrice !== "" && !isNaN(Number(triggerPrice)) ? Number(triggerPrice) : 0;
  const gttTurnover = lotsNum > 0 ? lotsNum * lotSize * triggerPriceNum : 0;

  const fetchGttBuyMargin = useCallback(() => {
    if (activeTab !== "Limit Order" || !instrument?.id || lotsNum <= 0 || triggerPriceNum <= 0) {
      setGttBuyMargin(null);
      setGttBuyMarginLoading(false);
      return;
    }
    setGttBuyMarginLoading(true);
    fetch(
      `${API_BASE}/api/option-instruments/${instrument.id}/buy-margin?` +
        new URLSearchParams({
          lots: String(lotsNum),
          price: String(triggerPriceNum),
          optionType,
        }),
      { headers: token ? { Authorization: `Bearer ${token}` } : {} }
    )
      .then((r) => safeJson(r, {}))
      .then((d) => setGttBuyMargin(d.error ? null : d))
      .catch(() => setGttBuyMargin(null))
      .finally(() => setGttBuyMarginLoading(false));
  }, [activeTab, instrument?.id, lotsNum, triggerPriceNum, optionType, token]);

  useEffect(() => {
    fetchGttBuyMargin();
  }, [fetchGttBuyMargin]);

  const { charges: gttCharges, loading: gttChargesLoading } = useOrderCharges(gttTurnover, "buy", {
    segment,
    token,
  });
  const gttMarginCalc = computeOrderTotalRequired({
    turnover: gttTurnover,
    settings: leverageSettings,
    segment,
    charges: gttCharges?.total ?? 0,
    instrument,
  });
  const gttTotalMargin = gttBuyMargin?.totalRequired ?? gttMarginCalc.totalRequired;
  const gttMainRequired = resolveOrderMainRequired(gttBuyMargin, gttTotalMargin, bonusInfo);
  const gttBonusUsed = resolveOrderBonusUsed(gttBuyMargin, gttTotalMargin, bonusInfo);
  const gttDisplayLeverage = gttBuyMargin?.leverage ?? gttMarginCalc.leverage;
  const gttDisplayMarginPortion = gttBuyMargin?.margin ?? gttMarginCalc.marginPortion;
  const minFreeBlockedForOpen = isNewTradeMarginBlocked({
    freeMargin,
    marginRequired: marketMarginPortion,
    settings,
    loading: freeMarginLoading,
    opensNewExposure: openLots > 0,
  });
  const minFreeBlockedForLimit = isNewTradeMarginBlocked({
    freeMargin,
    marginRequired: gttDisplayMarginPortion,
    settings,
    loading: freeMarginLoading,
    opensNewExposure: lotsNum > 0,
  });
  const gttHoldingMargin = computeOrderHoldingMargin({
    turnover: gttTurnover,
    settings: leverageSettings,
    segment,
    side: "BUY",
    instrument,
  });

  const handleGttBuy = async () => {
    if (!option || !instrument) return;
    if (lotsNum > 0) {
      const minCheck = checkNewTradeMarginRules({
        freeMargin,
        marginRequired: gttDisplayMarginPortion,
        settings,
        opensNewExposure: true,
      });
      if (!minCheck.ok) {
        setError(minCheck.error);
        return;
      }
    }
    if (!limitGttEnabled) {
      setError("Limit, GTT and SL/TP orders are disabled for your account.");
      return;
    }
    if (!isValidLotStep(lotsNum)) {
      setError(LOT_STEP_ERROR);
      return;
    }
    if (openLots > 0 && openLots < minLots) {
      setError(`Minimum buy quantity is ${minLots} lots`);
      return;
    }
    if (lotsNum <= 0) {
      setError("Enter a valid quantity or lots");
      return;
    }
    if (triggerPriceNum <= 0) {
      setError("Enter a valid trigger price");
      return;
    }
    if (priceNum > 0 && triggerPriceNum >= priceNum) {
      setError(`Trigger price must be lower than current ${askLower} price for buy limit orders`);
      return;
    }
    const optionType = option.type ?? option.optionType;
    const isNonStrike = optionType === "FUT" || optionType === "IDX";
    if (!option.instrumentToken || !option.displayName || !instrument?.id || !optionType) {
      setError("Instrument data is incomplete. Remove from watchlist and add again from Markets.");
      return;
    }
    if (!isNonStrike && (option.strikeId == null || option.strikePrice == null)) {
      setError("Strike data missing for this option. Re-add it from the option chain.");
      return;
    }
    if (optionType === "CE" || optionType === "PE") {
      const hedge = await fetchOptionHedgeCheck({
        token,
        optionInstrumentId: instrument.id,
        strikeId: option.strikeId,
        optionType,
      });
      if (hedge.blocked) {
        setHedgeWarning(hedge.message || "");
        setError(hedge.message || "Opposite-side trade blocked by no-hedging rule.");
        return;
      }
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/user/options/gtt`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          instrumentToken: option.instrumentToken,
          displayName: option.displayName,
          optionInstrumentId: instrument.id,
          strikeId: option.strikeId,
          strikePrice: option.strikePrice,
          optionType,
          lots: lotsNum,
          triggerPrice: triggerPriceNum,
        }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        setError(data.error || "Failed to place limit order");
        return;
      }
      dispatchWalletRefresh();
      sessionStorage.removeItem("buyOption");
      setShowSuccess(true);
      setTimeout(() => router.replace("/dashboard/portfolio"), 1800);
    } catch {
      setError("Network error");
    } finally {
      setSubmitting(false);
    }
  };

  if (!option) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const displayAsk = ltpVal != null ? fmt(ltpVal) : "—";
  const displayBid = marketPriceWithSpread(ltpRaw, spread, "SELL", settings) != null ? fmt(marketPriceWithSpread(ltpRaw, spread, "SELL", settings)) : "—";
  const displayLtp = ltpRaw != null ? fmt(ltpRaw) : "—";
  const usingAsk = ltpVal != null && ltpVal > 0;

  return (
    <div className={`${PAGE_BG} relative`}>

      <TradePageHeader
        title={option.displayName}
        subtitle={`${exchangeLabel} · ${contractLabel} · Lot ${lotSize} · Min ${minLots}`}
        backHref={liveMarketHref(instrument ? marketTabFromOptionInstrument(instrument) : readMarketReturnTab())}
        badge="Buy"
      />

      <div className={TRADE_SHELL}>
        <div className={TRADE_CARD}>
          <QuoteDepthRow ltp={ltpRaw} spreadDeviation={spread} currency="₹" variant="light" />
        </div>

        <TradeOrderTabs
          tabs={TABS.filter((tab) => tab !== "Limit Order" || limitGttEnabled)}
          activeTab={activeTab}
          onChange={setActiveTab}
        />

        {activeTab === "Market Order" && (
        <div className={`${TRADE_CARD} space-y-3.5`}>
            <div className="flex w-fit items-center gap-1 rounded-xl bg-white p-1 ring-1 ring-zinc-100 dark:bg-zinc-900 dark:ring-zinc-800">
              <button
                type="button"
                onClick={() => setTradeMode("lots")}
                className={`rounded-lg px-3 py-1.5 text-[12px] font-bold transition-colors ${
                  tradeMode === "lots" ? "bg-primary text-primary-foreground" : "text-zinc-500 hover:text-zinc-800"
                }`}
              >
                Lots
              </button>
              <button
                type="button"
                onClick={() => setTradeMode("qty")}
                className={`rounded-lg px-3 py-1.5 text-[12px] font-bold transition-colors ${
                  tradeMode === "qty" ? "bg-primary text-primary-foreground" : "text-zinc-500 hover:text-zinc-800"
                }`}
              >
                Quantity
              </button>
            </div>

            <div>
              <label className={LABEL_CLASS}>
                {tradeMode === "lots" ? "Number of lots" : "Quantity (shares)"} <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={tradeMode === "lots" ? lotsStr : qtyStr}
                onChange={(e) => {
                  const val = e.target.value;
                  if (tradeMode === "lots") {
                    if (!isAllowedLotInput(val)) return;
                    setLotsStr(val);
                    const parsed = parseOptionLots(val);
                    if (parsed > 0) setQtyStr(String(lotsToIntegerQty(parsed, lotSize)));
                    else setQtyStr("");
                  } else {
                    if (!isAllowedQtyInput(val)) return;
                    setQtyStr(val);
                    const parsed = parseIntegerQty(val);
                    if (parsed > 0) setLotsStr(formatOptionLots(integerQtyToLots(parsed, lotSize)));
                    else setLotsStr("");
                  }
                }}
                onBlur={tradeMode === "lots" ? normalizeLotsBlur : normalizeQtyBlur}
                onWheel={(e) => e.target.blur()}
                className={INPUT_CLASS}
              />
              {tradeMode === "qty" && lotsNum > 0 && (
                <p className="mt-1.5 text-[11px] font-medium text-zinc-400">≈ {lotsNum.toFixed(4)} lots</p>
              )}
              {tradeMode === "lots" && lotsNum > 0 && (
                <p className="mt-1.5 text-[11px] font-medium text-zinc-400">≈ {qtyStr} shares</p>
              )}
            </div>
            <p className="text-xs text-zinc-500">
              Market order executes at {askLower} price{usingAsk ? "" : " (waiting for LTP when market is open)"}.
              {shortLots > 0 ? ` You hold ${shortLots} lot(s) short.` : ""}
            </p>

            {exitLots > 0 && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
                <p className="font-semibold text-emerald-900">
                  Covering {exitLots} lot(s) of your short position
                </p>
                {exitPnl != null && (
                  <p className={`mt-1 tabular-nums ${exitPnl >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                    Est. P&amp;L: {exitPnl >= 0 ? "+" : ""}₹{fmt(exitPnl)}
                  </p>
                )}
                {openLots > 0 && (
                  <p className="mt-1 text-xs text-emerald-800">
                    Remaining {openLots} lot(s) will open a new long position.
                  </p>
                )}
              </div>
            )}

            {openLots > 0 ? (
              <>
                {marketLeverage > 1 && marketExposure > 0 && (
                  <p className="text-xs text-zinc-500 leading-relaxed">
                    Contract value ₹{fmt(marketExposure)} ÷ {marketLeverage}x leverage = margin ₹{fmt(marketMarginPortion)}
                  </p>
                )}
                <OrderMarginSummary
                  loading={marketMarginLoading || marketChargesLoading}
                  freeMargin={freeMargin}
                  freeMarginLoading={freeMarginLoading}
                  rows={[
                    {
                      label: isIndexSpot ? "Index exposure" : isFuture ? "Contract exposure" : "New long exposure",
                      value: `${openLots} × ${lotSize} × ${displayAsk} = ₹${fmt(marketExposure)}`,
                    },
                    { label: "Margin required", value: marketMarginPortion },
                  ]}
                  leverage={marketLeverage}
                  brokerage={marketBrokerage}
                  otherTaxes={marketOtherTaxes}
                  totalMargin={marketTotalMargin}
                  mainRequired={marketMainRequired}
                  bonusUsed={marketBonusUsed}
                  bonusUsagePercent={buyMargin?.bonus_usage_percent ?? bonusUsagePercent}
                  bonusWalletBalance={buyMargin?.bonus_wallet_balance ?? bonusWalletBalance}
                  holdingMargin={marketHoldingMargin}
                />
              </>
            ) : exitLots > 0 ? (
              <>
                <FreeMarginStrip freeMargin={freeMargin} loading={freeMarginLoading} />
                <div className="rounded-lg bg-zinc-50 p-3 text-sm text-zinc-600">
                  No new buy margin — this order fully covers your short position.
                </div>
              </>
            ) : null}

            {!marketOpen && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
                {marketMessage || "Market is closed. Trading is disabled outside market hours."}
              </div>
            )}

            {hedgeWarning ? <div className={TRADE_ALERT_WARN}>{hedgeWarning}</div> : null}
            {error ? <div className={TRADE_ALERT_ERROR}>{error}</div> : null}

            <MinFreeMarginNotice
              freeMargin={freeMargin}
              marginRequired={marketMarginPortion}
              loading={freeMarginLoading}
              settings={settings}
              opensNewExposure={openLots > 0}
            />
          </div>
        )}

        {activeTab === "Limit Order" && (
        <div className={`${TRADE_CARD} space-y-3.5`}>
            <div>
              <label className={LABEL_CLASS}>
                Trigger price <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min={0}
                step="0.05"
                placeholder="e.g. 45.50"
                value={triggerPrice}
                onChange={(e) => setTriggerPrice(e.target.value)}
                onWheel={(e) => e.target.blur()}
                className={INPUT_CLASS}
              />
            </div>
            <div className="flex items-center justify-between mb-3 bg-zinc-100 p-0.5 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setTradeMode("lots")}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                  tradeMode === "lots" ? "bg-white text-zinc-800 shadow-sm" : "text-zinc-500 hover:text-zinc-800"
                }`}
              >
                Lots
              </button>
              <button
                type="button"
                onClick={() => setTradeMode("qty")}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                  tradeMode === "qty" ? "bg-white text-zinc-800 shadow-sm" : "text-zinc-500 hover:text-zinc-800"
                }`}
              >
                Quantity
              </button>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                {tradeMode === "lots" ? "Number of lots" : "Quantity (shares)"} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={tradeMode === "lots" ? lotsStr : qtyStr}
                onChange={(e) => {
                  const val = e.target.value;
                  if (tradeMode === "lots") {
                    if (!isAllowedLotInput(val)) return;
                    setLotsStr(val);
                    const parsed = parseOptionLots(val);
                    if (parsed > 0) setQtyStr(String(lotsToIntegerQty(parsed, lotSize)));
                    else setQtyStr("");
                  } else {
                    if (!isAllowedQtyInput(val)) return;
                    setQtyStr(val);
                    const parsed = parseIntegerQty(val);
                    if (parsed > 0) setLotsStr(formatOptionLots(integerQtyToLots(parsed, lotSize)));
                    else setLotsStr("");
                  }
                }}
                onBlur={tradeMode === "lots" ? normalizeLotsBlur : normalizeQtyBlur}
                onWheel={(e) => e.target.blur()}
                className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/15"
              />
              {tradeMode === "qty" && lotsNum > 0 && (
                <p className="text-[11px] text-zinc-500 mt-1 font-medium">≈ {lotsNum.toFixed(4)} lots</p>
              )}
              {tradeMode === "lots" && lotsNum > 0 && (
                <p className="text-[11px] text-zinc-500 mt-1 font-medium">≈ {qtyStr} shares</p>
              )}
            </div>
            <p className="text-xs text-zinc-500">Limit order buy executes when {askLower} falls to your trigger price. Trigger must be lower than current {askLower} ({displayAsk}).</p>

            {gttDisplayLeverage > 1 && gttTurnover > 0 && (
              <p className="text-xs text-zinc-500 leading-relaxed">
                Contract value ₹{fmt(gttTurnover)} ÷ {gttDisplayLeverage}x leverage = margin ₹{fmt(gttDisplayMarginPortion)}
              </p>
            )}
            <OrderMarginSummary
              loading={gttChargesLoading || gttBuyMarginLoading}
              freeMargin={freeMargin}
              freeMarginLoading={freeMarginLoading}
              rows={[
                {
                  label: isIndexSpot ? "Index exposure" : isFuture ? "Contract exposure" : "Exposure",
                  value: `${lotsNum > 0 ? lotsNum : "—"} × ${lotSize} × ${triggerPriceNum > 0 ? fmt(triggerPriceNum) : "—"} = ₹${fmt(gttTurnover)}`,
                },
                { label: "Margin required", value: gttDisplayMarginPortion },
              ]}
              leverage={gttDisplayLeverage}
              brokerage={gttBuyMargin?.brokerage ?? gttCharges?.brokerage ?? 0}
              otherTaxes={gttBuyMargin?.otherTaxes ?? gttCharges?.otherTaxes ?? 0}
              totalMargin={gttTotalMargin}
              mainRequired={gttMainRequired}
              bonusUsed={gttBonusUsed}
              bonusUsagePercent={gttBuyMargin?.bonus_usage_percent ?? bonusUsagePercent}
              bonusWalletBalance={gttBuyMargin?.bonus_wallet_balance ?? bonusWalletBalance}
              holdingMargin={gttHoldingMargin}
            />

            {!marketOpen && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
                {marketMessage || "Market is closed. Trading is disabled outside market hours."}
              </div>
            )}

            {priceNum > 0 && triggerPriceNum >= priceNum && triggerPriceNum > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
                Trigger price must be lower than current {askLower} ({displayAsk}) for buy limit orders.
              </div>
            )}

            {hedgeWarning ? (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
                {hedgeWarning}
              </div>
            ) : null}

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
                {error}
              </div>
            )}

            <MinFreeMarginNotice
              freeMargin={freeMargin}
              marginRequired={gttDisplayMarginPortion}
              loading={freeMarginLoading}
              settings={settings}
              opensNewExposure={lotsNum > 0}
            />
          </div>
        )}
      </div>

      {activeTab === "Market Order" ? (
        <TradeConfirmBar
          side="buy"
          label={
            instrumentLoading
              ? "Loading…"
              : exitLots > 0 && openLots === 0
                ? "Slide to cover short"
                : "Slide to buy"
          }
          loadingLabel="Placing order…"
          loading={submitting || instrumentLoading}
          success={showSuccess}
          requiredAmount={marketMainRequired}
          availableAmount={freeMargin}
          disabled={
            submitting ||
            showSuccess ||
            instrumentLoading ||
            !instrument ||
            priceNum <= 0 ||
            !marketOpen ||
            minFreeBlockedForOpen ||
            !!hedgeWarning
          }
          onConfirm={handleBuy}
        />
      ) : (
        <TradeConfirmBar
          side="buy"
          label="Slide to place limit buy"
          loadingLabel="Placing limit order…"
          loading={submitting || instrumentLoading}
          success={showSuccess}
          requiredAmount={gttMainRequired}
          availableAmount={freeMargin}
          disabled={
            submitting ||
            showSuccess ||
            instrumentLoading ||
            !instrument ||
            minFreeBlockedForLimit ||
            triggerPriceNum <= 0 ||
            !marketOpen ||
            gttBuyMarginLoading ||
            !gttBuyMargin ||
            !!hedgeWarning ||
            (freeMargin != null && gttMainRequired > freeMargin) ||
            (priceNum > 0 && triggerPriceNum >= priceNum)
          }
          onConfirm={handleGttBuy}
        />
      )}
    </div>
  );
}

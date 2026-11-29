"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useLtp, useLtpTokens } from "@/hooks/useLtp";
import { safeJson } from "@/lib/safeJson";
import { marketSegmentForInstrument } from "@/lib/marketSegment";
import { fetchMarketStatus } from "@/lib/marketStatusClient";
import { marketPriceWithSpread, resolveQuoteSpread } from "@/lib/spreadQuote";
import { liveMarketHref, marketTabFromOptionInstrument, readMarketReturnTab } from "@/lib/marketTab";
import OrderMarginSummary, { fmt, FreeMarginStrip } from "@/components/OrderMarginSummary";
import { resolveShortOptionType, resolveOrderBonusUsed, resolveOrderMainRequired } from "@/lib/leverageMargin";
import { useSubscription } from "@/context/SubscriptionContext";
import { dispatchWalletRefresh } from "@/lib/walletRefresh";
import { INPUT_CLASS, LABEL_CLASS, PAGE_BG, TRADE_CARD, TRADE_SHELL, TRADE_ALERT_ERROR, TRADE_ALERT_WARN, ORDER_TAB_ACTIVE, ORDER_TAB_INACTIVE, ORDER_TAB_WRAP } from "@/lib/tradeUi";
import { TradePageHeader, TradeOrderTabs } from "@/components/TradeOrderUi";
import TradeConfirmBar from "@/components/TradeConfirmBar";
import { useShowLtpUi, useAppSettings, useIsLtpTradingMode } from "@/context/AppSettingsContext";
import { checkMinFreeMarginToTrade, isMinFreeMarginBlockedForNewTrade } from "@/lib/minFreeMarginTrade";
import MinFreeMarginNotice from "@/components/MinFreeMarginNotice";
import { useFreeMargin } from "@/hooks/useFreeMargin";
import {
  OPTION_LOT_STEP,
  parseOptionLots,
  formatOptionLots,
  isPositiveOptionLots,
  isValidLotStep,
  isAllowedLotInput,
  LOT_STEP_ERROR,
  resolveInstrumentLotSize,
  resolveMinOpenLots,
} from "@/lib/optionLots";
import { fetchOptionHedgeCheck } from "@/lib/optionHedge";


const API_BASE = "";
const TABS = ["Market Order", "Limit Order"];

export default function SellOptionPage() {
  const router = useRouter();
  const { canTrade, requirePremium, openUpgrade, limitGttEnabled } = useSubscription();
  const { getLtp, getBid, getAsk, getMarketPrice } = useLtp();
  const [option, setOption] = useState(null);
  const [instrument, setInstrument] = useState(null);
  const [lotsStr, setLotsStr] = useState("1");
  const [activeTab, setActiveTab] = useState(TABS[0]);
  const [triggerPrice, setTriggerPrice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [hedgeWarning, setHedgeWarning] = useState("");
  const [instrumentLoading, setInstrumentLoading] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [marketOpen, setMarketOpen] = useState(true);
  const [marketMessage, setMarketMessage] = useState("");
  const [sellMargin, setSellMargin] = useState(null);
  const [marginLoading, setMarginLoading] = useState(false);
  const [longPosition, setLongPosition] = useState(null);
  const marginLoadedRef = useRef(false);

  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";
  const { freeMargin, bonusWalletBalance, bonusUsagePercent, loading: freeMarginLoading } = useFreeMargin(token);
  const bonusInfo = { bonus_wallet_balance: bonusWalletBalance, bonus_usage_percent: bonusUsagePercent };
  const showLtp = useShowLtpUi();
  const ltpMode = useIsLtpTradingMode();
  const appSettings = useAppSettings();
  const bidLabel = ltpMode ? "LTP" : "Bid";
  const askLabel = ltpMode ? "LTP" : "Ask";
  const bidLower = ltpMode ? "LTP" : "bid";

  useLtpTokens(option?.instrumentToken ? [option.instrumentToken] : []);

  const sellOptionType = resolveShortOptionType(option?.type || option?.optionType, instrument);
  const isFutureShort = sellOptionType === "FUT";
  const allowOptionSellLimit = isFutureShort && limitGttEnabled;
  const visibleTabs = allowOptionSellLimit ? TABS : ["Market Order"];

  useEffect(() => {
    if (!allowOptionSellLimit && activeTab === "Limit Order") setActiveTab("Market Order");
  }, [allowOptionSellLimit, activeTab]);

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

  const lotSize = Math.round(Number(resolveInstrumentLotSize(instrument, sellOptionType))) || 1;
  const minOpenLots = resolveMinOpenLots(instrument?.min_lots ?? instrument?.minLots);
  const tok = option?.instrumentToken;
  const ltpRaw = tok ? getLtp(tok) : null;
  const spread = resolveQuoteSpread({ ltp: ltpRaw, instrument, option, appSettings });
  const ltpVal = marketPriceWithSpread(ltpRaw, spread, "SELL", appSettings);
  const priceNum = ltpVal != null && !isNaN(Number(ltpVal)) ? Number(ltpVal) : 0;
  const lotsNum = parseOptionLots(lotsStr);
  const triggerPriceNum = Number(triggerPrice);
  const limitPriceNum = triggerPriceNum > 0 && Number.isFinite(triggerPriceNum) ? triggerPriceNum : 0;
  const isLimit = activeTab === "Limit Order";
  const orderPriceNum = isLimit ? limitPriceNum : priceNum;

  const longLots = Number(longPosition?.lots) || 0;
  // Limit tab opens a short only; long exits use SL/TP from portfolio
  const exitLots = isLimit ? 0 : lotsNum > 0 ? Math.min(lotsNum, longLots) : 0;
  const openLots = isLimit ? Math.max(0, lotsNum) : Math.max(0, lotsNum - exitLots);
  const minFreeBlockedForOpen = isMinFreeMarginBlockedForNewTrade(freeMargin, appSettings, {
    loading: freeMarginLoading,
    opensNewExposure: openLots > 0,
  });
  const exchangeLabel =
    instrument?.exchange ||
    (instrument?.is_mcx ?? instrument?.isMcx ? "MCX" : "NFO");
  const exitPnl =
    exitLots > 0 && longPosition && priceNum > 0
      ? (priceNum - Number(longPosition.avgPrice)) * exitLots * lotSize
      : null;

  const normalizeLotsBlur = useCallback(() => {
    setLotsStr((prev) => {
      const n = parseOptionLots(prev);
      if (n <= 0) return formatOptionLots(OPTION_LOT_STEP);
      return formatOptionLots(n);
    });
  }, []);

  const fetchSellMargin = useCallback(() => {
    if (!instrument?.id || openLots <= 0 || orderPriceNum <= 0) {
      setSellMargin(null);
      marginLoadedRef.current = false;
      setMarginLoading(false);
      return;
    }
    if (!marginLoadedRef.current) setMarginLoading(true);
    fetch(
      `${API_BASE}/api/option-instruments/${instrument.id}/sell-margin?` +
        new URLSearchParams({
          lots: String(openLots),
          price: String(orderPriceNum),
          optionType: sellOptionType,
        }),
      { headers: token ? { Authorization: `Bearer ${token}` } : {} }
    )
      .then((r) => safeJson(r, {}))
      .then((d) => {
        if (d.error) setSellMargin(null);
        else {
          setSellMargin(d);
          marginLoadedRef.current = true;
        }
      })
      .catch(() => setSellMargin(null))
      .finally(() => setMarginLoading(false));
  }, [instrument, openLots, orderPriceNum, sellOptionType, token]);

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
            (p.side === "BUY" || !p.side)
        );
        setLongPosition(pos || null);
      })
      .catch(() => setLongPosition(null));
  }, [option?.instrumentToken, token]);

  useEffect(() => {
    const raw = typeof window !== "undefined" ? sessionStorage.getItem("sellOption") : null;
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
    const timer = setTimeout(() => fetchSellMargin(), 400);
    return () => clearTimeout(timer);
  }, [fetchSellMargin]);

  const totalRequired = openLots > 0 ? (sellMargin?.totalRequired ?? 0) : 0;
  const mainRequired = openLots > 0 ? resolveOrderMainRequired(sellMargin, totalRequired, bonusInfo) : 0;
  const bonusUsed = openLots > 0 ? resolveOrderBonusUsed(sellMargin, totalRequired, bonusInfo) : 0;
  const canSubmit =
    !!instrument &&
    lotsNum > 0 &&
    marketOpen &&
    !instrumentLoading &&
    !submitting &&
    (isLimit
      ? limitPriceNum > 0 && (openLots === 0 || (sellMargin != null && !marginLoading))
      : priceNum > 0 && (openLots === 0 || (sellMargin != null && !marginLoading)));

  const handleSell = async () => {
    if (isLimit && !limitGttEnabled) {
      setError("Limit, GTT and SL/TP orders are disabled for your account.");
      return;
    }
    if (!option || !instrument) return;
    if (!requirePremium()) return;
    if (!isValidLotStep(lotsNum)) {
      setError(LOT_STEP_ERROR);
      return;
    }
    if (isLimit) {
      if (!(limitPriceNum > 0)) {
        setError("Enter a valid trigger price");
        return;
      }
      if (priceNum > 0 && limitPriceNum <= priceNum) {
        setError(`Trigger must be higher than current ${bidLower} (${fmt(priceNum)})`);
        return;
      }
      if (openLots <= 0) {
        setError("Enter lots to open a short on limit");
        return;
      }
    } else if (priceNum <= 0) {
      setError(`${bidLabel} price not available. Please try again when market is open.`);
      return;
    }
    if (openLots > 0 && sellMargin == null) {
      setError("Margin calculation not available. Please try again.");
      return;
    }
    if (openLots > 0) {
      const minCheck = checkMinFreeMarginToTrade(freeMargin, appSettings);
      if (!minCheck.ok) {
        setError(minCheck.error);
        return;
      }
    }
    if (openLots > 0 && openLots < minOpenLots) {
      setError(`Minimum sell quantity is ${minOpenLots} lots`);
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
      const res = await fetch(
        isLimit ? `${API_BASE}/api/user/options/gtt/sell-open` : `${API_BASE}/api/user/options/sell`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(
            isLimit
              ? {
                  instrumentToken: option.instrumentToken,
                  displayName: option.displayName,
                  optionInstrumentId: instrument.id,
                  strikeId: option.strikeId,
                  strikePrice: option.strikePrice,
                  optionType,
                  lots: lotsNum,
                  triggerPrice: limitPriceNum,
                }
              : {
                  instrumentToken: option.instrumentToken,
                  displayName: option.displayName,
                  optionInstrumentId: instrument.id,
                  strikeId: option.strikeId,
                  strikePrice: option.strikePrice,
                  optionType,
                  lots: lotsNum,
                  openLots,
                  price: priceNum,
                }
          ),
        }
      );
      const data = await safeJson(res, {});
      if (!res.ok) {
        if (data.code === "PREMIUM_REQUIRED") openUpgrade();
        else setError(data.error || (isLimit ? "Failed to place limit sell" : "Failed to place sell order"));
        return;
      }
      if (isLimit) dispatchWalletRefresh();
      sessionStorage.removeItem("sellOption");
      setShowSuccess(true);
      setTimeout(() => router.replace(isLimit ? "/dashboard/portfolio?tab=pending" : "/dashboard/portfolio"), 1800);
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

  const displayBid = ltpVal != null ? fmt(ltpVal) : "—";
  const displayAsk = marketPriceWithSpread(ltpRaw, spread, "BUY", appSettings) != null ? fmt(marketPriceWithSpread(ltpRaw, spread, "BUY", appSettings)) : "—";
  const displayLtp = ltpRaw != null ? fmt(ltpRaw) : "—";
  const usingBid = ltpVal != null && ltpVal > 0;

  return (
    <div className={`${PAGE_BG} relative`}>

      <TradePageHeader
        title={option.displayName}
        subtitle={`${exchangeLabel} · ${isFutureShort ? "Future" : "Option"} · Lot ${lotSize}${longLots > 0 ? ` · Hold ${longLots}` : ""}`}
        backHref={liveMarketHref(instrument ? marketTabFromOptionInstrument(instrument) : readMarketReturnTab())}
        badge="Sell"
      />

      <div className={TRADE_SHELL}>
        <div className={TRADE_CARD}>
          <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-zinc-400">
            {ltpMode ? "LTP" : usingBid || !showLtp ? "Bid" : "LTP"}
          </p>
          <p className="mt-1 text-[28px] font-bold tabular-nums tracking-[-0.04em] text-[#0B1220]">
            {ltpMode ? displayLtp : usingBid || !showLtp ? displayBid : displayLtp}
          </p>
        </div>

        <TradeOrderTabs
          tabs={visibleTabs}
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
                Trigger price <span className="text-rose-500">*</span>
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
                Opens a short when {bidLower} rises to your trigger. Current {bidLower}: ₹{displayBid}
              </p>
              {longLots > 0 && (
                <p className="mt-1 text-[11px] text-amber-600">
                  Limit sell opens a short only. To exit longs on limit, set SL/TP from Portfolio.
                </p>
              )}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">
              Number of lots <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={lotsStr}
              onChange={(e) => {
                const val = e.target.value;
                if (isAllowedLotInput(val)) setLotsStr(val);
              }}
              onBlur={normalizeLotsBlur}
              onWheel={(e) => e.target.blur()}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/15"
            />
          </div>
          <p className="text-xs text-zinc-500">
            {isLimit
              ? `Limit sell opens a short when ${bidLower} reaches your trigger.`
              : `Market order executes at ${bidLower} price${usingBid ? "" : " (waiting for LTP when market is open)"}.`}
          </p>

          {exitLots > 0 && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
              <p className="font-semibold text-emerald-900">
                Exiting {exitLots} lot(s) of your long position
              </p>
              {exitPnl != null && (
                <p className={`mt-1 tabular-nums ${exitPnl >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                  Est. P&amp;L: {exitPnl >= 0 ? "+" : ""}₹{fmt(exitPnl)}
                </p>
              )}
              {openLots > 0 && (
                <p className="mt-1 text-xs text-emerald-800">
                  Remaining {openLots} lot(s) will open a new short position.
                </p>
              )}
            </div>
          )}

          {openLots > 0 && marginLoading && !sellMargin ? (
            <OrderMarginSummary loading loadingText="Calculating margin…" freeMargin={freeMargin} freeMarginLoading={freeMarginLoading} />
          ) : openLots > 0 && sellMargin ? (
            <>
              {sellMargin.marginMode === "fixed_per_lot" && sellMargin.perLotFixed != null ? (
                <p className="text-xs text-zinc-500 mb-2 leading-relaxed">
                  New short — fixed margin per lot: ₹{fmt(sellMargin.perLotFixed)} × {sellMargin.lots ?? openLots} lot(s) = ₹{fmt(sellMargin.grossMargin)}
                </p>
              ) : sellMargin.price != null ? (
                <p className="text-xs text-zinc-500 mb-2 leading-relaxed">
                  New short — exposure: {sellMargin.lots ?? openLots} × {sellMargin.lotSize ?? lotSize} × ₹{fmt(sellMargin.price)} = ₹{fmt(sellMargin.grossMargin)}
                  {sellMargin.leverage > 1 && (
                    <> · ₹{fmt(sellMargin.grossMargin)} ÷ {sellMargin.leverage}x = margin ₹{fmt(sellMargin.margin)}</>
                  )}
                </p>
              ) : null}
              <OrderMarginSummary
                rows={[
                  {
                    label: isFutureShort ? "Margin blocked (leveraged)" : "Margin blocked (new short)",
                    value: sellMargin.margin,
                  },
                ]}
                leverage={sellMargin.marginMode === "fixed_per_lot" ? undefined : sellMargin.leverage}
                brokerage={sellMargin.brokerage ?? 0}
                otherTaxes={sellMargin.otherTaxes ?? 0}
                totalMargin={totalRequired}
                mainRequired={mainRequired}
                bonusUsed={bonusUsed}
                bonusUsagePercent={sellMargin?.bonus_usage_percent ?? bonusUsagePercent}
                bonusWalletBalance={sellMargin?.bonus_wallet_balance ?? bonusWalletBalance}
                freeMargin={freeMargin}
                freeMarginLoading={freeMarginLoading}
              />
              <p className="mt-2 text-[10px] text-zinc-400 leading-relaxed">
                Full margin is blocked now. On exit, margin is released and P&amp;L is settled to your wallet.
              </p>
            </>
          ) : exitLots > 0 && openLots === 0 ? (
            <>
              <FreeMarginStrip freeMargin={freeMargin} loading={freeMarginLoading} />
              <div className="rounded-lg bg-zinc-50 p-3 text-sm text-zinc-600">
                No new short margin — this order fully exits your long position.
              </div>
            </>
          ) : openLots > 0 ? (
            <div className="rounded-lg bg-zinc-50 p-3 text-sm text-zinc-500">
              {priceNum <= 0
                ? `${bidLabel} price not available. Please try when market is open.`
                : "Margin calculation unavailable."}
            </div>
          ) : null}

          {!marketOpen && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
              {marketMessage || "Market is closed. Trading is disabled outside market hours."}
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
            loading={freeMarginLoading}
            settings={appSettings}
            opensNewExposure={openLots > 0}
          />
        </div>
      </div>

      <TradeConfirmBar
        side="sell"
        label={
          instrumentLoading
            ? "Loading…"
            : isLimit
              ? "Slide to place limit sell"
              : exitLots > 0 && openLots === 0
                ? "Slide to exit"
                : "Slide to sell"
        }
        loadingLabel="Placing order…"
        loading={submitting || instrumentLoading}
        success={showSuccess}
        requiredAmount={mainRequired}
        availableAmount={freeMargin}
        disabled={showSuccess || !canSubmit || (openLots > 0 && minFreeBlockedForOpen) || !!hedgeWarning}
        onConfirm={handleSell}
      />
    </div>
  );
}

"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  Check,
  Target,
  X,
  Minus,
  Plus,
  Loader2,
  BarChart3,
  Bell,
  List,
} from "lucide-react";
import AddToWatchlistButton from "@/components/AddToWatchlistButton";
import { marketPriceWithSpread, isStrikeOption, resolveQuoteSpread, syntheticQuote } from "@/lib/spreadQuote";
import { useAppSettings, useIsLtpTradingMode } from "@/context/AppSettingsContext";
import { fmt, fmtPct, fmtQuote } from "@/lib/formatQuote";
import { safeJson } from "@/lib/safeJson";
import { useLtpToken, useLtpTokens, fetchAndHydrateOhlc } from "@/hooks/useLtp";
import { useSubscription } from "@/context/SubscriptionContext";
import { dispatchWalletRefresh } from "@/lib/walletRefresh";
import {
  OPTION_LOT_STEP,
  parseOptionLots,
  formatOptionLots,
  lotsWithinMax,
  isValidLotStep,
  isAllowedLotInput,
  LOT_STEP_ERROR,
} from "@/lib/optionLots";
import { marketTabFromOptionSheet, storeMarketReturnTab } from "@/lib/marketTab";
import { fetchOptionHedgeCheck } from "@/lib/optionHedge";
import TradeBottomSheet from "@/components/TradeBottomSheet";
import RemoveFromWatchlistButton from "@/components/RemoveFromWatchlistButton";
import {
  SheetHeader,
  SheetScaffold,
  SheetPriceBlock,
  SheetOhlcRow,
  SheetActionRow,
  SheetActionButton,
  SheetBuySellRow,
  SheetPrimaryButton,
  SheetLinkButton,
  SheetTextLink,
} from "@/components/TradeSheetUi";

const API_BASE = "";

function playSuccessSound() {
  if (typeof window === "undefined") return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const playTone = (freq, start, duration) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      osc.type = "sine";
      gain.gain.setValueAtTime(0.15, start);
      gain.gain.exponentialRampToValueAtTime(0.01, start + duration);
      osc.start(start);
      osc.stop(start + duration);
    };
    playTone(523.25, 0, 0.15);
    playTone(659.25, 0.15, 0.2);
  } catch {}
}

export { fmt, fmtPct, fmtQuote } from "@/lib/formatQuote";
export { default as QuoteDepthRow } from "@/components/QuoteDepthRow";
export { SheetPriceBlock, SheetOhlcRow } from "@/components/TradeSheetUi";

export default function OptionBottomSheet({
  option,
  onClose,
  instrument,
  marketTab,
  fromWatchlist = false,
  fromOptionChain = false,
  watchlistId = null,
  onRemoved,
  buyPosition = null,
}) {
  const router = useRouter();
  const { requirePremium, limitGttEnabled } = useSubscription();
  const appSettings = useAppSettings();
  const ltpMode = useIsLtpTradingMode();
  const bidLabel = ltpMode ? "LTP" : "Bid";
  const bidLower = ltpMode ? "LTP" : "bid";
  const isIndex = option?.instrumentType === "index";
  const isMcx = option?.instrumentType === "mcx";
  const isStock = option?.instrumentType === "stock";
  const isEquity = isStock;
  const isMcxUnderlying =
    isMcx && option?.strikeId == null && !isStrikeOption(option);
  const isNfoIndexUnderlying =
    isIndex && option?.strikeId == null && !isStrikeOption(option);
  const sheetToken = option?.instrumentToken ?? option?.instrument_token;
  const liveQuote = useLtpToken(sheetToken);
  useLtpTokens(sheetToken ? [sheetToken] : []);
  const [mounted, setMounted] = useState(false);
  const [showGttPopup, setShowGttPopup] = useState(false);
  const [gttTriggerPrice, setGttTriggerPrice] = useState("");
  const [gttStopLossPrice, setGttStopLossPrice] = useState("");
  const [gttLotsStr, setGttLotsStr] = useState("1");
  const [gttSubmitting, setGttSubmitting] = useState(false);
  const [gttError, setGttError] = useState("");
  const [showGttSuccess, setShowGttSuccess] = useState(false);
  const [stockInstrument, setStockInstrument] = useState(null);
  const [stockQty, setStockQty] = useState("1");
  const [stockSubmitting, setStockSubmitting] = useState(false);
  const [stockError, setStockError] = useState("");
  const [showStockTrade, setShowStockTrade] = useState(null);
  const [hedgeWarning, setHedgeWarning] = useState("");
  const [hedgeChecking, setHedgeChecking] = useState(false);
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (sheetToken) fetchAndHydrateOhlc([String(sheetToken)]);
  }, [sheetToken]);
  useEffect(() => {
    if (!limitGttEnabled) setShowGttPopup(false);
  }, [limitGttEnabled]);

  useEffect(() => {
    const ot = String(option?.type ?? option?.optionType ?? "").toUpperCase();
    const oid = option?.optionInstrumentId ?? instrument?.id;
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
  }, [token, option?.optionInstrumentId, option?.strikeId, option?.type, option?.optionType, instrument?.id]);

  useEffect(() => {
    if (showGttPopup && buyPosition?.id) {
      const maxLots = buyPosition.lots ?? 1;
      setGttLotsStr(formatOptionLots(maxLots));
      setGttError("");
    }
  }, [showGttPopup, buyPosition?.id, buyPosition?.lots]);

  useEffect(() => {
    if (!isStock) return;
    const instId = option?.optionInstrumentId ?? instrument?.id;
    fetch(`${API_BASE}/api/instruments`)
      .then((r) => safeJson(r, {}))
      .then((d) => {
        const list = d.instruments || [];
        const found = instId ? list.find((i) => String(i.id) === String(instId)) : null;
        if (found) setStockInstrument(found);
      })
      .catch(() => {});
  }, [isStock, option?.optionInstrumentId, instrument?.id]);

  const normalizeGttLotsBlur = () => {
    const maxLots = buyPosition?.lots ?? 1;
    setGttLotsStr((prev) => {
      const n = parseOptionLots(prev);
      if (n <= 0) return formatOptionLots(Math.min(OPTION_LOT_STEP, maxLots));
      if (n > maxLots) return formatOptionLots(maxLots);
      return formatOptionLots(n);
    });
  };

  if (!option) return null;

  const {
    displayName,
    instrumentToken,
    strikePrice,
    type,
    strikeId,
    instrumentType,
    optionInstrumentId,
  } = option;

  const tok = instrumentToken ?? option.instrument_token;
  const liveLtp = liveQuote.ltp;
  const ltp = liveLtp ?? option.ltp ?? null;
  const spreadDeviation = resolveQuoteSpread({
    ltp: liveLtp ?? ltp,
    instrument,
    option,
    appSettings,
  });
  const change = liveQuote.change ?? option.change ?? null;
  const changePct = liveQuote.changePct ?? option.changePct ?? null;
  const ohlc = liveQuote.ohlc ?? null;

  const isFut = type === "FUT" || type === "IDX" || instrumentType === "future" || option.type === "FUT" || option.optionType === "FUT" || option.optionType === "IDX";
  const segment = isStock
    ? "NSE"
    : isMcx
      ? "MCX"
      : isIndex || isFut
        ? "NSE"
        : "NFO";
  const segmentBadge = isStock
    ? "EQUITY"
    : isNfoIndexUnderlying || (isIndex && !isStrikeOption(option))
      ? "INDEX"
      : instrumentType === "mcx"
        ? "MCX"
        : isFut
          ? "FUT"
          : type ?? "OPT";
  const badgeTone = segmentBadge === "INDEX" || segmentBadge === "EQUITY" ? "success" : segmentBadge === "MCX" ? "amber" : "primary";

  const showOptionChain =
    (optionInstrumentId ?? instrument?.id) &&
    !isFut &&
    (isNfoIndexUnderlying || isMcxUnderlying || (!isEquity && !isStock));

  const routeIndexSpotTrade = (side) => {
    const oiId = optionInstrumentId ?? instrument?.id;
    const indexTok = sheetToken ?? instrument?.instrument_token;
    if (!oiId || !indexTok) return;
    storeMarketReturnTab(returnTab);
    const opt = {
      displayName: option.displayName ?? displayName,
      ltp: liveLtp ?? option.ltp ?? ltp,
      instrumentToken: String(indexTok).trim(),
      type: "IDX",
      optionType: "IDX",
      optionInstrumentId: oiId,
      strikeId: null,
    };
    const key = side === "sell" ? "sellOption" : "buyOption";
    const path = side === "sell" ? "/dashboard/options/sell" : "/dashboard/options/buy";
    sessionStorage.setItem(key, JSON.stringify({
      option: opt,
      instrument: instrument || { id: oiId },
    }));
    onClose();
    router.push(path);
  };

  const watchlistPayload = tok
    ? {
        instrumentToken: tok,
        displayName,
        instrumentType: isIndex ? "index" : isStock ? "stock" : isFut ? "future" : instrumentType === "mcx" ? "mcx" : "option",
        optionInstrumentId: instrument?.id ?? optionInstrumentId ?? null,
        strikeId: strikeId != null ? Number(strikeId) : null,
        strikePrice: strikePrice != null ? Number(strikePrice) : null,
        optionType: isFut ? "FUT" : type ?? option.optionType ?? null,
      }
    : null;

  const returnTab = marketTab || marketTabFromOptionSheet(option, instrument);

  const handleOptionChainClick = () => {
    const id = optionInstrumentId ?? instrument?.id;
    if (!id) return;
    storeMarketReturnTab(returnTab);
    onClose();
    router.push(`/dashboard/live-market/options/${id}`);
  };

  const assertHedgeAllowed = async () => {
    const ot = String(option?.type ?? option?.optionType ?? "").toUpperCase();
    const oid = optionInstrumentId ?? instrument?.id;
    const sid = option?.strikeId;
    if (!oid || !sid || (ot !== "CE" && ot !== "PE")) return true;
    setHedgeChecking(true);
    try {
      const hedge = await fetchOptionHedgeCheck({
        token,
        optionInstrumentId: oid,
        strikeId: sid,
        optionType: ot,
      });
      if (hedge.blocked) {
        setHedgeWarning(hedge.message || "Opposite-side trade blocked by no-hedging rule.");
        return false;
      }
      setHedgeWarning("");
      return true;
    } finally {
      setHedgeChecking(false);
    }
  };

  const handleBuyClick = async () => {
    if (!requirePremium()) return;
    if (isMcxUnderlying) {
      handleOptionChainClick();
      return;
    }
    if (isNfoIndexUnderlying) {
      routeIndexSpotTrade("buy");
      return;
    }
    storeMarketReturnTab(returnTab);
    if (isStock && stockInstrument) {
      sessionStorage.setItem(
        "buyStock",
        JSON.stringify({
          instrument: stockInstrument,
        })
      );
      onClose();
      router.push("/dashboard/stocks/buy");
      return;
    }
    if (!(await assertHedgeAllowed())) return;
    const opt = {
      displayName: option.displayName,
      ltp: liveLtp ?? option.ltp ?? ltp,
      instrumentToken: tok,
      strikePrice: option.strikePrice,
      type: option.type ?? option.optionType,
      strikeId: option.strikeId,
      optionInstrumentId: optionInstrumentId ?? instrument?.id,
      expiryDate: option.expiryDate || option.expiry_date || null,
    };
    sessionStorage.setItem(
      "buyOption",
      JSON.stringify({
        option: opt,
        instrument: instrument || (opt.optionInstrumentId ? { id: opt.optionInstrumentId } : null),
      })
    );
    onClose();
    router.push("/dashboard/options/buy");
  };

  const handleSellClick = async () => {
    if (!requirePremium()) return;
    if (isMcxUnderlying) {
      handleOptionChainClick();
      return;
    }
    if (isNfoIndexUnderlying) {
      routeIndexSpotTrade("sell");
      return;
    }
    storeMarketReturnTab(returnTab);
    if (isStock && stockInstrument) {
      sessionStorage.setItem(
        "sellStock",
        JSON.stringify({
          instrument: stockInstrument,
        })
      );
      onClose();
      router.push("/dashboard/stocks/sell");
      return;
    }
    if (!(await assertHedgeAllowed())) return;
    const opt = {
      displayName: option.displayName,
      ltp: liveLtp ?? option.ltp ?? ltp,
      instrumentToken: tok,
      strikePrice: option.strikePrice,
      type: option.type ?? option.optionType,
      strikeId: option.strikeId,
      optionInstrumentId: optionInstrumentId ?? instrument?.id,
      expiryDate: option.expiryDate || option.expiry_date || null,
    };
    sessionStorage.setItem(
      "sellOption",
      JSON.stringify({
        option: opt,
        instrument: instrument || (opt.optionInstrumentId ? { id: opt.optionInstrumentId } : null),
      })
    );
    onClose();
    router.push("/dashboard/options/sell");
  };

  const handleChartClick = () => {
    if (!tok) return;
    if (!requirePremium()) return;
    storeMarketReturnTab(returnTab);
    const qs = new URLSearchParams({
      token: String(tok).trim(),
      title: displayName || "Chart",
      interval: "15",
    });
    const oiId = optionInstrumentId ?? instrument?.id;
    const futLike =
      isFut ||
      instrumentType === "future" ||
      instrument?.is_future === 1 ||
      instrument?.is_future === true;
    if (futLike) {
      // Futures use the same Kite candle chart as index/spot — not option-strike mode.
      qs.set("type", "future");
      qs.set("optionType", "FUT");
      if (oiId) qs.set("optionInstrumentId", String(oiId));
    } else if (isIndex || instrumentType === "mcx") {
      qs.set("type", "index");
      if (oiId) qs.set("optionInstrumentId", String(oiId));
    } else if (isStock) {
      qs.set("type", "stock");
      const stockId = optionInstrumentId ?? instrument?.id;
      if (stockId) qs.set("instrumentId", String(stockId));
    } else {
      qs.set("type", "option");
      if (oiId) qs.set("optionInstrumentId", String(oiId));
      if (strikeId != null) qs.set("strikeId", String(strikeId));
      if (strikePrice != null) qs.set("strikePrice", String(strikePrice));
      const optType = type ?? option.optionType;
      if (optType) qs.set("optionType", optType);
    }
    if (isMcx || instrument?.is_mcx) qs.set("mcx", "1");
    onClose();
    router.push(`/dashboard/chart?${qs}`);
  };

  const handleCreateGtt = async () => {
    if (!buyPosition || !token) return;
    if (!requirePremium()) return;
    if (!limitGttEnabled) {
      setGttError("Limit, GTT and SL/TP orders are disabled for your account.");
      return;
    }
    const pos = buyPosition;
    const opt = option;
    const hasTrigger = gttTriggerPrice != null && gttTriggerPrice !== "" && Number.isFinite(Number(gttTriggerPrice));
    const hasStopLoss = gttStopLossPrice != null && gttStopLossPrice !== "" && Number.isFinite(Number(gttStopLossPrice));
    const triggerNum = hasTrigger ? Number(gttTriggerPrice) : null;
    const stopLossNum = hasStopLoss ? Number(gttStopLossPrice) : null;
    const lotsNum = parseOptionLots(gttLotsStr);
    const maxLots = pos.lots ?? 1;
    const bidPrice = marketPriceWithSpread(liveLtp ?? ltp, spreadDeviation, "SELL", appSettings);

    if (!hasTrigger && !hasStopLoss) {
      setGttError("Enter at least one: trigger price or stop loss price");
      return;
    }
    if (hasTrigger && (triggerNum <= 0 || !Number.isFinite(triggerNum))) {
      setGttError("Enter a valid trigger price");
      return;
    }
    if (hasStopLoss && (stopLossNum <= 0 || !Number.isFinite(stopLossNum))) {
      setGttError("Enter a valid stop loss price");
      return;
    }
    if (!isValidLotStep(lotsNum)) {
      setGttError(LOT_STEP_ERROR);
      return;
    }
    if (!lotsWithinMax(lotsNum, maxLots)) {
      setGttError(`Lots must be between ${OPTION_LOT_STEP} and ${formatOptionLots(maxLots)}`);
      return;
    }
    if (bidPrice == null || bidPrice <= 0) {
      setGttError(`${bidLabel} price not available. Try when market is open.`);
      return;
    }
    if (hasTrigger && triggerNum <= bidPrice) {
      setGttError(`Trigger price must be greater than current ${bidLower} price`);
      return;
    }
    if (hasStopLoss && stopLossNum >= bidPrice) {
      setGttError(`Stop loss price must be lower than current ${bidLower} price`);
      return;
    }

    setGttSubmitting(true);
    setGttError("");
    try {
      const res = await fetch(`${API_BASE}/api/user/options/gtt/sell`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          instrumentToken: tok,
          displayName: opt.displayName ?? opt.display_name ?? pos.displayName,
          optionInstrumentId: optionInstrumentId ?? instrument?.id ?? pos.optionInstrumentId,
          strikeId: opt.strikeId ?? pos.strikeId,
          strikePrice: opt.strikePrice ?? pos.strikePrice,
          optionType: opt.type ?? opt.optionType ?? pos.optionType,
          lots: lotsNum,
          triggerPrice: hasTrigger ? triggerNum : null,
          stopLossPrice: hasStopLoss ? stopLossNum : null,
        }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        setGttError(data.error || "Failed to create GTT");
        return;
      }
      dispatchWalletRefresh();
      setShowGttPopup(false);
      setGttTriggerPrice("");
      setGttStopLossPrice("");
      playSuccessSound();
      setShowGttSuccess(true);
      setTimeout(() => setShowGttSuccess(false), 1800);
    } catch {
      setGttError("Network error");
    } finally {
      setGttSubmitting(false);
    }
  };

  const buySellRow = (
    <div className="space-y-2">
      {hedgeWarning ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] font-medium leading-snug text-amber-900">
          {hedgeWarning}
        </div>
      ) : null}
      <SheetBuySellRow
        onBuy={handleBuyClick}
        onSell={handleSellClick}
        buyDisabled={(isStock && !stockInstrument) || !!hedgeWarning || hedgeChecking}
        sellDisabled={(isStock && !stockInstrument) || !!hedgeWarning || hedgeChecking}
      />
    </div>
  );

  const optionChainPrimary = (
    <SheetPrimaryButton
      onClick={handleOptionChainClick}
      disabled={!(optionInstrumentId ?? instrument?.id)}
      icon={List}
    >
      Option chain
    </SheetPrimaryButton>
  );

  const primaryFooter = isMcxUnderlying ? optionChainPrimary : buySellRow;

  const canAlert = !isEquity && !!buyPosition && !fromWatchlist && limitGttEnabled;

  const sheetBody = (
    <SheetScaffold
      header={
        <SheetHeader
          symbol={displayName}
          logoUrl={instrument?.logo_url}
          title={displayName}
          subtitle={segment}
          badge={segmentBadge}
          badgeTone={badgeTone}
          onClose={onClose}
          trailing={
            fromWatchlist && Number(watchlistId) > 0
              ? null
              : watchlistPayload
                ? <AddToWatchlistButton star payload={watchlistPayload} />
                : null
          }
        />
      }
      footer={fromWatchlist ? null : primaryFooter}
    >
      <SheetPriceBlock ltp={ltp} change={change} changePct={changePct} currency="₹" />
      <SheetOhlcRow ohlc={ohlc} />

      <SheetActionRow>
        {fromWatchlist && Number(watchlistId) > 0 ? (
          <RemoveFromWatchlistButton
            watchlistId={watchlistId}
            onRemoved={onRemoved}
            onClose={onClose}
          />
        ) : null}
        <SheetActionButton onClick={handleChartClick} disabled={!tok} icon={BarChart3} label="Chart" />
        <SheetActionButton
          onClick={canAlert ? () => setShowGttPopup(true) : undefined}
          disabled={!canAlert}
          icon={Bell}
          label="Alert"
        />
      </SheetActionRow>

      {showOptionChain && !isMcxUnderlying && (
        <SheetLinkButton
          onClick={handleOptionChainClick}
          disabled={!(optionInstrumentId ?? instrument?.id)}
          icon={List}
        >
          View option chain
        </SheetLinkButton>
      )}

      {!isEquity && buyPosition && !fromWatchlist && limitGttEnabled && (
        <SheetTextLink onClick={() => setShowGttPopup(true)} icon={Target}>
          Create limit sell order
        </SheetTextLink>
      )}

      {fromWatchlist ? primaryFooter : null}
    </SheetScaffold>
  );

  const gttOverlay = showGttPopup && buyPosition && limitGttEnabled && (
        <div className="fixed inset-0 z-[10002] flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={() => setShowGttPopup(false)}>
          <div className="w-full max-w-sm rounded-t-2xl bg-card p-4 pb-8 shadow-xl sm:rounded-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold text-zinc-900">Create Limit (Sell) Order</h3>
              <button onClick={() => setShowGttPopup(false)} className="flex size-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100">
                <X className="size-4" />
              </button>
            </div>
            <p className="mb-3 text-xs text-zinc-500">
              {displayName}
              {ltpMode
                ? ` · LTP ${fmtQuote(ltp)}`
                : ` · Bid ${fmtQuote(syntheticQuote(ltp, spreadDeviation)?.bid)} · Ask ${fmtQuote(syntheticQuote(ltp, spreadDeviation)?.ask)}`}
              {" "}· Available: {buyPosition.lots} lot(s)
            </p>
            <div className="mb-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600">Trigger price (sell when price rises above) — optional</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={`> ${bidLabel} (optional)`}
                  value={gttTriggerPrice}
                  onChange={(e) => setGttTriggerPrice(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#2563eb]/50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600">Stop loss price (sell when price falls below) — optional</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={`< ${bidLabel} (optional)`}
                  value={gttStopLossPrice}
                  onChange={(e) => setGttStopLossPrice(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#2563eb]/50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600">Lots</label>
                <div className="flex items-center overflow-hidden rounded-lg border border-zinc-200">
                  <button
                    type="button"
                    onClick={() =>
                      setGttLotsStr((prev) => {
                        const cur = parseOptionLots(prev);
                        const next = Math.max(OPTION_LOT_STEP, cur - OPTION_LOT_STEP);
                        return formatOptionLots(Math.min(buyPosition.lots ?? 1, next));
                      })
                    }
                    disabled={parseOptionLots(gttLotsStr) <= OPTION_LOT_STEP}
                    className="flex size-10 shrink-0 items-center justify-center border-r border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 disabled:opacity-40"
                  >
                    <Minus className="size-4" />
                  </button>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={gttLotsStr}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (isAllowedLotInput(val)) setGttLotsStr(val);
                    }}
                    onBlur={normalizeGttLotsBlur}
                    className="min-w-0 flex-1 border-0 px-3 py-2 text-center text-sm [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setGttLotsStr((prev) => {
                        const cur = parseOptionLots(prev);
                        const maxLots = buyPosition.lots ?? 1;
                        const next = cur + OPTION_LOT_STEP;
                        return formatOptionLots(Math.min(maxLots, next));
                      })
                    }
                    disabled={parseOptionLots(gttLotsStr) >= (buyPosition.lots ?? 1) - 1e-6}
                    className="flex size-10 shrink-0 items-center justify-center border-l border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 disabled:opacity-40"
                  >
                    <Plus className="size-4" />
                  </button>
                </div>
              </div>
            </div>
            <p className="mb-3 text-xs text-zinc-500">At least one required. Trigger &gt; {bidLabel} (sell at profit). Stop loss &lt; {bidLabel} (limit loss).</p>
            {gttError && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{gttError}</div>
            )}
            <button onClick={handleCreateGtt} disabled={gttSubmitting} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563eb] py-2.5 text-sm font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-60">
              {gttSubmitting ? <Loader2 className="size-4 animate-spin" /> : null}
              {gttSubmitting ? "Creating…" : "Create Limit Order"}
            </button>
          </div>
        </div>
  );

  const successOverlay = mounted && showGttSuccess ? (
    createPortal(
      <div className="fixed inset-0 z-[10002] flex flex-col items-center justify-center bg-card/95 backdrop-blur-sm">
        <div className="flex flex-col items-center gap-4">
          <div className="flex size-20 items-center justify-center rounded-full bg-emerald-100">
            <Check className="size-10 text-emerald-600" strokeWidth={3} />
          </div>
          <p className="text-lg font-bold text-zinc-900">Limit order created!</p>
          <p className="text-sm text-zinc-500">Your limit order is active.</p>
        </div>
      </div>,
      document.body
    )
  ) : null;

  return (
    <>
      <TradeBottomSheet open={!!option} onClose={onClose}>
        {sheetBody}
      </TradeBottomSheet>
      {mounted && gttOverlay ? createPortal(gttOverlay, document.body) : null}
      {successOverlay}
    </>
  );
}

"use client";

import { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  List,
  Target,
  X,
  Minus,
  Plus,
  Loader2,
} from "lucide-react";
import { useLtp } from "@/hooks/useLtp";
import { safeJson } from "@/lib/safeJson";
import { useSubscription } from "@/context/SubscriptionContext";
import { dispatchWalletRefresh } from "@/lib/walletRefresh";
import { useAppSettings, useIsLtpTradingMode } from "@/context/AppSettingsContext";
import { useLeverageSettings } from "@/hooks/useLeverageSettings";
import { resolveHoldMinutes, getSyncedPolicyState } from "@/lib/tradingPolicy";
import { computePositionHoldingMargin } from "@/lib/holdingMargin";
import { SHEET_NESTED_OVERLAY_CLASS, SHEET_NESTED_PANEL_CLASS } from "@/lib/mobileLayout";
import { cryptoTradingViewSymbol } from "@/lib/cryptoSymbol";
import { fmt, fmtQuote } from "@/components/OptionBottomSheet";
import QuoteDepthRow from "@/components/QuoteDepthRow";
import { closeExecutablePrice, closeOrderSide, resolveQuoteSpread, syntheticQuote } from "@/lib/spreadQuote";
import {
  OPTION_LOT_STEP,
  parseOptionLots,
  formatOptionLots,
  lotsWithinMax,
  isValidLotStep,
  isAllowedLotInput,
  isAllowedQtyInput,
  parseIntegerQty,
  LOT_STEP_ERROR,
  QTY_INTEGER_ERROR,
} from "@/lib/optionLots";
import { tradeSegmentForMarket } from "@/lib/tradeNavigation";
import TradeBottomSheet from "@/components/TradeBottomSheet";
import {
  SheetHeader,
  SheetScaffold,
  SheetToolbar,
  SheetOutlineButton,
  SheetFootnote,
  SheetTextLink,
} from "@/components/TradeSheetUi";

const API_BASE = "";
const INTL_MARKETS = new Set(["forex", "comex", "indices"]);

function fmtPnl(pnl) {
  if (pnl == null || pnl === "" || isNaN(Number(pnl))) return "—";
  const num = Number(pnl);
  const prefix = num >= 0 ? "+" : "";
  return `${prefix}${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtPct(n) {
  if (n == null || n === "") return "";
  const num = Number(n);
  if (isNaN(num)) return "";
  return (num >= 0 ? "+" : "") + num.toFixed(2) + "%";
}

export default function PositionBottomSheet({ position, onClose, onSuccess, variant = "sheet" }) {
  const isPanel = variant === "panel";
  const router = useRouter();
  const { requirePremium, openUpgrade, limitGttEnabled } = useSubscription();
  const appSettings = useAppSettings();
  const ltpMode = useIsLtpTradingMode();
  const bidLabel = ltpMode ? "LTP" : "bid";
  const askLabel = ltpMode ? "LTP" : "ask";
  const authToken = typeof window !== "undefined" ? localStorage.getItem("token") : "";
  const leverageSettings = useLeverageSettings(authToken);
  const { getLtp, getBid, getAsk, getChange, getChangePct, getMarketPrice } = useLtp();
  const [closeLotsStr, setCloseLotsStr] = useState("1");
  const [closeSubmitting, setCloseSubmitting] = useState(false);
  const [closeError, setCloseError] = useState("");
  const [showGttPopup, setShowGttPopup] = useState(false);
  const [gttTriggerPrice, setGttTriggerPrice] = useState("");
  const [gttStopLossPrice, setGttStopLossPrice] = useState("");
  const [gttLotsStr, setGttLotsStr] = useState("1");
  const [gttSubmitting, setGttSubmitting] = useState(false);
  const [gttError, setGttError] = useState("");
  const [mounted, setMounted] = useState(false);
  const [policyNow, setPolicyNow] = useState(() => Date.now());
  const [policyAnchorAt, setPolicyAnchorAt] = useState(null);
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!limitGttEnabled) setShowGttPopup(false);
  }, [limitGttEnabled]);
  useEffect(() => {
    const id = setInterval(() => setPolicyNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);


  const tok = position?.instrumentToken;
  const isIntlEarly = INTL_MARKETS.has(position?.market) || position?.kind === "intl";
  const isStockEarly = !isIntlEarly && (position?.assetType === "stock" || position?.kind === "stock");
  const exitSide = closeOrderSide(position?.side);
  const rawLtp = tok ? getLtp(tok) : null;
  const spreadDeviation = resolveQuoteSpread({
    ltp: rawLtp,
    instrument: position,
    option: position,
    appSettings,
  });
  const markPrice = ltpMode
    ? (rawLtp != null && Number.isFinite(Number(rawLtp)) && Number(rawLtp) > 0
        ? Number(rawLtp)
        : position?.ltp != null && Number(position.ltp) > 0
          ? Number(position.ltp)
          : null)
    : closeExecutablePrice({
        ltp: rawLtp,
        spreadDeviation,
        positionSide: position?.side,
        option: position,
        instrument: position,
        appSettings,
      });
  const quote = rawLtp != null ? syntheticQuote(rawLtp, spreadDeviation) : null;
  const bid = quote?.bid ?? null;
  const ask = quote?.ask ?? null;
  const ltp = tok ? (rawLtp ?? position?.ltp) : position?.ltp;
  const change = tok ? getChange(tok) : null;
  const changePct = tok ? getChangePct(tok) : null;

  const totalLots = isStockEarly
    ? (position?.lots ?? position?.quantity ?? 1)
    : (position?.lots ?? 1);
  const gttLotsForPos = position?.gttLots ?? 0;
  const availableToClose = totalLots - gttLotsForPos;
  const productLabel = position?.productTag || "MIS";

  useEffect(() => {
    if (!position?.id) return;
    setCloseLotsStr(
      availableToClose > 0
        ? isStockEarly
          ? String(availableToClose)
          : formatOptionLots(availableToClose)
        : "0"
    );
    setCloseError("");
  }, [position?.id, availableToClose, isStockEarly]);

  useEffect(() => {
    if (showGttPopup && position?.id) {
      const maxLots = position.lots ?? 1;
      setGttLotsStr(formatOptionLots(maxLots));
      setGttError("");
    }
  }, [showGttPopup, position?.id, position?.lots]);

  const normalizeCloseLotsBlur = () => {
    setCloseLotsStr((prev) => {
      if (isStockEarly) {
        const n = Math.floor(Number(prev) || 0);
        if (n <= 0) return String(Math.min(1, availableToClose));
        if (n > availableToClose) return String(availableToClose);
        return String(n);
      }
      const n = parseOptionLots(prev);
      if (n <= 0) return formatOptionLots(availableToClose > 0 ? Math.min(OPTION_LOT_STEP, availableToClose) : OPTION_LOT_STEP);
      if (n > availableToClose) return formatOptionLots(availableToClose);
      return formatOptionLots(n);
    });
  };

  const normalizeGttLotsBlur = () => {
    const maxLots = position?.lots ?? 1;
    setGttLotsStr((prev) => {
      const n = parseOptionLots(prev);
      if (n <= 0) return formatOptionLots(Math.min(OPTION_LOT_STEP, maxLots));
      if (n > maxLots) return formatOptionLots(maxLots);
      return formatOptionLots(n);
    });
  };

  const closeLotsNum = parseOptionLots(closeLotsStr);
  const lotsForPnl =
    availableToClose > 0
      ? closeLotsStr.trim() === "" || Number.isNaN(closeLotsNum)
        ? 0
        : closeLotsNum
      : totalLots;
  const qty = lotsForPnl * (position?.lotSize || 1);

  const fullQty = totalLots * (position?.lotSize || 1);
  const positionPnl = useMemo(() => {
    if (!position || markPrice == null) return position?.pnl ?? null;
    return position.side === "SELL"
      ? (position.avgPrice - markPrice) * fullQty
      : (markPrice - position.avgPrice) * fullQty;
  }, [markPrice, position, fullQty]);

  const exitHoldMinutes = resolveHoldMinutes(position, "exit", appSettings);
  const slTpHoldMinutes = resolveHoldMinutes(position, "slTp", appSettings);
  const openedAt = position?.policy?.holdSince || position?.lastAddedAt || position?.createdAt || position?.policy?.createdAt;

  useEffect(() => {
    const p = position?.policy;
    if (position?.id && p?.canExit === false && Number(p.exitWaitSeconds) > 0) {
      setPolicyAnchorAt(Date.now());
    } else {
      setPolicyAnchorAt(null);
    }
  }, [position?.id, position?.policy?.canExit, position?.policy?.exitWaitSeconds]);

  const exitPolicy = useMemo(
    () => getSyncedPolicyState({
      serverPolicy: position?.policy,
      waitKey: "exitWaitSeconds",
      canKey: "canExit",
      openedAt,
      holdMinutes: exitHoldMinutes,
      unrealizedPnl: positionPnl,
      anchorAt: policyAnchorAt,
      now: policyNow,
    }),
    [position?.policy, openedAt, exitHoldMinutes, positionPnl, policyAnchorAt, policyNow]
  );

  const slTpPolicy = useMemo(
    () => getSyncedPolicyState({
      serverPolicy: position?.policy,
      waitKey: "slTpWaitSeconds",
      canKey: "canSetSlTp",
      openedAt,
      holdMinutes: slTpHoldMinutes,
      unrealizedPnl: positionPnl,
      anchorAt: policyAnchorAt,
      now: policyNow,
    }),
    [position?.policy, openedAt, slTpHoldMinutes, positionPnl, policyAnchorAt, policyNow]
  );

  const canExitByPolicy = exitPolicy.allowed;
  const canGttByPolicy = slTpPolicy.allowed;
  const canCreateGtt = canGttByPolicy && limitGttEnabled;

  const marginUsed = Number(position?.marginUsed ?? position?.margin_used) || 0;
  const holdingMargin = useMemo(
    () => (position ? computePositionHoldingMargin(position, leverageSettings) : null),
    [position, leverageSettings]
  );

  if (!position) return null;

  const isIntl = INTL_MARKETS.has(position.market) || position.kind === "intl";
  const isUsStock = !!(position.isUsStock || position.usStockInstrumentId);
  const isStock = (position.assetType === "stock" || position.kind === "stock") && !isIntl;
  const isCrypto = (position.assetType === "crypto" || position.kind === "crypto") && !isIntl;
  const isOption = !isStock && !isCrypto && !isIntl;
  const segmentLabel = isCrypto
    ? "CRYPTO"
    : isIntl
      ? (position.market || "INTL").toUpperCase()
      : isUsStock
        ? "US"
        : isStock
          ? "NSE"
          : position.optionType === "FUT"
            ? "FUT"
            : position.optionType === "IDX"
              ? "INDEX"
              : "NFO";
  const unitLabel = isStock ? "Qty" : "Lots";
  const currencySymbol = "₹";

  const estPnl =
    markPrice != null && lotsForPnl > 0
      ? position.side === "SELL"
        ? (position.avgPrice - markPrice) * qty
        : (markPrice - position.avgPrice) * qty
      : null;

  const buildOptionPayload = () => ({
    displayName: position.displayName,
    ltp,
    instrumentToken: tok,
    strikePrice: position.strikePrice,
    type: position.optionType,
    strikeId: position.strikeId,
    optionInstrumentId: position.optionInstrumentId,
  });

  const handleAdd = () => {
    if (!requirePremium()) return;
    if (isStock) {
      const instrument = isUsStock
        ? {
            id: position.usStockInstrumentId ?? position.instrumentId,
            name: position.displayName,
            instrument_token: tok,
            segment: "us_stocks",
            market: "us_stocks",
          }
        : {
            id: position.instrumentId,
            name: position.displayName,
            instrument_token: tok,
          };
      sessionStorage.setItem("buyStock", JSON.stringify({ instrument }));
      onClose();
      router.push("/dashboard/stocks/buy");
      return;
    }
    if (isIntl) {
      const coin = {
        id: position.instrumentId,
        name: position.displayName,
        symbol: position.symbol,
        instrumentToken: tok,
        market: position.market,
        segment: tradeSegmentForMarket(position.market),
      };
      const key = position.side === "SELL" ? "sellCrypto" : "buyCrypto";
      const path = position.side === "SELL" ? "/dashboard/crypto/sell" : "/dashboard/crypto/buy";
      sessionStorage.setItem(key, JSON.stringify({ coin }));
      onClose();
      router.push(path);
      return;
    }
    if (isCrypto) {
      const coin = {
        id: position.cryptoInstrumentId,
        symbol: position.symbol,
        name: position.displayName,
        instrumentToken: tok,
        tradingviewSymbol: position.tradingviewSymbol,
      };
      const key = position.side === "SELL" ? "sellCrypto" : "buyCrypto";
      const path = position.side === "SELL" ? "/dashboard/crypto/sell" : "/dashboard/crypto/buy";
      sessionStorage.setItem(key, JSON.stringify({ coin }));
      onClose();
      router.push(path);
      return;
    }
    const opt = buildOptionPayload();
    const inst = position.optionInstrumentId ? { id: position.optionInstrumentId } : null;
    const key = position.side === "SELL" ? "sellOption" : "buyOption";
    const path = position.side === "SELL" ? "/dashboard/options/sell" : "/dashboard/options/buy";
    sessionStorage.setItem(key, JSON.stringify({ option: opt, instrument: inst }));
    onClose();
    router.push(path);
  };

  const canClose = availableToClose > 0;

  const handleExit = async () => {
    if (!token || !canClose || !canExitByPolicy) return;
    if (!requirePremium()) return;
    const exitUnits = isStock ? Math.floor(Number(closeLotsStr) || 0) : parseOptionLots(closeLotsStr);
    if (isStock) {
      if (!Number.isInteger(exitUnits) || exitUnits <= 0 || exitUnits > availableToClose) {
        setCloseError(`Enter valid quantity to exit (1–${availableToClose})`);
        return;
      }
    } else if (!isValidLotStep(exitUnits)) {
      setCloseError(LOT_STEP_ERROR);
      return;
    } else if (!lotsWithinMax(exitUnits, availableToClose)) {
      setCloseError(`Enter valid ${unitLabel.toLowerCase()} to exit (up to ${isStock ? availableToClose : formatOptionLots(availableToClose)})`);
      return;
    }
    if (markPrice == null || markPrice <= 0) {
      const sideLabel = ltpMode ? "LTP" : exitSide === "BUY" ? "Ask" : "Bid";
      setCloseError(`${sideLabel} price not available. Try when market is open.`);
      return;
    }
    setCloseSubmitting(true);
    setCloseError("");
    try {
      let res;
      if (isStock) {
        const isShort = position.side === "SELL";
        const stockBody = isUsStock
          ? { usStockInstrumentId: position.usStockInstrumentId ?? position.instrumentId, quantity: exitUnits }
          : { instrumentId: position.instrumentId, quantity: exitUnits };
        res = await fetch(`${API_BASE}/api/user/stocks/${isShort ? "buy" : "sell"}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(stockBody),
        });
      } else if (isIntl) {
        res = await fetch(`${API_BASE}/api/user/market/close`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ positionId: position.id, lots: exitUnits }),
        });
      } else if (isCrypto) {
        res = await fetch(`${API_BASE}/api/user/crypto/close`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ positionId: position.id, lots: exitUnits }),
        });
      } else {
        res = await fetch(`${API_BASE}/api/user/options/close`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ positionId: position.id, lots: exitUnits }),
        });
      }
      const data = await safeJson(res, {});
      if (!res.ok) {
        if (data.code === "PREMIUM_REQUIRED") {
          openUpgrade();
          return;
        }
        const msg = data.error || "";
        if (res.status === 404 && /not found|already closed/i.test(msg)) {
          onClose();
          onSuccess?.("exit");
          return;
        }
        setCloseError(data.error || "Failed to exit position");
        return;
      }
      onClose();
      onSuccess?.("exit");
    } catch {
      setCloseError("Network error");
    } finally {
      setCloseSubmitting(false);
    }
  };

  const handleChart = () => {
    if (!requirePremium()) return;
    onClose();
    if (isCrypto && position.symbol) {
      const tv = cryptoTradingViewSymbol({ symbol: position.symbol, tradingviewSymbol: position.tradingviewSymbol });
      router.push(
        `/dashboard/crypto/chart?symbol=${encodeURIComponent(position.symbol)}&tv=${encodeURIComponent(tv)}&title=${encodeURIComponent(position.displayName || position.symbol)}&id=${position.cryptoInstrumentId || ""}`
      );
      return;
    }
    if (isIntl && position.symbol) {
      const chartBase = {
        forex: "/dashboard/forex/chart",
        comex: "/dashboard/comex/chart",
        indices: "/dashboard/indices/chart",
      }[position.market];
      if (!chartBase) return;
      const q = new URLSearchParams({
        symbol: position.symbol,
        tv: position.tradingviewSymbol || "",
        title: position.displayName || position.symbol,
        id: String(position.instrumentId || ""),
      });
      router.push(`${chartBase}?${q.toString()}`);
      return;
    }
    if (isUsStock && position.symbol) {
      const q = new URLSearchParams({
        symbol: position.symbol,
        tv: position.tradingviewSymbol || "",
        title: position.displayName || position.symbol,
        id: String(position.usStockInstrumentId || position.instrumentId || ""),
      });
      router.push(`/dashboard/us-stocks/chart?${q.toString()}`);
      return;
    }
    if (!tok || !/^\d+$/.test(String(tok))) return;
    const isIdxSpot = position.optionType === "IDX";
    const qs = new URLSearchParams({
      token: String(tok),
      title: position.displayName || "Chart",
      interval: "15",
      type: isStock ? "stock" : isIdxSpot ? "index" : "option",
    });
    if (position.optionInstrumentId) qs.set("optionInstrumentId", String(position.optionInstrumentId));
    if (isStock && position.instrumentId) qs.set("instrumentId", String(position.instrumentId));
    if (position.strikeId) qs.set("strikeId", String(position.strikeId));
    if (position.strikePrice != null) qs.set("strikePrice", String(position.strikePrice));
    if (position.optionType) qs.set("optionType", position.optionType);
    if (position.isMcx || position.segment === "MCX") qs.set("mcx", "1");
    router.push(`/dashboard/chart?${qs}`);
  };

  const canOpenChart = isCrypto
    ? !!position.symbol
    : isIntl
      ? !!position.symbol && !!position.market
      : isUsStock
        ? !!position.symbol
        : !!tok && /^\d+$/.test(String(tok));

  const handleOptionChain = () => {
    if (!position.optionInstrumentId) return;
    onClose();
    router.push(`/dashboard/live-market/options/${position.optionInstrumentId}`);
  };

  const handleCreateGtt = async () => {
    if (!position || !token || !canCreateGtt) {
      if (!limitGttEnabled) setGttError("Limit, GTT and SL/TP orders are disabled for your account.");
      return;
    }
    if (position.side !== "BUY" && position.side !== "SELL") return;
    if (!requirePremium()) return;
    const isShort = position.side === "SELL";
    const hasTrigger = gttTriggerPrice != null && gttTriggerPrice !== "" && Number.isFinite(Number(gttTriggerPrice));
    const hasStopLoss = gttStopLossPrice != null && gttStopLossPrice !== "" && Number.isFinite(Number(gttStopLossPrice));
    const triggerNum = hasTrigger ? Number(gttTriggerPrice) : null;
    const stopLossNum = hasStopLoss ? Number(gttStopLossPrice) : null;
    const lotsNum = parseOptionLots(gttLotsStr);
    const gttRefPrice = ltpMode
      ? (markPrice != null && markPrice > 0 ? markPrice : null)
      : isShort
        ? (ask != null && ask > 0 ? ask : markPrice)
        : (bid != null && bid > 0 ? bid : markPrice);
    const maxLots = position.lots ?? 1;

    if (!hasTrigger && !hasStopLoss) {
      setGttError("Enter at least one: take-profit or stop-loss price");
      return;
    }
    if (isShort) {
      if (hasTrigger && triggerNum >= (gttRefPrice ?? 0)) {
        setGttError(`Take-profit must be lower than current ${askLabel} (short)`);
        return;
      }
      if (hasStopLoss && stopLossNum <= (gttRefPrice ?? 0)) {
        setGttError(`Stop-loss must be higher than current ${askLabel} (short)`);
        return;
      }
    } else {
      if (hasTrigger && triggerNum <= (gttRefPrice ?? 0)) {
        setGttError(`Take-profit must be greater than current ${bidLabel}`);
        return;
      }
      if (hasStopLoss && stopLossNum >= (gttRefPrice ?? 0)) {
        setGttError(`Stop-loss must be lower than current ${bidLabel}`);
        return;
      }
    }
    if (!isValidLotStep(lotsNum)) {
      setGttError(LOT_STEP_ERROR);
      return;
    }
    if (!lotsWithinMax(lotsNum, maxLots)) {
      setGttError(`Lots must be between ${OPTION_LOT_STEP} and ${formatOptionLots(maxLots)}`);
      return;
    }
    if (gttRefPrice == null || gttRefPrice <= 0) {
      setGttError("Price not available. Try when market is open.");
      return;
    }

    setGttSubmitting(true);
    setGttError("");
    try {
      const posIsIntl = INTL_MARKETS.has(position.market) || position.kind === "intl";
      const posIsUsStock = !!(position.isUsStock || position.usStockInstrumentId);
      const posIsStock = (position.assetType === "stock" || position.kind === "stock") && !posIsIntl;
      const posIsCrypto = (position.assetType === "crypto" || position.kind === "crypto") && !posIsIntl;
      const posIsOption = !posIsStock && !posIsCrypto && !posIsIntl;

      let res;
      if (posIsOption) {
        res = await fetch(`${API_BASE}/api/user/options/gtt/sell`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            instrumentToken: tok,
            displayName: position.displayName,
            optionInstrumentId: position.optionInstrumentId,
            strikeId: position.strikeId,
            strikePrice: position.strikePrice,
            optionType: position.optionType,
            lots: lotsNum,
            triggerPrice: hasTrigger ? triggerNum : null,
            stopLossPrice: hasStopLoss ? stopLossNum : null,
            positionId: position.id,
            positionSide: position.side,
          }),
        });
      } else {
        const market = posIsCrypto
          ? "crypto"
          : posIsIntl
            ? position.market
            : posIsUsStock
              ? "us_stocks"
              : "stocks";
        res = await fetch(`${API_BASE}/api/user/market/gtt/sell`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            market,
            positionId: position.id,
            lots: lotsNum,
            triggerPrice: hasTrigger ? triggerNum : null,
            stopLossPrice: hasStopLoss ? stopLossNum : null,
          }),
        });
      }
      const data = await safeJson(res, {});
      if (!res.ok) {
        setGttError(data.error || "Failed to create GTT");
        return;
      }
      dispatchWalletRefresh();
      setShowGttPopup(false);
      if (!isPanel) onClose();
      onSuccess?.("gtt");
    } catch {
      setGttError("Network error");
    } finally {
      setGttSubmitting(false);
    }
  };

  const gttModal =
    showGttPopup && (position.side === "BUY" || position.side === "SELL") ? (
        <div
          className={SHEET_NESTED_OVERLAY_CLASS}
          onClick={() => setShowGttPopup(false)}
        >
          <div
            className={SHEET_NESTED_PANEL_CLASS}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold text-zinc-900">
                Set SL/TP
              </h3>
              <button
                onClick={() => setShowGttPopup(false)}
                className="flex size-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100"
              >
                <X className="size-4" />
              </button>
            </div>
            <p className="mb-3 text-xs text-zinc-500">
              {position.displayName}
              {ltpMode
                ? ` · LTP ${fmtQuote(ltp)}`
                : ` · Bid ${fmtQuote(bid)} · Ask ${fmtQuote(ask)}`}
              {" "}· Available: {position.lots} {unitLabel.toLowerCase()}
              {position.side === "SELL" ? " (short)" : ""}
            </p>
            <div className="mb-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600">
                  {position.side === "SELL" ? "Take-profit — optional" : "Trigger price — optional"}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={
                    ltpMode
                      ? position.side === "SELL" ? "< LTP" : "> LTP"
                      : position.side === "SELL" ? "< Ask" : "> Bid"
                  }
                  value={gttTriggerPrice}
                  onChange={(e) => setGttTriggerPrice(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#2563eb]/50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600">Stop loss price — optional</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={
                    ltpMode
                      ? position.side === "SELL" ? "> LTP" : "< LTP"
                      : position.side === "SELL" ? "> Ask" : "< Bid"
                  }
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
                        return formatOptionLots(Math.min(position.lots ?? 1, next));
                      })
                    }
                    disabled={parseOptionLots(gttLotsStr) <= OPTION_LOT_STEP}
                    className="flex size-10 shrink-0 items-center justify-center border-r border-zinc-200 bg-zinc-50 disabled:opacity-40"
                  >
                    <Minus className="size-4" />
                  </button>
                  <input
                    type="text"
                    inputMode="numeric"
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
                        const maxLots = position.lots ?? 1;
                        const next = cur + OPTION_LOT_STEP;
                        return formatOptionLots(Math.min(maxLots, next));
                      })
                    }
                    disabled={parseOptionLots(gttLotsStr) >= (position.lots ?? 1) - 1e-6}
                    className="flex size-10 shrink-0 items-center justify-center border-l border-zinc-200 bg-zinc-50 disabled:opacity-40"
                  >
                    <Plus className="size-4" />
                  </button>
                </div>
              </div>
            </div>
            {gttError && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {gttError}
              </div>
            )}
            <button
              onClick={handleCreateGtt}
              disabled={gttSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563eb] py-2.5 text-sm font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-60"
            >
              {gttSubmitting ? <Loader2 className="size-4 animate-spin" /> : null}
              {gttSubmitting ? "Creating…" : "Set SL/TP"}
            </button>
          </div>
        </div>
      ) : null;

  const exitLabel = closeSubmitting
    ? "Exiting…"
    : !canExitByPolicy && exitPolicy.waitLabel
      ? `Exit in ${exitPolicy.waitLabel}`
      : "Exit";

  const actionFooter = (
    <div className="grid grid-cols-2 gap-2.5">
      <button
        type="button"
        onClick={handleAdd}
        className="relative overflow-hidden rounded-2xl bg-primary py-[15px] text-[16px] font-bold tracking-[-0.02em] text-primary-foreground shadow-[0_6px_20px_hsl(340_72%_40%/0.35)] transition-transform active:scale-[0.98]"
      >
        Add
      </button>
      <button
        type="button"
        onClick={handleExit}
        disabled={closeSubmitting || !canClose || !canExitByPolicy}
        className="relative flex items-center justify-center gap-2 overflow-hidden rounded-2xl bg-sell py-[15px] text-[16px] font-bold tracking-[-0.02em] text-sell-foreground shadow-[0_6px_20px_rgba(239,68,68,0.35)] transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
      >
        {closeSubmitting ? <Loader2 className="size-4 animate-spin" /> : null}
        {exitLabel}
      </button>
    </div>
  );

  const scaffold = (
    <SheetScaffold
      header={
        <SheetHeader
          symbol={position.displayName}
          title={position.displayName}
          subtitle={segmentLabel}
          badge={productLabel}
          onClose={onClose}
        />
      }
    >
      {ltp != null && (
        <QuoteDepthRow ltp={ltp} spreadDeviation={spreadDeviation} change={change} changePct={changePct} />
      )}

      <SheetFootnote>
        Avg. {currencySymbol}{fmt(position.avgPrice)} · {totalLots} {unitLabel.toLowerCase()}
        {gttLotsForPos > 0 ? ` · ${gttLotsForPos} locked in pending order` : ""}
      </SheetFootnote>

      {(position?.slTpEnabled || position?.pendingGtt) && (
        <div className="rounded-2xl bg-violet-50 px-3.5 py-3 ring-1 ring-violet-200/80 dark:bg-violet-950/30 dark:ring-violet-900/50">
          <p className="text-xs font-semibold text-violet-800 dark:text-violet-300">
            Active SL/TP
            {position.slTpTypeLabel ? ` · ${position.slTpTypeLabel}` : ""}
          </p>
          <div className="mt-1.5 space-y-1 text-xs">
            {(position.hasTp || position.pendingGtt?.triggerPrice) && position.pendingGtt?.triggerPrice != null ? (
              <p className="font-medium text-emerald-700 dark:text-emerald-400">
                Take profit: {currencySymbol}
                {Number(position.pendingGtt.triggerPrice).toLocaleString("en-IN", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 4,
                })}
              </p>
            ) : null}
            {(position.hasSl || position.pendingGtt?.stopLossPrice) && position.pendingGtt?.stopLossPrice != null ? (
              <p className="font-medium text-red-600 dark:text-red-400">
                Stop loss: {currencySymbol}
                {Number(position.pendingGtt.stopLossPrice).toLocaleString("en-IN", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 4,
                })}
              </p>
            ) : null}
            {position.pendingGtt?.lots > 0 ? (
              <p className="text-zinc-600 dark:text-zinc-400">
                {position.pendingGtt.lots} lot{position.pendingGtt.lots === 1 ? "" : "s"} covered
              </p>
            ) : null}
          </div>
        </div>
      )}

      {(marginUsed > 0 || holdingMargin != null) && (
        <div className="space-y-2 rounded-2xl bg-zinc-50 px-3.5 py-3 text-xs ring-1 ring-zinc-100 dark:bg-zinc-900/50 dark:ring-zinc-800">
          {marginUsed > 0 && (
            <div className="flex justify-between gap-2">
              <span className="text-zinc-600 dark:text-muted-foreground">Margin used</span>
              <span className="font-semibold tabular-nums text-zinc-900 dark:text-foreground">
                {currencySymbol}{fmt(marginUsed)}
              </span>
            </div>
          )}
          {holdingMargin != null && holdingMargin > 0 && (
            <div className="flex justify-between gap-2">
              <span className="text-indigo-700 dark:text-indigo-400">Holding margin (carry)</span>
              <span className="font-semibold tabular-nums text-indigo-900 dark:text-indigo-300">
                {currencySymbol}{fmt(holdingMargin)}
              </span>
            </div>
          )}
          {holdingMargin != null && holdingMargin > 0 && (
            <p className="text-[10px] leading-relaxed text-indigo-600/90 dark:text-indigo-400/80">
              Equity must cover holding margin to carry this MIS position overnight.
            </p>
          )}
        </div>
      )}

      <div>
        <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
          {unitLabel} to exit
        </label>
        {availableToClose <= 0 ? (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            All lots are locked by active pending orders. Cancel pending orders from Portfolio → Pending to exit.
          </p>
        ) : (
          <div className="flex items-center overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900/60">
            <button
              type="button"
              onClick={() =>
                setCloseLotsStr((prev) => {
                  if (isStock) {
                    const cur = Math.floor(Number(prev) || 1);
                    return String(Math.max(1, Math.min(availableToClose, cur - 1)));
                  }
                  const cur = parseOptionLots(prev);
                  const next = Math.max(OPTION_LOT_STEP, cur - OPTION_LOT_STEP);
                  return formatOptionLots(Math.min(availableToClose, next));
                })
              }
              disabled={
                isStock
                  ? Math.floor(Number(closeLotsStr) || 1) <= 1
                  : parseOptionLots(closeLotsStr) <= OPTION_LOT_STEP
              }
              className="flex size-10 shrink-0 items-center justify-center border-r border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800"
            >
              <Minus className="size-4" />
            </button>
            <input
              type="text"
              inputMode="numeric"
              value={closeLotsStr}
              onChange={(e) => {
                const val = e.target.value;
                if (isStock) {
                  if (isAllowedQtyInput(val)) setCloseLotsStr(val);
                  return;
                }
                if (isAllowedLotInput(val)) setCloseLotsStr(val);
              }}
              onBlur={normalizeCloseLotsBlur}
              onWheel={(e) => e.target.blur()}
              className="min-w-0 flex-1 border-0 bg-transparent px-3 py-2 text-center text-sm outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <button
              type="button"
              onClick={() =>
                setCloseLotsStr((prev) => {
                  if (isStock) {
                    const cur = Math.floor(Number(prev) || 0);
                    return String(Math.min(availableToClose, cur + 1));
                  }
                  const cur = parseOptionLots(prev);
                  const next = cur + OPTION_LOT_STEP;
                  return formatOptionLots(Math.min(availableToClose, next));
                })
              }
              disabled={
                isStock
                  ? Math.floor(Number(closeLotsStr) || 0) >= availableToClose
                  : parseOptionLots(closeLotsStr) >= availableToClose - 1e-6
              }
              className="flex size-10 shrink-0 items-center justify-center border-l border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800"
            >
              <Plus className="size-4" />
            </button>
          </div>
        )}
      </div>

      <div className="rounded-2xl bg-zinc-50 px-4 py-3 text-center ring-1 ring-zinc-100 dark:bg-zinc-900/50 dark:ring-zinc-800">
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-muted-foreground">
          {availableToClose > 0 ? `P&L (selected ${unitLabel.toLowerCase()})` : "P&L (full position)"}
        </p>
        <p
          className={`mt-1 text-xl font-bold tabular-nums ${
            estPnl != null ? (estPnl >= 0 ? "text-emerald-600" : "text-red-500") : "text-zinc-400"
          }`}
        >
          {estPnl != null ? fmtPnl(estPnl) : "—"}
        </p>
      </div>

      {closeError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {closeError}
        </div>
      )}

      {!canExitByPolicy && exitPolicy.inProfit && exitPolicy.waitLabel && (
        <p className="text-center text-xs text-amber-700">
          Profit exit hold: available in {exitPolicy.waitLabel}
        </p>
      )}

      {actionFooter}

      <SheetToolbar>
        <SheetOutlineButton onClick={handleChart} disabled={!canOpenChart} icon={BarChart3}>
          Chart
        </SheetOutlineButton>
        {isOption ? (
          <SheetOutlineButton
            onClick={handleOptionChain}
            disabled={!position.optionInstrumentId}
            icon={List}
          >
            Chain
          </SheetOutlineButton>
        ) : (position.side === "BUY" || position.side === "SELL") ? (
          <SheetOutlineButton
            onClick={() => {
              if (!canCreateGtt) return;
              setShowGttPopup(true);
            }}
            disabled={!canCreateGtt}
            icon={Target}
          >
            {!limitGttEnabled
              ? "SL/TP off"
              : !canGttByPolicy && slTpPolicy.waitLabel
                ? `SL/TP ${slTpPolicy.waitLabel}`
                : "SL/TP"}
          </SheetOutlineButton>
        ) : (
          <span />
        )}
      </SheetToolbar>

      {!isPanel && isOption && (position.side === "BUY" || position.side === "SELL") && (
        <SheetTextLink
          onClick={() => {
            if (!canCreateGtt) return;
            setShowGttPopup(true);
          }}
          icon={Target}
        >
          {!limitGttEnabled
            ? "SL/TP disabled"
            : !canGttByPolicy && slTpPolicy.waitLabel
              ? `Set SL/TP in ${slTpPolicy.waitLabel}`
              : "Set SL/TP"}
        </SheetTextLink>
      )}
    </SheetScaffold>
  );

  if (isPanel) {
    return (
      <>
        <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[var(--dash-bg)] dark:bg-background">
          {scaffold}
        </div>
        {mounted && gttModal ? createPortal(gttModal, document.body) : null}
      </>
    );
  }

  const sheetPortal = mounted ? (
    <>
      <TradeBottomSheet open={!!position} onClose={onClose}>
        {scaffold}
      </TradeBottomSheet>
      {gttModal ? createPortal(gttModal, document.body) : null}
    </>
  ) : null;

  return sheetPortal;
}

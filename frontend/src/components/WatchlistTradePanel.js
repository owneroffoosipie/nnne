"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useLtp, useLtpTokens } from "@/hooks/useLtp";
import { safeJson } from "@/lib/safeJson";
import QuoteDepthRow from "@/components/QuoteDepthRow";
import OrderMarginSummary, { fmt, FreeMarginStrip } from "@/components/OrderMarginSummary";
import {
  marketPriceWithSpread,
  readSpreadDeviation,
  resolveQuoteSpread,
} from "@/lib/spreadQuote";
import { isUsStock, stockCurrency, stockSegment } from "@/lib/tradeNavigation";
import { useAppSettings, useIsLtpTradingMode } from "@/context/AppSettingsContext";
import { useLeverageSettings } from "@/hooks/useLeverageSettings";
import RemoveFromWatchlistButton from "@/components/RemoveFromWatchlistButton";
import MinFreeMarginNotice from "@/components/MinFreeMarginNotice";
import {
  checkNewTradeMarginRules,
  isNewTradeMarginBlocked,
  needsMinFreeMarginForNewTrade,
} from "@/lib/minFreeMarginTrade";
import { computeOrderTotalRequired, resolveShortOptionType, resolveTradingSegment, normalizeLeverageOptionType, resolveOrderBonusUsed, resolveOrderMainRequired } from "@/lib/leverageMargin";
import { resolveMarketLotSize } from "@/lib/marketLotSize";
import { resolveWatchlistOptionType } from "@/lib/watchlistItem";
import { useFreeMargin } from "@/hooks/useFreeMargin";
import { useOrderCharges } from "@/hooks/useOrderCharges";
import {
  BTN_BUY,
  BTN_SELL,
  INPUT_CLASS,
  ORDER_TAB_ACTIVE,
  ORDER_TAB_INACTIVE,
  ORDER_TAB_WRAP,
  SIDE_BUY_PILL,
  SIDE_SELL_PILL,
} from "@/lib/tradeUi";
import { useSubscription } from "@/context/SubscriptionContext";
import { dispatchWalletRefresh } from "@/lib/walletRefresh";
import { usePanelResize, ResizeHandle } from "@/components/usePanelResize";
import { fetchOptionHedgeCheck } from "@/lib/optionHedge";
import {
  OPTION_LOT_STEP,
  parseOptionLots,
  formatOptionLots,
  isValidLotStep,
  isAllowedLotInput,
  LOT_STEP_ERROR,
  resolveInstrumentLotSize,
  snapToLotStep,
  resolveMinOpenLots,
} from "@/lib/optionLots";
import { fetchMarketStatus, marketStatusBannerText } from "@/lib/marketStatusClient";
import { marketSegmentForInstrument } from "@/lib/marketSegment";

const API_BASE = "";
const ORDER_TABS = ["Market Order", "Limit Order"];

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

export default function WatchlistTradePanel({ selection, watchlistRowId = null, onRemoved }) {
  const router = useRouter();
  const settings = useAppSettings();
  const ltpMode = useIsLtpTradingMode();
  const bidLower = ltpMode ? "LTP" : "bid";
  const askLower = ltpMode ? "LTP" : "ask";
  const bidLabel = ltpMode ? "LTP" : "Bid";
  const askLabel = ltpMode ? "LTP" : "Ask";
  const authToken = typeof window !== "undefined" ? localStorage.getItem("token") : "";
  const leverageSettings = useLeverageSettings(authToken);
  const { requirePremium, openUpgrade, limitGttEnabled } = useSubscription();
  const { getLtp, getBid, getAsk, getChange, getChangePct } = useLtp();
  const { freeMargin, bonusWalletBalance, bonusUsagePercent, loading: freeMarginLoading } = useFreeMargin(authToken);
  const bonusInfo = { bonus_wallet_balance: bonusWalletBalance, bonus_usage_percent: bonusUsagePercent };

  const [side, setSide] = useState("BUY");
  const [orderTab, setOrderTab] = useState(ORDER_TABS[0]);
  const [qtyStr, setQtyStr] = useState("1");
  const [triggerPrice, setTriggerPrice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [hedgeWarning, setHedgeWarning] = useState("");
  const [showSuccess, setShowSuccess] = useState(false);
  const [resolvedStock, setResolvedStock] = useState(null);
  const [resolvedLots, setResolvedLots] = useState(null);
  const [resolvedOptionInst, setResolvedOptionInst] = useState(null);
  const [longPosition, setLongPosition] = useState(null);
  const [shortPosition, setShortPosition] = useState(null);
  const [sellMargin, setSellMargin] = useState(null);
  const [buyMargin, setBuyMargin] = useState(null);
  const [marketBuyMargin, setMarketBuyMargin] = useState(null);
  const [marginLoading, setMarginLoading] = useState(false);
  const [canOpenMarket, setCanOpenMarket] = useState(true);
  const [marketMessage, setMarketMessage] = useState("");
  const marginLoadedRef = useRef(false);

  const trade = selection?.trade;
  const isLimit = orderTab === "Limit Order";
  const isOption = trade?.kind === "option";

  useEffect(() => {
    setSide("BUY");
    setOrderTab(ORDER_TABS[0]);
    setQtyStr("1");
    setTriggerPrice("");
    setError("");
    setHedgeWarning("");
    setShowSuccess(false);
    setLongPosition(null);
    setShortPosition(null);
    setSellMargin(null);
    setBuyMargin(null);
    marginLoadedRef.current = false;
    if (trade?.kind === "stock") setResolvedStock(trade.instrument || null);
    else setResolvedStock(null);
    if (trade?.kind === "lots") setResolvedLots(trade.instrument || null);
    else setResolvedLots(null);
    setResolvedOptionInst(null);
  }, [selection?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!limitGttEnabled && orderTab === "Limit Order") setOrderTab("Market Order");
  }, [limitGttEnabled, orderTab]);

  useEffect(() => {
    if (!trade) {
      setCanOpenMarket(true);
      setMarketMessage("");
      return;
    }
    let segment = "equity";
    let instrumentId = null;
    if (trade.kind === "lots") {
      const m = String(trade.market || resolvedLots?.market || "crypto").toLowerCase();
      segment = m === "stocks" ? "us_stocks" : m;
      if (["forex", "comex", "indices", "us_stocks"].includes(segment)) {
        instrumentId = resolvedLots?.id ?? trade.instrument?.id ?? trade.coin?.id ?? null;
      }
    } else if (trade.kind === "stock") {
      segment = isUsStock(resolvedStock || trade.instrument) ? "us_stocks" : "equity";
      if (segment === "us_stocks") {
        instrumentId = resolvedStock?.id ?? trade.instrument?.id ?? null;
      }
    } else if (trade.kind === "option") {
      segment = marketSegmentForInstrument(resolvedOptionInst || trade.instrument);
      if (segment === "equity" && String(trade.option?.instrumentType || "").toLowerCase() === "mcx") {
        segment = "mcx";
      }
    }
    let cancelled = false;
    fetchMarketStatus(segment, API_BASE || undefined, { instrumentId }).then((d) => {
      if (cancelled) return;
      setCanOpenMarket(!!d.canOpen);
      setMarketMessage(marketStatusBannerText(d));
    });
    return () => { cancelled = true; };
  }, [trade, resolvedStock, resolvedLots, resolvedOptionInst, selection?.key]);

  // Resolve stock / US stock
  useEffect(() => {
    if (!trade || trade.kind !== "stock") return;
    const inst = trade.instrument;
    const tok = String(inst?.instrument_token || "").trim();
    const listUrl = isUsStock(inst) ? "/api/us-stocks-instruments" : "/api/instruments";
    let cancelled = false;
    fetch(listUrl)
      .then((r) => safeJson(r, {}))
      .then((d) => {
        if (cancelled) return;
        const list = d.instruments || [];
        const bare = tok.replace(/^(stocks|us_stocks):/i, "");
        let found = tok
          ? list.find((row) => {
              const rowTok = String(row.instrument_token || row.instrumentToken || "").trim();
              const rowBare = rowTok.replace(/^(stocks|us_stocks):/i, "");
              return rowTok === tok || rowBare === bare || rowTok === bare;
            })
          : null;
        if (!found && inst?.id) found = list.find((row) => String(row.id) === String(inst.id));
        if (!found) {
          setResolvedStock(inst);
          return;
        }
        if (isUsStock(inst)) {
          setResolvedStock({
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
          setResolvedStock({
            id: found.id,
            name: found.name || inst.name,
            instrument_token: found.instrument_token || found.instrumentToken || tok,
            spreadDeviation: found.spreadDeviation ?? found.spread_deviation ?? inst.spreadDeviation ?? 0,
            minQty: Math.max(1, Number(found.min_qty ?? found.minQty) || 1),
          });
        }
      })
      .catch(() => {
        if (!cancelled) setResolvedStock(inst);
      });
    return () => {
      cancelled = true;
    };
  }, [trade]);

  // Resolve lots markets
  useEffect(() => {
    if (!trade || trade.kind !== "lots") return;
    const coin = trade.instrument;
    const market = trade.market || "crypto";
    const endpoints = {
      crypto: "/api/crypto-instruments",
      forex: "/api/forex-instruments",
      comex: "/api/comex-instruments",
      indices: "/api/indices-instruments",
    };
    const url = endpoints[market];
    if (!url) {
      setResolvedLots(coin);
      return;
    }
    const tok = String(coin?.instrumentToken || "").trim();
    const sym = String(coin?.symbol || tok.replace(/^(crypto|forex|comex|indices|stocks):/i, "") || "").trim();
    let cancelled = false;
    fetch(url)
      .then((r) => safeJson(r, {}))
      .then((d) => {
        if (cancelled) return;
        const found = (d.instruments || []).find((row) => {
          const rowTok = String(row.instrumentToken || row.instrument_token || "").trim();
          const rowSym = String(row.symbol || "").trim();
          const rowBare = rowTok.replace(/^(crypto|forex|comex|indices|stocks):/i, "");
          return (
            (tok && (rowTok === tok || rowBare === tok.replace(/^(crypto|forex|comex|indices|stocks):/i, ""))) ||
            (sym && rowSym.toUpperCase() === sym.toUpperCase()) ||
            (coin?.id && String(row.id) === String(coin.id))
          );
        });
        if (!found) {
          setResolvedLots(coin);
          return;
        }
        setResolvedLots({
          ...coin,
          id: found.id,
          name: found.name || coin.name,
          symbol: found.symbol || coin.symbol,
          instrumentToken:
            found.instrumentToken ||
            found.instrument_token ||
            (market === "crypto" ? `crypto:${found.symbol}` : tok) ||
            tok,
          lotSize: found.lotSize ?? found.lot_size ?? coin.lotSize ?? 1,
          minLots: found.minLots ?? found.min_lots ?? coin.minLots ?? 1,
          spreadDeviation: found.spreadDeviation ?? found.spread_deviation ?? coin.spreadDeviation ?? 0,
          market,
          segment: market,
        });
      })
      .catch(() => {
        if (!cancelled) setResolvedLots(coin);
      });
    return () => {
      cancelled = true;
    };
  }, [trade]);

  // Resolve full option instrument (lot sizes, sell_margin_atm, flags)
  useEffect(() => {
    if (!trade || trade.kind !== "option") return;
    const id = trade.instrument?.id || trade.option?.optionInstrumentId;
    if (!id) {
      setResolvedOptionInst(null);
      return;
    }
    let cancelled = false;
    fetch(`${API_BASE}/api/option-instruments`)
      .then((r) => safeJson(r, {}))
      .then((d) => {
        if (cancelled) return;
        const found = (d.instruments || []).find((i) => String(i.id) === String(id));
        setResolvedOptionInst(found || { id: Number(id) });
      })
      .catch(() => {
        if (!cancelled) setResolvedOptionInst({ id: Number(id) });
      });
    return () => {
      cancelled = true;
    };
  }, [trade]);

  // Option positions for buy/sell netting (exit + open)
  useEffect(() => {
    if (!trade || trade.kind !== "option" || !authToken) {
      setLongPosition(null);
      setShortPosition(null);
      return;
    }
    const tok = trade.option?.instrumentToken;
    if (!tok) return;
    fetch(`${API_BASE}/api/user/positions`, { headers: { Authorization: `Bearer ${authToken}` } })
      .then((r) => safeJson(r, {}))
      .then((d) => {
        const positions = d.positions || [];
        const longPos = positions.find(
          (p) => String(p.instrumentToken) === String(tok) && (p.side === "BUY" || !p.side)
        );
        const shortPos = positions.find(
          (p) => String(p.instrumentToken) === String(tok) && p.side === "SELL"
        );
        setLongPosition(longPos || null);
        setShortPosition(shortPos || null);
      })
      .catch(() => {
        setLongPosition(null);
        setShortPosition(null);
      });
  }, [trade, authToken, selection?.key]);

  const ltpToken =
    trade?.kind === "stock"
      ? resolvedStock?.instrument_token || trade.instrument?.instrument_token
      : trade?.kind === "lots"
        ? resolvedLots?.instrumentToken || trade.instrument?.instrumentToken
        : trade?.option?.instrumentToken;

  useLtpTokens(ltpToken ? [String(ltpToken)] : []);

  const option = trade?.option;
  const optionTypeRaw = option?.type ?? option?.optionType;
  const optionType = normalizeLeverageOptionType(optionTypeRaw, {
    instrumentType: option?.instrumentType,
    strikeId: option?.strikeId,
  }) || resolveWatchlistOptionType(option) || optionTypeRaw;
  const sellOptionType = isOption
    ? resolveShortOptionType(optionType, resolvedOptionInst)
    : null;
  const isFutureOptionShort = sellOptionType === "FUT";
  const allowOptionSellLimit = !(isOption && side === "SELL" && !isFutureOptionShort);
  const lotSize = isOption
    ? Math.round(Number(resolveInstrumentLotSize(resolvedOptionInst, sellOptionType || optionType))) || 1
    : trade?.kind === "lots"
      ? resolveMarketLotSize(resolvedLots?.market || trade?.market || "crypto", resolvedLots)
      : 1;

  useEffect(() => {
    if (!allowOptionSellLimit && orderTab === "Limit Order") setOrderTab("Market Order");
  }, [allowOptionSellLimit, orderTab]);

  useEffect(() => {
    if (!isOption || !authToken) {
      setHedgeWarning("");
      return;
    }
    const ot = String(optionType || "").toUpperCase();
    const oid = resolvedOptionInst?.id || option?.optionInstrumentId;
    const sid = option?.strikeId;
    if (!oid || !sid || (ot !== "CE" && ot !== "PE")) {
      setHedgeWarning("");
      return;
    }
    let cancelled = false;
    fetchOptionHedgeCheck({
      token: authToken,
      optionInstrumentId: oid,
      strikeId: sid,
      optionType: ot,
    }).then((r) => {
      if (!cancelled) setHedgeWarning(r.blocked ? r.message || "" : "");
    });
    return () => {
      cancelled = true;
    };
  }, [
    isOption,
    authToken,
    optionType,
    resolvedOptionInst?.id,
    option?.optionInstrumentId,
    option?.strikeId,
    selection?.key,
  ]);

  const ltpRaw = ltpToken ? getLtp(String(ltpToken)) : null;
  const spread = trade
    ? trade.kind === "stock"
      ? readSpreadDeviation(resolvedStock)
      : trade.kind === "lots"
        ? readSpreadDeviation(resolvedLots)
        : resolveQuoteSpread({
            ltp: ltpRaw,
            instrument: resolvedOptionInst,
            option,
            appSettings: settings,
          })
    : 0;

  const sideKey = side === "BUY" ? "BUY" : "SELL";
  const ltpVal = marketPriceWithSpread(ltpRaw, spread, sideKey, settings);
  const priceNum = ltpVal != null && !isNaN(Number(ltpVal)) ? Number(ltpVal) : 0;
  const qtyNum = isOption ? parseOptionLots(qtyStr) : parseInt(qtyStr, 10) || 0;
  const triggerPriceNum = Number(triggerPrice);
  const limitPriceNum = triggerPriceNum > 0 && Number.isFinite(triggerPriceNum) ? triggerPriceNum : 0;
  const orderPriceNum = isLimit ? limitPriceNum : priceNum;

  const longLots = Number(longPosition?.lots) || 0;
  const shortLots = Number(shortPosition?.lots) || 0;
  const sellExitLots =
    isOption && side === "SELL" ? (isLimit ? 0 : qtyNum > 0 ? Math.min(qtyNum, longLots) : 0) : 0;
  const buyExitLots =
    isOption && side === "BUY" ? (qtyNum > 0 ? Math.min(qtyNum, shortLots) : 0) : 0;
  const exitLots = sellExitLots;
  const openLots =
    isOption && side === "SELL"
      ? isLimit
        ? Math.max(0, qtyNum)
        : Math.max(0, qtyNum - sellExitLots)
      : isOption && side === "BUY"
        ? Math.max(0, qtyNum - buyExitLots)
        : qtyNum;

  const opensNewExposure = needsMinFreeMarginForNewTrade({
    side,
    tradeKind: trade?.kind,
    isOption,
    isLimit,
    openLots,
  });

  let currency = "₹";
  let segment = "stocks";
  let minQty = 1;
  let turnover = 0;

  if (trade?.kind === "stock") {
    currency = stockCurrency(resolvedStock);
    segment = stockSegment(resolvedStock);
    minQty = Math.max(1, Number(resolvedStock?.minQty ?? resolvedStock?.min_qty) || 1);
    turnover = qtyNum > 0 && orderPriceNum > 0 ? qtyNum * orderPriceNum : 0;
  } else if (trade?.kind === "lots") {
    const market = resolvedLots?.market || trade.market || "crypto";
    currency = market === "forex" ? "" : "₹";
    segment = market;
    minQty = Math.max(1, Number(resolvedLots?.minLots) || 1);
    turnover = qtyNum > 0 && orderPriceNum > 0 ? qtyNum * lotSize * orderPriceNum : 0;
  } else if (isOption) {
    currency = "₹";
    const marginOptionType = side === "SELL" ? sellOptionType : optionType;
    segment = resolveTradingSegment({ instrument: resolvedOptionInst, optionType: marginOptionType });
    minQty = resolveMinOpenLots(resolvedOptionInst?.min_lots ?? resolvedOptionInst?.minLots);
    turnover = openLots > 0 && orderPriceNum > 0 ? openLots * lotSize * orderPriceNum : 0;
  }

  // Option sell → fixed-per-lot margin API (CE/PE); buy → buy-margin API
  const fetchOptionMargin = useCallback(() => {
    if (!isOption || !resolvedOptionInst?.id || openLots <= 0 || orderPriceNum <= 0) {
      setSellMargin(null);
      setBuyMargin(null);
      marginLoadedRef.current = false;
      setMarginLoading(false);
      return;
    }
    if (!marginLoadedRef.current) setMarginLoading(true);
    const path =
      side === "SELL"
        ? `${API_BASE}/api/option-instruments/${resolvedOptionInst.id}/sell-margin?`
        : `${API_BASE}/api/option-instruments/${resolvedOptionInst.id}/buy-margin?`;
    const typeParam = side === "SELL" ? sellOptionType : optionType;
    fetch(
      path +
        new URLSearchParams({
          lots: String(openLots),
          price: String(orderPriceNum),
          optionType: String(typeParam || ""),
        }),
      { headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} }
    )
      .then((r) => safeJson(r, {}))
      .then((d) => {
        if (d.error) {
          setSellMargin(null);
          setBuyMargin(null);
          return;
        }
        marginLoadedRef.current = true;
        if (side === "SELL") {
          setSellMargin(d);
          setBuyMargin(null);
        } else {
          setBuyMargin(d);
          setSellMargin(null);
        }
      })
      .catch(() => {
        setSellMargin(null);
        setBuyMargin(null);
      })
      .finally(() => setMarginLoading(false));
  }, [
    isOption,
    resolvedOptionInst?.id,
    openLots,
    orderPriceNum,
    side,
    sellOptionType,
    optionType,
    authToken,
  ]);

  useEffect(() => {
    if (!isOption) return;
    const t = setTimeout(() => fetchOptionMargin(), 350);
    return () => clearTimeout(t);
  }, [isOption, fetchOptionMargin]);

  const fetchMarketMargin = useCallback(() => {
    if (isOption || !authToken || orderPriceNum <= 0 || qtyNum <= 0) {
      setMarketBuyMargin(null);
      return;
    }
    let market;
    let instrumentId;
    if (trade?.kind === "stock" && resolvedStock?.id) {
      if (!isLimit) {
        setMarketBuyMargin(null);
        return;
      }
      market = isUsStock(resolvedStock) ? "us_stocks" : "stocks";
      instrumentId = resolvedStock.id;
    } else if (trade?.kind === "lots" && resolvedLots?.id) {
      market = resolvedLots.market || trade.market || "crypto";
      instrumentId = resolvedLots.id;
    } else {
      setMarketBuyMargin(null);
      return;
    }
    const params = new URLSearchParams({
      market,
      instrumentId: String(instrumentId),
      lots: String(qtyNum),
      price: String(orderPriceNum),
    });
    if (side === "SELL") params.set("side", "sell");
    fetch(`${API_BASE}/api/user/market/buy-margin?${params}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((r) => safeJson(r, {}))
      .then((d) => setMarketBuyMargin(d.error ? null : d))
      .catch(() => setMarketBuyMargin(null));
  }, [isOption, isLimit, orderPriceNum, qtyNum, authToken, side, trade, resolvedStock, resolvedLots]);

  useEffect(() => {
    if (isOption) return;
    const t = setTimeout(() => fetchMarketMargin(), 350);
    return () => clearTimeout(t);
  }, [isOption, fetchMarketMargin]);

  useEffect(() => {
    marginLoadedRef.current = false;
  }, [side, selection?.key, isLimit]);

  const { charges: orderCharges } = useOrderCharges(
    turnover,
    side === "BUY" ? "buy" : "sell",
    { segment, token: authToken }
  );
  const fallbackBrokerage = orderCharges?.brokerage ?? 0;
  const fallbackMargin = computeOrderTotalRequired({
    turnover,
    settings: leverageSettings,
    segment,
    charges: fallbackBrokerage,
    instrument: isOption ? resolvedOptionInst : null,
    optionType: isOption ? (side === "SELL" ? sellOptionType : optionType) : null,
  });

  // Prefer option margin APIs; stocks/crypto keep leverage calc
  let leverage = fallbackMargin.leverage;
  let marginPortion = fallbackMargin.marginPortion;
  let totalRequired = fallbackMargin.totalRequired;
  let brokerage = fallbackBrokerage;
  let otherTaxes = 0;
  let marginMode = null;
  let perLotFixed = null;
  let grossMargin = null;

  if (isOption && side === "SELL") {
    if (openLots <= 0) {
      leverage = undefined;
      marginPortion = 0;
      totalRequired = 0;
      brokerage = 0;
    } else if (sellMargin) {
      marginMode = sellMargin.marginMode;
      perLotFixed = sellMargin.perLotFixed;
      grossMargin = sellMargin.grossMargin;
      leverage = sellMargin.marginMode === "fixed_per_lot" ? undefined : sellMargin.leverage;
      marginPortion = sellMargin.margin ?? 0;
      totalRequired = sellMargin.totalRequired ?? 0;
      brokerage = sellMargin.brokerage ?? 0;
      otherTaxes = sellMargin.otherTaxes ?? 0;
    }
  } else if (isOption && side === "BUY" && buyMargin) {
    leverage = buyMargin.leverage;
    marginPortion = buyMargin.margin ?? 0;
    totalRequired = buyMargin.totalRequired ?? 0;
    brokerage = buyMargin.brokerage ?? 0;
    otherTaxes = buyMargin.otherTaxes ?? 0;
    turnover = buyMargin.turnover ?? turnover;
  } else if (trade?.kind === "lots" && marketBuyMargin) {
    leverage = marketBuyMargin.leverage;
    marginPortion = marketBuyMargin.marginRequired ?? marketBuyMargin.margin ?? fallbackMargin.marginPortion;
    totalRequired = marketBuyMargin.totalRequired ?? fallbackMargin.totalRequired;
    brokerage = marketBuyMargin.brokerage ?? fallbackBrokerage;
    otherTaxes = marketBuyMargin.otherTaxes ?? 0;
  } else if (!isOption && isLimit && marketBuyMargin) {
    leverage = marketBuyMargin.leverage;
    marginPortion = marketBuyMargin.marginRequired ?? marketBuyMargin.margin ?? fallbackMargin.marginPortion;
    totalRequired = marketBuyMargin.totalRequired ?? fallbackMargin.totalRequired;
    brokerage = marketBuyMargin.brokerage ?? fallbackBrokerage;
  }

  const activeMarginPreview =
    isOption && side === "SELL" && openLots > 0
      ? sellMargin
      : isOption && side === "BUY" && buyMargin
        ? buyMargin
        : trade?.kind === "lots" && marketBuyMargin
          ? marketBuyMargin
        : !isOption && isLimit && marketBuyMargin
          ? marketBuyMargin
          : null;
  const mainRequired = resolveOrderMainRequired(activeMarginPreview, totalRequired, bonusInfo);
  const bonusUsed = resolveOrderBonusUsed(activeMarginPreview, totalRequired, bonusInfo);
  const bonusUsagePercentDisplay = activeMarginPreview?.bonus_usage_percent ?? bonusUsagePercent;

  const tradeMarginRequired = opensNewExposure ? Math.max(0, Number(marginPortion) || 0) : 0;
  const minFreeBlocksTrade = isNewTradeMarginBlocked({
    freeMargin,
    marginRequired: tradeMarginRequired,
    settings,
    loading: freeMarginLoading,
    opensNewExposure,
  });

  const colResize = usePanelResize("horizontal", {
    min: 30,
    max: 70,
    defaultSize: 50,
    storageKey: "watchlist-trade-col",
    unit: "%",
  });

  if (!selection || !trade) {
    return (
      <div className="flex h-full min-h-0 flex-col items-center justify-center gap-1 bg-zinc-50/60 px-6 text-center dark:bg-zinc-900/30">
        <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">Order ticket</p>
        <p className="text-[11px] text-zinc-500">Select a watchlist item to buy or sell.</p>
      </div>
    );
  }

  const displayPrice = priceNum > 0 ? fmt(priceNum) : "—";
  const qtyLabel = trade.kind === "lots" || isOption ? "Lots" : "Quantity";

  const optionMarginReady =
    !isOption ||
    openLots <= 0 ||
    (side === "SELL" ? sellMargin != null && !marginLoading : buyMargin != null && !marginLoading) ||
    (side === "BUY" && !isLimit && buyMargin == null && !marginLoading); // allow buy with fallback briefly

  const canSubmit = (() => {
    if (submitting) return false;
    if (!canOpenMarket) return false;
    if (isLimit && !limitGttEnabled) return false;
    if (minFreeBlocksTrade) return false;
    if (isOption) {
      if (hedgeWarning) return false;
      if (!resolvedOptionInst?.id) return false;
      if (!isValidLotStep(qtyNum)) return false;
      if (side === "BUY" && openLots > 0 && openLots < minQty) return false;
      if (side === "SELL" && openLots > 0 && openLots < minQty) return false;
      if (isLimit) {
        if (!(limitPriceNum > 0)) return false;
        if (side === "SELL" && openLots <= 0) return false;
        if (side === "BUY" && (buyMargin == null || marginLoading)) return false;
        if (side === "SELL" && openLots > 0 && (sellMargin == null || marginLoading)) return false;
      } else {
        if (priceNum <= 0) return false;
        if (side === "SELL" && openLots > 0 && (sellMargin == null || marginLoading)) return false;
      }
      return true;
    }
    if (
      !(trade.kind === "stock" ? resolvedStock?.id : resolvedLots?.id)
    )
      return false;
    if (qtyNum < minQty) return false;
    if (isLimit) {
      if (!(limitPriceNum > 0)) return false;
      if (!marketBuyMargin) return false;
    } else if (priceNum <= 0) return false;
    return true;
  })();

  const submit = async () => {
    if (!requirePremium()) return;
    setError("");
    if (!canOpenMarket) {
      setError(marketMessage || "Market closed for new trades.");
      return;
    }
    if (isLimit && !limitGttEnabled) {
      setError("Limit, GTT and SL/TP orders are disabled for your account.");
      return;
    }
    if (opensNewExposure) {
      const minCheck = checkNewTradeMarginRules({
        freeMargin,
        marginRequired: tradeMarginRequired,
        settings,
        opensNewExposure,
      });
      if (!minCheck.ok) {
        setError(minCheck.error);
        return;
      }
    }

    if (isOption) {
      if (!isValidLotStep(qtyNum)) {
        setError(LOT_STEP_ERROR);
        return;
      }
      if (side === "BUY" && openLots > 0 && openLots < minQty) {
        setError(`Minimum buy quantity is ${minQty} lots`);
        return;
      }
      if (side === "SELL" && openLots > 0 && openLots < minQty) {
        setError(`Minimum sell quantity is ${minQty} lots`);
        return;
      }
      if (isLimit) {
        if (!allowOptionSellLimit && side === "SELL") {
          setError("Limit orders are disabled for option selling. Use market order.");
          return;
        }
        if (!(limitPriceNum > 0)) {
          setError("Enter a valid trigger price");
          return;
        }
        if (side === "BUY" && priceNum > 0 && limitPriceNum >= priceNum) {
          setError(`Trigger must be lower than current ${askLower} (₹${fmt(priceNum)})`);
          return;
        }
        if (side === "SELL" && priceNum > 0 && limitPriceNum <= priceNum) {
          setError(`Trigger must be higher than current ${bidLower} (₹${fmt(priceNum)})`);
          return;
        }
        if (side === "SELL" && openLots <= 0) {
          setError("Enter lots to open a short on limit");
          return;
        }
      } else if (priceNum <= 0) {
        setError(
          side === "SELL"
            ? `${bidLabel} price not available. Try again when market is open.`
            : `${askLabel} price not available. Try again when market is open.`
        );
        return;
      }
      if (side === "SELL" && openLots > 0 && sellMargin == null) {
        setError("Margin calculation not available. Please try again.");
        return;
      }

      const instrumentId = resolvedOptionInst?.id || option?.optionInstrumentId;
      const isNonStrike = optionType === "FUT" || optionType === "IDX";
      if (!option?.instrumentToken || !option?.displayName || !instrumentId || !optionType) {
        setError("Instrument data incomplete. Re-add from Markets.");
        return;
      }
      if (!isNonStrike && (option.strikeId == null || option.strikePrice == null)) {
        setError("Strike data missing. Re-add from the option chain.");
        return;
      }

      if (optionType === "CE" || optionType === "PE") {
        const hedge = await fetchOptionHedgeCheck({
          token: authToken,
          optionInstrumentId: Number(instrumentId),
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
      try {
        const endpoint =
          side === "BUY"
            ? isLimit
              ? `${API_BASE}/api/user/options/gtt`
              : `${API_BASE}/api/user/options/buy`
            : isLimit
              ? `${API_BASE}/api/user/options/gtt/sell-open`
              : `${API_BASE}/api/user/options/sell`;
        const body = isLimit
          ? {
              instrumentToken: option.instrumentToken,
              displayName: option.displayName,
              optionInstrumentId: Number(instrumentId),
              strikeId: option.strikeId,
              strikePrice: option.strikePrice,
              optionType,
              lots: qtyNum,
              triggerPrice: limitPriceNum,
            }
          : {
              instrumentToken: option.instrumentToken,
              displayName: option.displayName,
              optionInstrumentId: Number(instrumentId),
              strikeId: option.strikeId,
              strikePrice: option.strikePrice,
              optionType,
              lots: qtyNum,
              price: priceNum,
            };
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
          body: JSON.stringify(body),
        });
        const data = await safeJson(res, {});
        if (!res.ok) {
          if (data.code === "PREMIUM_REQUIRED") openUpgrade();
          else setError(data.error || "Order failed");
          return;
        }
        if (isLimit) dispatchWalletRefresh();
        setShowSuccess(true);
        playSuccessSound();
        setTimeout(
          () => router.push(isLimit ? "/dashboard/portfolio?tab=pending" : "/dashboard/portfolio"),
          1400
        );
      } catch {
        setError("Network error");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Stocks / crypto / forex …
    if (qtyNum < minQty) {
      setError(`Minimum quantity is ${minQty}`);
      return;
    }
    if (isLimit) {
      if (!(limitPriceNum > 0)) {
        setError("Enter a valid trigger price");
        return;
      }
      if (side === "BUY" && priceNum > 0 && limitPriceNum >= priceNum) {
        setError(`Trigger must be lower than current ${askLower} (${currency}${fmt(priceNum)})`);
        return;
      }
      if (side === "SELL" && priceNum > 0 && limitPriceNum <= priceNum) {
        setError(`Trigger must be higher than current ${bidLower} (${currency}${fmt(priceNum)})`);
        return;
      }
    } else if (priceNum <= 0) {
      setError("Live price not available. Try again when market is open.");
      return;
    }

    setSubmitting(true);
    try {
      let res;
      if (trade.kind === "stock") {
        const inst = resolvedStock;
        if (!inst?.id) {
          setError("Instrument not found. Re-add from Markets.");
          return;
        }
        if (side === "BUY") {
          if (isLimit) {
            res = await fetch(`${API_BASE}/api/user/market/gtt`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
              body: JSON.stringify({
                market: isUsStock(inst) ? "us_stocks" : "stocks",
                instrumentId: Number(inst.id),
                lots: qtyNum,
                triggerPrice: limitPriceNum,
              }),
            });
          } else {
            const body = isUsStock(inst)
              ? { usStockInstrumentId: Number(inst.id), quantity: qtyNum, price: priceNum }
              : { instrumentId: Number(inst.id), quantity: qtyNum, price: priceNum };
            res = await fetch(`${API_BASE}/api/user/stocks/buy`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
              body: JSON.stringify(body),
            });
          }
        } else if (isLimit) {
          res = await fetch(`${API_BASE}/api/user/market/gtt/sell-open`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
            body: JSON.stringify({
              market: isUsStock(inst) ? "us_stocks" : "stocks",
              instrumentId: Number(inst.id),
              lots: qtyNum,
              triggerPrice: limitPriceNum,
            }),
          });
        } else {
          const body = isUsStock(inst)
            ? { usStockInstrumentId: Number(inst.id), quantity: qtyNum, price: priceNum }
            : { instrumentId: Number(inst.id), quantity: qtyNum, price: priceNum };
          res = await fetch(`${API_BASE}/api/user/stocks/sell`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
            body: JSON.stringify(body),
          });
        }
      } else {
        const coin = resolvedLots;
        const market = coin?.market || trade.market || "crypto";
        if (!coin?.id) {
          setError("Instrument not found. Re-add from Markets.");
          return;
        }
        const endpoint =
          side === "BUY"
            ? isLimit
              ? `${API_BASE}/api/user/market/gtt`
              : `${API_BASE}/api/user/market/buy`
            : isLimit
              ? `${API_BASE}/api/user/market/gtt/sell-open`
              : `${API_BASE}/api/user/market/sell`;
        res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
          body: JSON.stringify(
            isLimit
              ? { market, instrumentId: coin.id, lots: qtyNum, triggerPrice: limitPriceNum }
              : { market, instrumentId: coin.id, lots: qtyNum, price: priceNum }
          ),
        });
      }

      const data = await safeJson(res, {});
      if (!res.ok) {
        if (data.code === "PREMIUM_REQUIRED") openUpgrade();
        else setError(data.error || "Order failed");
        return;
      }
      if (isLimit) dispatchWalletRefresh();
      setShowSuccess(true);
      playSuccessSound();
      setTimeout(
        () => router.push(isLimit ? "/dashboard/portfolio?tab=pending" : "/dashboard/portfolio"),
        1400
      );
    } catch {
      setError("Network error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden bg-card">
      <AnimatePresence>
        {showSuccess && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-white/95 dark:bg-card/95"
          >
            <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-emerald-100">
              <Check className="size-6 text-emerald-600" strokeWidth={3} />
            </div>
            <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">Order placed</p>
            <p className="text-[11px] text-zinc-500">Opening portfolio…</p>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="shrink-0 border-b border-zinc-100/80 px-3 py-2.5 dark:border-zinc-800/60">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-[13px] font-bold leading-snug tracking-[-0.02em] text-[#0B1220] dark:text-zinc-100">
              {selection.displayName}
            </p>
            <p className="mt-0.5 text-[10px] font-medium text-zinc-400">
              {selection.segment} · {isLimit ? "Limit" : "Market"}
              {isOption && side === "SELL" && exitLots > 0 ? ` · Exit ${exitLots}` : ""}
              {isOption && side === "SELL" && openLots > 0 ? ` · Short ${openLots}` : ""}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {watchlistRowId ? (
              <RemoveFromWatchlistButton
                watchlistId={watchlistRowId}
                variant="toolbar"
                onRemoved={onRemoved}
              />
            ) : null}
            <div className={ORDER_TAB_WRAP}>
              <button
                type="button"
                onClick={() => {
                  setSide("BUY");
                  setError("");
                }}
                className={side === "BUY" ? SIDE_BUY_PILL : ORDER_TAB_INACTIVE}
              >
                BUY
              </button>
              <button
                type="button"
                onClick={() => {
                  setSide("SELL");
                  setError("");
                }}
                className={side === "SELL" ? SIDE_SELL_PILL : ORDER_TAB_INACTIVE}
              >
                SELL
              </button>
            </div>
          </div>
        </div>
      </div>

      <div ref={colResize.containerRef} className="flex min-h-0 flex-1 overflow-hidden">
        <div
          className="flex min-h-0 min-w-0 flex-col overflow-y-auto overscroll-contain p-2.5"
          style={{ width: `${colResize.size}%`, WebkitOverflowScrolling: "touch" }}
        >
          <div className="flex flex-col gap-2">
            <QuoteDepthRow
              ltp={ltpRaw}
              spreadDeviation={spread}
              currency={currency || "₹"}
              change={ltpToken ? getChange(String(ltpToken)) : null}
              changePct={ltpToken ? getChangePct(String(ltpToken)) : null}
            />

            <div className={ORDER_TAB_WRAP}>
              {ORDER_TABS.filter(
                (tab) =>
                  tab !== "Limit Order" ||
                  (limitGttEnabled && allowOptionSellLimit)
              ).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setOrderTab(tab);
                    setError("");
                  }}
                  className={orderTab === tab ? ORDER_TAB_ACTIVE : ORDER_TAB_INACTIVE}
                >
                  {tab}
                </button>
              ))}
            </div>

            {isOption && side === "SELL" && isLimit && (
              <p className="text-[10px] text-zinc-500">Limit sell opens a short only. Exit longs via Portfolio SL/TP.</p>
            )}

            {isLimit && (
              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                  Trigger price
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.05"
                  value={triggerPrice}
                  onChange={(e) => setTriggerPrice(e.target.value)}
                  onWheel={(e) => e.target.blur()}
                  placeholder={side === "BUY" ? `Below ${askLower}` : `Above ${bidLower}`}
                  className={`${INPUT_CLASS} !px-2.5 !py-1.5`}
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                {qtyLabel}
              </label>
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={qtyStr}
                onChange={(e) => {
                  const val = e.target.value;
                  if (isOption) {
                    if (isAllowedLotInput(val)) setQtyStr(val);
                  } else {
                    setQtyStr(val.replace(/\D/g, ""));
                  }
                }}
                onBlur={() => {
                  if (isOption) setQtyStr((prev) => formatOptionLots(prev || OPTION_LOT_STEP));
                }}
                placeholder={String(minQty)}
                className={`${INPUT_CLASS} !px-2.5 !py-1.5`}
              />
              <p className="mt-0.5 text-[10px] text-zinc-400">
                {isOption
                  ? side === "SELL" && exitLots > 0 && openLots === 0
                    ? `Exit from 0.1 lots · Open short min ${minQty} · Lot size ${lotSize}`
                    : `Min open ${minQty} · 0.1 lot steps · Lot size ${lotSize}`
                  : `Min ${minQty}`}
              </p>
            </div>
          </div>
        </div>

        <ResizeHandle axis="horizontal" isDragging={colResize.isDragging} {...colResize.handleProps} />

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div
            className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-2.5"
            style={{ WebkitOverflowScrolling: "touch" }}
          >
            <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">Margin</p>

            {isOption && side === "SELL" && exitLots > 0 && (
              <p className="text-[10px] text-emerald-700 dark:text-emerald-400">
                Exiting {exitLots} lot(s) of your long
                {openLots > 0 ? ` · remaining ${openLots} open short` : ""}.
              </p>
            )}

            {isOption && side === "SELL" && openLots > 0 && marginMode === "fixed_per_lot" && perLotFixed != null && (
              <p className="text-[10px] leading-snug text-zinc-500">
                Fixed margin/lot: ₹{fmt(perLotFixed)} × {openLots} = ₹{fmt(grossMargin)}
              </p>
            )}

            {isOption && side === "SELL" && openLots > 0 && marginLoading && !sellMargin ? (
              <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                <Loader2 className="size-3.5 animate-spin" /> Calculating sell margin…
              </div>
            ) : isOption && side === "SELL" && openLots === 0 && exitLots > 0 ? (
              <FreeMarginStrip freeMargin={freeMargin} loading={freeMarginLoading} currency="₹" />
            ) : (
              <>
                {Number(leverage) > 1 && turnover > 0 && marginMode !== "fixed_per_lot" && (
                  <p className="text-[10px] leading-snug text-zinc-500">
                    Exposure {currency}
                    {fmt(turnover)} ÷ {leverage}x = margin {currency}
                    {fmt(marginPortion)}
                  </p>
                )}
                <OrderMarginSummary
                  currency={currency || "₹"}
                  rows={[
                    {
                      label: "Exposure",
                      value:
                        isOption && side === "SELL" && openLots > 0 && marginMode === "fixed_per_lot"
                          ? `${openLots} lot(s) × ₹${fmt(perLotFixed)} = ₹${fmt(grossMargin)}`
                          : `${isOption ? openLots : qtyNum} × ${currency || ""}${
                              isLimit ? (limitPriceNum > 0 ? fmt(limitPriceNum) : "—") : displayPrice
                            } = ${currency || ""}${fmt(turnover)}`,
                    },
                    { label: "Est. required", value: totalRequired },
                  ]}
                  leverage={leverage}
                  brokerage={brokerage}
                  otherTaxes={otherTaxes}
                  totalMargin={totalRequired}
                  mainRequired={mainRequired}
                  bonusUsed={bonusUsed}
                  bonusUsagePercent={bonusUsagePercentDisplay}
                  bonusWalletBalance={bonusWalletBalance}
                  freeMargin={freeMargin}
                  freeMarginLoading={freeMarginLoading}
                />
              </>
            )}

            <MinFreeMarginNotice
              freeMargin={freeMargin}
              marginRequired={tradeMarginRequired}
              loading={freeMarginLoading}
              settings={settings}
              opensNewExposure={opensNewExposure}
              className="text-[11px]"
            />
            {hedgeWarning ? (
              <p className="text-[11px] font-medium text-amber-800">{hedgeWarning}</p>
            ) : null}
            {error && <p className="text-[11px] font-medium text-rose-600">{error}</p>}
            {!error && !canOpenMarket && (
              <p className="text-[11px] font-medium text-amber-700">
                {marketMessage || "Market closed for new trades."}
              </p>
            )}
            {!error && !isLimit && priceNum <= 0 && (
              <p className="text-[11px] font-medium text-amber-600">
                Waiting for live {side === "SELL" ? bidLower : askLower}…
              </p>
            )}
            {!error && isOption && side === "SELL" && openLots > 0 && !optionMarginReady && (
              <p className="text-[11px] font-medium text-amber-600">Calculating fixed sell margin…</p>
            )}
          </div>

          <div className="shrink-0 p-3">
            <button
              type="button"
              disabled={!canSubmit}
              onClick={submit}
              className={side === "BUY" ? BTN_BUY : BTN_SELL}
            >
              {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
              {isOption && side === "SELL" && exitLots > 0 && openLots === 0
                ? "EXIT POSITION"
                : `${side} ${isLimit ? "LIMIT" : "MARKET"}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

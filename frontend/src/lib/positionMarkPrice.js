import { closeExecutablePrice, closeOrderSide, resolveQuoteSpread } from "@/lib/spreadQuote";
import { isLtpTradingMode } from "@/lib/tradingPriceMode";

/**
 * Mark price for open P&L.
 * Bid/Ask mode: bid to close long, ask to close short (spread-adjusted).
 * LTP mode: raw LTP for display/PnL.
 */
export function positionMarkPrice(pos, { getLtp, getBid, getAsk, appSettings } = {}) {
  const token = pos.instrumentToken;
  const ltpMode = isLtpTradingMode(appSettings?.trading_price_mode);

  if (ltpMode) {
    const liveRaw = getLtp?.(token);
    if (liveRaw != null && Number.isFinite(Number(liveRaw)) && Number(liveRaw) > 0) {
      return Number(liveRaw);
    }
    const apiMark = pos.ltp ?? null;
    return apiMark != null && Number.isFinite(Number(apiMark)) && Number(apiMark) > 0
      ? Number(apiMark)
      : null;
  }

  const closeSide = closeOrderSide(pos.side);
  const liveBid = getBid?.(token);
  const liveAsk = getAsk?.(token);
  if (closeSide === "SELL" && liveBid != null && Number.isFinite(Number(liveBid)) && Number(liveBid) > 0) {
    return Number(liveBid);
  }
  if (closeSide === "BUY" && liveAsk != null && Number.isFinite(Number(liveAsk)) && Number(liveAsk) > 0) {
    return Number(liveAsk);
  }

  const liveRaw = getLtp?.(token);
  if (liveRaw != null && Number.isFinite(Number(liveRaw)) && Number(liveRaw) > 0) {
    const spread = resolveQuoteSpread({
      ltp: Number(liveRaw),
      instrument: pos,
      option: pos,
      appSettings,
    });
    const mark =
      closeExecutablePrice({
        ltp: Number(liveRaw),
        spreadDeviation: spread,
        positionSide: pos.side,
        option: pos,
        instrument: pos,
        appSettings,
      }) ?? Number(liveRaw);
    return mark;
  }
  const apiMark = pos.ltp ?? null;
  return apiMark != null && Number.isFinite(Number(apiMark)) && Number(apiMark) > 0
    ? Number(apiMark)
    : null;
}

export function computePositionPnl(pos, deps) {
  const mark = positionMarkPrice(pos, deps);
  if (mark == null || !Number.isFinite(Number(mark))) return null;

  if (pos.kind === "stock" || pos.quantity != null && pos.lots == null) {
    const qty = Number(pos.quantity) || 0;
    const avg = Number(pos.avgPrice) || 0;
    return pos.side === "SELL" ? (avg - mark) * qty : (mark - avg) * qty;
  }

  const lots = Number(pos.lots) || 0;
  const lotSize = Number(pos.lotSize) || 1;
  const qty = lots * lotSize;
  const avg = Number(pos.avgPrice) || 0;
  return pos.side === "SELL" ? (avg - mark) * qty : (mark - avg) * qty;
}

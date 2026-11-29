import { computeOrderTotalRequired, resolveTradingSegment } from "@/lib/leverageMargin";

/** True when position is intraday MIS (subject to carry / holding margin). */
export function isMisPosition(position) {
  const tag = String(position?.productTag || "").toUpperCase();
  const pt = String(position?.productType || "").toLowerCase();
  if (tag === "CNC" || tag === "NRML" || pt === "carry") return false;
  return tag === "MIS" || pt === "intraday" || !tag;
}

/** Carry (NRML) margin required to hold this MIS position overnight. */
export function computePositionHoldingMargin(position, settings) {
  if (!position || !settings || position.assetType === "crypto" || position.kind === "crypto") {
    return null;
  }
  if (!isMisPosition(position)) return null;

  const avg = Number(position.avgPrice) || 0;
  if (avg <= 0) return null;

  let turnover = 0;
  let segment = "options";
  let optionType = position.optionType;
  let instrument = null;

  if (position.assetType === "stock" || position.kind === "stock") {
    const qty = Math.abs(Number(position.quantity) || 0);
    if (qty <= 0) return null;
    turnover = avg * qty;
    segment = "stocks";
  } else {
    const lots = Math.abs(Number(position.lots) || 0);
    const lotSize = Number(position.lotSize) || 1;
    if (lots <= 0) return null;
    turnover = avg * lots * lotSize;
    segment = resolveTradingSegment({
      instrument: {
        is_mcx: position.isMcx || position.segment === "MCX",
        is_future: position.isFuture || optionType === "FUT",
        leverage_intraday: position.leverageIntraday,
        leverage_carry: position.leverageCarry,
      },
      optionType,
    });
    instrument = {
      is_mcx: position.isMcx || position.segment === "MCX",
      is_future: position.isFuture || optionType === "FUT",
      leverage_intraday: position.leverageIntraday,
      leverage_carry: position.leverageCarry,
    };
    if (position.side === "SELL") {
      // Short carry margin is exchange-specific; use intraday margin as conservative hint
      return Number(position.marginUsed) > 0 ? Number(position.marginUsed) : null;
    }
  }

  const { marginPortion } = computeOrderTotalRequired({
    turnover,
    settings,
    segment,
    charges: 0,
    productType: "carry",
    instrument,
  });
  return marginPortion;
}

/** Holding margin for a new buy order (MIS intraday). */
export function computeOrderHoldingMargin({ turnover, settings, segment, side, instrument = null }) {
  if (!settings || turnover <= 0) return null;
  if (side === "SELL") return null;
  const { marginPortion } = computeOrderTotalRequired({
    turnover,
    settings,
    segment,
    charges: 0,
    productType: "carry",
    instrument,
  });
  return marginPortion;
}

/** Shared trade navigation helpers for bottom sheets and market pages. */

import { resolveMarketLotSize } from "@/lib/marketLotSize";

export const INR_SYMBOL = "₹";

/** Price prefix in the user panel (forex pairs show no symbol). */
export function quoteCurrencyForMarket(market) {
  const m = String(market || "").toLowerCase();
  if (m === "forex") return "";
  return INR_SYMBOL;
}

export function tradeSegmentForMarket(market) {
  if (market === "stocks") return "us_stocks";
  if (market === "forex" || market === "comex" || market === "indices") return market;
  return "crypto";
}

export function mapUsStockToInstrument(inst) {
  return {
    id: inst.id,
    name: inst.name,
    instrument_token: inst.instrumentToken,
    spreadDeviation: inst.spreadDeviation ?? inst.spread_deviation ?? 0,
    minQty: Math.max(1, Number(inst.minLots ?? inst.min_lots) || 1),
    segment: "us_stocks",
    market: "us_stocks",
    currency: INR_SYMBOL,
  };
}

export function mapIntlToLotsCoin(inst, market) {
  return {
    id: inst.id,
    name: inst.name,
    symbol: inst.symbol,
    instrumentToken: inst.instrumentToken,
    lotSize: resolveMarketLotSize(market, inst),
    minLots: inst.minLots ?? 1,
    spreadDeviation: inst.spreadDeviation ?? inst.spread_deviation ?? 0,
    market: market || "crypto",
    segment: tradeSegmentForMarket(market),
  };
}

export function isLotsMarket(coin) {
  return !coin?.market || coin.market === "crypto" || coin.market === "forex" || coin.market === "comex" || coin.market === "indices";
}

export function isUsStock(instrument) {
  return instrument?.segment === "us_stocks" || instrument?.market === "us_stocks";
}

export function stockCurrency(_instrument) {
  return INR_SYMBOL;
}

export function stockSegment(instrument) {
  return isUsStock(instrument) ? "us_stocks" : "stocks";
}

/** NFO index instruments that trade via a separate futures row (no future_token on index expiry). */
export const INDEX_FUTURE_INSTRUMENT_ALT = {
  2: 9, // NIFTY 50 -> Nifty Fut
};

export function marketApiBase(coin) {
  return isLotsMarket(coin) ? "/api/user/market" : null;
}

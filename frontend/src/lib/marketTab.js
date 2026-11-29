const STORAGE_KEY = "marketReturnTab";

export const MARKET_TAB_IDS = [
  "overview",
  "stocks",
  "options",
  "mcx",
  "futures",
  "crypto",
  "forex",
  "comex",
  "indices",
  "us_stocks",
];

export function isValidMarketTab(tab) {
  return MARKET_TAB_IDS.includes(tab);
}

/** InternationalBottomSheet uses market="stocks" for US equities. */
export function marketTabFromMarket(market) {
  if (market === "stocks") return "us_stocks";
  if (market === "us_stocks") return "us_stocks";
  if (market === "forex") return "forex";
  if (market === "comex") return "comex";
  if (market === "indices") return "indices";
  if (market === "crypto") return "crypto";
  if (market === "options") return "options";
  if (market === "mcx") return "mcx";
  if (market === "futures") return "futures";
  return "stocks";
}

export function marketTabFromInstrument(instrument) {
  if (!instrument) return "stocks";
  if (instrument.segment === "us_stocks" || instrument.market === "us_stocks") return "us_stocks";
  return "stocks";
}

export function marketTabFromOptionInstrument(instrument) {
  if (!instrument) return "options";
  if (instrument.is_mcx || instrument.isMcx) return "mcx";
  if (instrument.is_future || instrument.isFuture) return "futures";
  return "options";
}

export function marketTabFromOptionSheet(option, instrument) {
  const type = option?.instrumentType;
  if (type === "future" || instrument?.is_future) return "futures";
  if (type === "mcx" || instrument?.is_mcx) return "mcx";
  if (type === "index") return "options";
  return marketTabFromOptionInstrument(instrument);
}

export function marketTabFromCoin(coin) {
  return marketTabFromMarket(coin?.market || "crypto");
}

export function storeMarketReturnTab(tab) {
  if (typeof window === "undefined" || !isValidMarketTab(tab)) return;
  sessionStorage.setItem(STORAGE_KEY, tab);
}

export function readMarketReturnTab() {
  if (typeof window === "undefined") return null;
  const tab = sessionStorage.getItem(STORAGE_KEY);
  return isValidMarketTab(tab) ? tab : null;
}

export function liveMarketHref(tab) {
  const resolved = isValidMarketTab(tab) ? tab : readMarketReturnTab() || "overview";
  return `/dashboard/live-market?tab=${encodeURIComponent(resolved)}`;
}

/**
 * Update the visible URL without a Next.js navigation.
 * router.replace(?tab=) remounts Suspense/useSearchParams and feels like a full page refresh on swipe.
 */
export function replaceMarketTabUrl(tab) {
  if (typeof window === "undefined" || !isValidMarketTab(tab)) return;
  const href = liveMarketHref(tab);
  try {
    window.history.replaceState(window.history.state, "", href);
  } catch {
    /* ignore */
  }
}

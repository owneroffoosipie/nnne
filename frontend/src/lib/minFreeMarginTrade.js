/** Admin floor: free margin must be ≥ this to open a new trade (0 = disabled). */
export function parseMinFreeMarginToTrade(settings) {
  const raw = settings?.min_free_margin_to_trade;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function isBelowMinFreeMarginToTrade(freeMargin, settings) {
  const min = parseMinFreeMarginToTrade(settings);
  if (min <= 0) return false;
  if (freeMargin == null || Number.isNaN(Number(freeMargin))) return true;
  return Number(freeMargin) < min;
}

export function minFreeMarginTradeMessage(freeMargin, settings) {
  const min = parseMinFreeMarginToTrade(settings);
  if (min <= 0) return null;
  const free = freeMargin != null && !Number.isNaN(Number(freeMargin)) ? Number(freeMargin) : null;
  if (free == null) {
    return `Minimum ₹${min.toLocaleString("en-IN")} free margin and trade margin required to open a new trade.`;
  }
  if (free < min) {
    return (
      `Minimum ₹${min.toLocaleString("en-IN")} free margin required to open a new trade. ` +
      `Your free margin is ₹${free.toLocaleString("en-IN")}.`
    );
  }
  return null;
}

export function minTradeMarginMessage(marginRequired, settings) {
  const min = parseMinFreeMarginToTrade(settings);
  if (min <= 0) return null;
  const m = marginRequired != null && !Number.isNaN(Number(marginRequired)) ? Number(marginRequired) : null;
  if (m == null || m <= 0) return null;
  if (m < min) {
    return (
      `Minimum trade margin ₹${min.toLocaleString("en-IN")} required. ` +
      `This order needs ₹${m.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} margin.`
    );
  }
  return null;
}

/** Returns { ok: true } or { ok: false, error } */
export function checkMinFreeMarginToTrade(freeMargin, settings) {
  const error = minFreeMarginTradeMessage(freeMargin, settings);
  if (error) return { ok: false, error };
  return { ok: true };
}

/**
 * True when a user action opens new margin exposure (not exit-only).
 * Used by watchlist desktop trade and order pages.
 */
export function tradeOpensNewExposure({
  side,
  tradeKind = "option",
  isOption = false,
  isLimit = false,
  openLots = 0,
} = {}) {
  if (side === "BUY") return true;
  if (isOption && side === "SELL") {
    if (isLimit) return true;
    return openLots > 0;
  }
  // Crypto, forex, comex, indices — sell always opens/adds short
  if (tradeKind === "lots" && side === "SELL") return true;
  // NSE / US stock limit sell-open
  if (tradeKind === "stock" && side === "SELL" && isLimit) return true;
  return false;
}

export function needsMinFreeMarginForNewTrade(params) {
  return tradeOpensNewExposure(params);
}

export function isMinFreeMarginBlockedForNewTrade(
  freeMargin,
  settings,
  { loading = false, opensNewExposure = true } = {}
) {
  if (!opensNewExposure || loading) return false;
  return isBelowMinFreeMarginToTrade(freeMargin, settings);
}

/** Gate before navigation or submit when opening new exposure. */
export function gateMinFreeMarginForNewTrade(freeMargin, settings, opensNewExposure = true) {
  if (!opensNewExposure) return { ok: true };
  return checkMinFreeMarginToTrade(freeMargin, settings);
}

/** Validates free margin floor + minimum margin blocked on the new trade. */
export function checkNewTradeMarginRules({
  freeMargin,
  marginRequired,
  settings,
  opensNewExposure = true,
} = {}) {
  if (!opensNewExposure) return { ok: true };
  const min = parseMinFreeMarginToTrade(settings);
  if (min <= 0) return { ok: true };

  const freeErr = minFreeMarginTradeMessage(freeMargin, settings);
  if (freeErr) return { ok: false, error: freeErr };

  const tradeErr = minTradeMarginMessage(marginRequired, settings);
  if (tradeErr) return { ok: false, error: tradeErr };

  return { ok: true };
}

export function isNewTradeMarginBlocked({
  freeMargin,
  marginRequired,
  settings,
  loading = false,
  opensNewExposure = true,
} = {}) {
  if (!opensNewExposure || loading) return false;
  return !checkNewTradeMarginRules({ freeMargin, marginRequired, settings, opensNewExposure }).ok;
}

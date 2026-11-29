/** Synthetic bid/ask from LTP and admin-defined spread deviation (fixed ₹ amount). */
export function syntheticQuote(ltp, spreadDeviation) {
  const l = Number(ltp);
  const d = Number(spreadDeviation);
  if (!Number.isFinite(l) || l <= 0) return null;
  if (!Number.isFinite(d) || d <= 0) {
    return { ltp: l, bid: l, ask: l, spread: 0 };
  }
  return {
    ltp: l,
    bid: Math.max(0, l - d),
    ask: l + d,
    spread: d,
  };
}

export function parseOptionSpreadPercent(raw, fallback = 1) {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function parseOptionSpreadCapRs(raw, fallback = 1) {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** CE/PE half-spread: min(LTP × percent/100, capRs). */
export function resolveOptionSpreadDeviation(ltp, { percent, capRs } = {}) {
  const l = Number(ltp);
  if (!Number.isFinite(l) || l <= 0) return 0;
  const pct = parseOptionSpreadPercent(percent);
  const cap = parseOptionSpreadCapRs(capRs);
  if (pct <= 0) return 0;
  const fromPct = l * (pct / 100);
  return cap > 0 ? Math.min(fromPct, cap) : fromPct;
}

export function readOptionSpreadConfig(instrument, appSettings) {
  const settings = appSettings || {};
  const isMcx = !!(instrument?.is_mcx ?? instrument?.isMcx);
  const percentKey = isMcx ? "mcx_option_spread_percent" : "option_spread_percent";
  const capKey = isMcx ? "mcx_option_spread_cap_rs" : "option_spread_cap_rs";
  return {
    percent: parseOptionSpreadPercent(
      instrument?.optionSpreadPercent
        ?? instrument?.option_spread_percent
        ?? settings[percentKey]
        ?? settings.option_spread_percent
    ),
    capRs: parseOptionSpreadCapRs(
      instrument?.optionSpreadCapRs
        ?? instrument?.option_spread_cap_rs
        ?? settings[capKey]
        ?? settings.option_spread_cap_rs
    ),
  };
}

/** Spread half-width for quote display / execution. */
export function resolveQuoteSpread({ ltp, instrument, option, appSettings }) {
  if (isStrikeOption(option)) {
    return resolveOptionSpreadDeviation(ltp, readOptionSpreadConfig(instrument, appSettings));
  }
  return readSpreadDeviation(instrument);
}

export function marketPriceWithSpread(ltp, spreadDeviation, side, appSettings) {
  const raw = Number(ltp);
  if (!Number.isFinite(raw) || raw <= 0) return null;
  /** Admin LTP mode: use raw LTP for display / client quote (no Bid/Ask half-spread). */
  if (String(appSettings?.trading_price_mode || "").toLowerCase() === "ltp") {
    return raw;
  }
  const q = syntheticQuote(ltp, spreadDeviation);
  if (!q) return null;
  const s = String(side || "").toUpperCase();
  if (s === "BUY") return q.ask;
  if (s === "SELL") return q.bid;
  return q.ltp;
}

export function readSpreadDeviation(inst) {
  if (!inst) return 0;
  const raw = inst.spreadDeviation ?? inst.spread_deviation ?? 0;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/** CE/PE strike contracts — LTP + percentage spread (Kite LTP mode). */
export function isStrikeOption(option) {
  if (!option) return false;
  const t = String(option.type ?? option.optionType ?? "").toUpperCase();
  return (t === "CE" || t === "PE") && option.strikeId != null;
}

/** @deprecated Kite uses LTP mode — no live feed depth for Indian markets. */
export function usesFeedDepth() {
  return false;
}

/** Order side to close an open position: long → SELL (bid), short → BUY (ask). */
export function closeOrderSide(positionSide) {
  return String(positionSide || "BUY").toUpperCase() === "SELL" ? "BUY" : "SELL";
}

/** Executable exit price: close long at bid, close short at ask. */
export function closeExecutablePrice({
  ltp,
  spreadDeviation = 0,
  positionSide = "BUY",
  option,
  instrument,
  appSettings,
}) {
  const rawLtp = ltp != null ? Number(ltp) : null;
  if (!Number.isFinite(rawLtp) || rawLtp <= 0) return null;
  const mode = String(appSettings?.trading_price_mode || "").toLowerCase();
  if (mode === "ltp") return rawLtp;
  const closeSide = closeOrderSide(positionSide);
  const spread = isStrikeOption(option)
    ? resolveOptionSpreadDeviation(rawLtp, readOptionSpreadConfig(instrument ?? option, appSettings))
    : spreadDeviation;
  return marketPriceWithSpread(rawLtp, spread, closeSide, appSettings);
}

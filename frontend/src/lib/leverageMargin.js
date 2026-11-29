/** Map trading/leverage segment to brokerage config segment (for order-charges API). */
export function normalizeBrokerageSegment(segment) {
  const s = String(segment || "options").toLowerCase();
  const known = ["stocks", "options", "futures", "mcx", "crypto", "forex", "comex", "indices", "us_stocks"];
  if (known.includes(s)) return s;
  if (s === "stock" || s === "equity") return "stocks";
  if (s === "option") return "options";
  if (s === "future") return "futures";
  if (s === "nfo_index" || s === "index") return "futures";
  if (s === "us_stock") return "us_stocks";
  return "options";
}

/** Resolve segment key for leverage settings. */
export function normalizeLeverageOptionType(optionType, ctx = {}) {
  const raw = optionType ?? ctx.type ?? null;
  if (raw != null && raw !== "") {
    const u = String(raw).toUpperCase();
    if (u === "INDEX") return "IDX";
    if (u === "IDX" || u === "FUT" || u === "CE" || u === "PE") return u;
    return String(raw);
  }
  const instType = String(ctx.instrumentType || ctx.instrument_type || "").toLowerCase();
  if (instType === "index" && ctx.strikeId == null && ctx.strike_id == null) return "IDX";
  return raw;
}

export function isNfoIndexUnderlying(instrument) {
  const isMcx = !!(instrument?.is_mcx ?? instrument?.isMcx);
  const isFuture = !!(instrument?.is_future ?? instrument?.isFuture);
  return !isMcx && !isFuture;
}

export function resolveTradingSegment({ kind, instrument, optionType, isCrypto, market, segment, instrumentType, strikeId }) {
  if (segment) return segment;
  if (kind === "forex" || market === "forex") return "forex";
  if (kind === "comex" || market === "comex") return "comex";
  if (kind === "indices" || market === "indices") return "indices";
  if (kind === "us_stocks" || market === "us_stocks") return "us_stocks";
  if (kind === "crypto" || isCrypto || market === "crypto") return "crypto";
  if (kind === "stock") return "stocks";
  if (kind === "nfo_index") return "nfo_index";
  const isMcx = !!(instrument?.is_mcx ?? instrument?.isMcx);
  const isFuture = !!(instrument?.is_future ?? instrument?.isFuture);
  if (isMcx) return "mcx";
  const opt = String(normalizeLeverageOptionType(optionType, { instrumentType, strikeId }) || "").toUpperCase();
  if (isFuture || opt === "FUT") return "futures";
  if (opt === "IDX") return "nfo_index";
  if (opt === "CE" || opt === "PE") return "options";
  return "options";
}

export function getInstrumentLeverageOverride(instrument, productType = "intraday", optionType = null, segment = null) {
  if (!instrument) return null;
  const isMcx = !!(instrument.is_mcx ?? instrument.isMcx);
  const isFuture = !!(instrument.is_future ?? instrument.isFuture);
  const seg = segment || resolveTradingSegment({ instrument, optionType });
  const allowsOverride = isMcx || isFuture || seg === "nfo_index";
  if (!allowsOverride) return null;
  const raw = productType === "carry"
    ? (instrument.leverage_carry ?? instrument.leverageCarry)
    : (instrument.leverage_intraday ?? instrument.leverageIntraday);
  if (raw == null || raw === "") return null;
  const val = Number(raw);
  return Number.isFinite(val) && val >= 1 ? val : null;
}

export function getLeverageMultiplier(settings, segment, productType = "intraday", instrument = null, optionType = null) {
  const override = getInstrumentLeverageOverride(instrument, productType, optionType, segment);
  if (override != null) return override;
  const suffix = productType === "carry" ? "carry" : "intraday";
  const key = `leverage_${segment}_${suffix}`;
  const val = Number(settings?.[key]);
  return Number.isFinite(val) && val >= 1 ? val : 1;
}

export function computeLeveragedMargin(grossExposure, leverage) {
  const lev = Math.max(1, Number(leverage) || 1);
  const gross = Math.max(0, Number(grossExposure) || 0);
  return gross / lev;
}

/** Resolve sell order type: futures instruments always FUT (leveraged), else CE/PE. */
export function resolveShortOptionType(optionType, instrument) {
  if ((instrument?.is_future ?? instrument?.isFuture) || optionType === "FUT") return "FUT";
  if (optionType === "IDX") return "IDX";
  const t = String(optionType || "CE").toUpperCase();
  return t === "PE" ? "PE" : "CE";
}

/** Total cash needed from available balance = leveraged margin + charges. */
export function computeOrderTotalRequired({
  turnover,
  settings,
  segment,
  charges = 0,
  productType = "intraday",
  instrument = null,
  optionType = null,
}) {
  const leverage = getLeverageMultiplier(settings, segment, productType, instrument, optionType);
  const marginPortion = computeLeveragedMargin(turnover, leverage);
  const totalRequired = marginPortion + Math.max(0, Number(charges) || 0);
  return { leverage, marginPortion, totalRequired };
}

/** Mirror backend bonus split for client-side fallback when API preview is unavailable. */
export function computeBonusWalletSplit({ totalNeeded, bonusBalance, usagePercent }) {
  const total = Math.max(0, Number(totalNeeded) || 0);
  const balance = Math.max(0, Number(bonusBalance) || 0);
  const pct = Math.min(100, Math.max(0, Number(usagePercent) || 0));
  if (total <= 0 || balance <= 0 || pct <= 0) {
    return { bonusUsed: 0, mainRequired: total, totalRequired: total };
  }
  const maxFromBonus = Math.round(total * pct / 100 * 100) / 100;
  const bonusUsed = Math.round(Math.min(balance, maxFromBonus) * 100) / 100;
  const mainRequired = Math.round(Math.max(0, total - bonusUsed) * 100) / 100;
  return { bonusUsed, mainRequired, totalRequired: total };
}

/** Effective cash needed from main free margin after bonus wallet split. */
export function resolveOrderMainRequired(marginPreview, fallbackTotal = 0, bonusInfo = null) {
  if (marginPreview?.mainRequired != null) return Number(marginPreview.mainRequired) || 0;
  if (bonusInfo && (bonusInfo.bonus_wallet_balance > 0 || bonusInfo.bonusUsed > 0)) {
    const split = computeBonusWalletSplit({
      totalNeeded: fallbackTotal,
      bonusBalance: bonusInfo.bonus_wallet_balance ?? bonusInfo.bonusWalletBalance ?? 0,
      usagePercent: bonusInfo.bonus_usage_percent ?? bonusInfo.bonusUsagePercent ?? 0,
    });
    return split.mainRequired;
  }
  return Number(fallbackTotal) || 0;
}

export function resolveOrderBonusUsed(marginPreview, fallbackTotal = 0, bonusInfo = null) {
  if (marginPreview?.bonusUsed != null) return Number(marginPreview.bonusUsed) || 0;
  if (bonusInfo && (bonusInfo.bonus_wallet_balance > 0 || bonusInfo.bonus_usage_percent > 0)) {
    const split = computeBonusWalletSplit({
      totalNeeded: fallbackTotal,
      bonusBalance: bonusInfo.bonus_wallet_balance ?? bonusInfo.bonusWalletBalance ?? 0,
      usagePercent: bonusInfo.bonus_usage_percent ?? bonusInfo.bonusUsagePercent ?? 0,
    });
    return split.bonusUsed;
  }
  return 0;
}

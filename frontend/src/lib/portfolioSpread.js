import { safeJson } from "@/lib/safeJson";

function normalizeSymbol(symbol) {
  return String(symbol || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function positiveSpread(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function indexById(instruments, spreadKey = "spreadDeviation") {
  const byId = {};
  const bySymbol = {};
  for (const inst of instruments || []) {
    const spread = positiveSpread(inst[spreadKey] ?? inst.spread_deviation);
    if (inst.id != null && spread != null) byId[inst.id] = spread;
    const sym = normalizeSymbol(inst.symbol);
    if (sym && spread != null) bySymbol[sym] = spread;
  }
  return { byId, bySymbol };
}

function indexStocks(instruments) {
  const byId = {};
  const byToken = {};
  for (const inst of instruments || []) {
    const spread = positiveSpread(inst.spreadDeviation ?? inst.spread_deviation);
    if (inst.id != null && spread != null) byId[inst.id] = spread;
    const tok = String(inst.instrument_token ?? inst.instrumentToken ?? "").trim();
    if (tok && spread != null) byToken[tok] = spread;
  }
  return { byId, byToken };
}

function indexOptions(instruments) {
  const byId = {};
  for (const inst of instruments || []) {
    if (inst.id == null) continue;
    byId[inst.id] = {
      spreadDeviation: positiveSpread(inst.spreadDeviation ?? inst.spread_deviation) ?? 0,
      optionSpreadPercent: inst.optionSpreadPercent ?? inst.option_spread_percent ?? null,
      optionSpreadCapRs: inst.optionSpreadCapRs ?? inst.option_spread_cap_rs ?? null,
      isMcx: !!(inst.is_mcx ?? inst.isMcx),
    };
  }
  return { byId };
}

function indexIntlMarket(instruments, market) {
  const byKey = {};
  for (const inst of instruments || []) {
    const spread = positiveSpread(inst.spreadDeviation ?? inst.spread_deviation);
    if (inst.id != null && spread != null) byKey[`${market}:${inst.id}`] = spread;
  }
  return byKey;
}

export function buildPortfolioSpreadCatalog(responses = {}) {
  const crypto = indexById(responses.crypto?.instruments);
  const usStocks = indexById(responses.usStocks?.instruments);
  const stocks = indexStocks(responses.stocks?.instruments);
  const options = indexOptions(responses.options?.instruments);
  const intl = {
    byKey: {
      ...indexIntlMarket(responses.forex?.instruments, "forex"),
      ...indexIntlMarket(responses.comex?.instruments, "comex"),
      ...indexIntlMarket(responses.indices?.instruments, "indices"),
    },
  };
  return { crypto, usStocks, stocks, options, intl };
}

export async function fetchPortfolioSpreadCatalog(apiBase = "") {
  const load = async (path) => {
    try {
      const res = await fetch(`${apiBase}${path}`);
      return await safeJson(res, {});
    } catch {
      return {};
    }
  };
  const [crypto, stocks, usStocks, forex, comex, indices, options] = await Promise.all([
    load("/api/crypto-instruments"),
    load("/api/instruments"),
    load("/api/us-stocks-instruments"),
    load("/api/forex-instruments"),
    load("/api/comex-instruments"),
    load("/api/indices-instruments"),
    load("/api/option-instruments"),
  ]);
  return buildPortfolioSpreadCatalog({ crypto, stocks, usStocks, forex, comex, indices, options });
}

function enrichPositionItem(item, catalog) {
  const next = { ...item };

  if (item.kind === "crypto" || item.cryptoInstrumentId) {
    if (!positiveSpread(next.spreadDeviation)) {
      next.spreadDeviation =
        catalog.crypto.byId[item.cryptoInstrumentId] ??
        catalog.crypto.bySymbol[normalizeSymbol(item.symbol)] ??
        0;
    }
    return next;
  }

  const market = String(item.market || item.instrumentType || "").toLowerCase();
  if (market === "forex" || market === "comex" || market === "indices") {
    if (!positiveSpread(next.spreadDeviation) && item.instrumentId != null) {
      next.spreadDeviation = catalog.intl.byKey[`${market}:${item.instrumentId}`] ?? 0;
    }
    return next;
  }

  if (item.isUsStock || item.usStockInstrumentId) {
    if (!positiveSpread(next.spreadDeviation)) {
      const id = item.usStockInstrumentId ?? item.instrumentId;
      next.spreadDeviation =
        catalog.usStocks.byId[id] ?? catalog.usStocks.bySymbol[normalizeSymbol(item.symbol)] ?? 0;
    }
    return next;
  }

  if (item.optionInstrumentId || item.optionType) {
    const meta = catalog.options.byId[item.optionInstrumentId];
    if (meta) {
      if (!positiveSpread(next.spreadDeviation) && meta.spreadDeviation > 0) {
        next.spreadDeviation = meta.spreadDeviation;
      }
      if (next.optionSpreadPercent == null && meta.optionSpreadPercent != null) {
        next.optionSpreadPercent = meta.optionSpreadPercent;
      }
      if (next.optionSpreadCapRs == null && meta.optionSpreadCapRs != null) {
        next.optionSpreadCapRs = meta.optionSpreadCapRs;
      }
      if (next.isMcx == null) next.isMcx = meta.isMcx;
    }
    return next;
  }

  return next;
}

function enrichHoldingItem(item, catalog) {
  const next = { ...item };

  if (item.isUsStock || item.usStockInstrumentId) {
    if (!positiveSpread(next.spreadDeviation)) {
      const id = item.usStockInstrumentId ?? item.instrumentId;
      next.spreadDeviation =
        catalog.usStocks.byId[id] ?? catalog.usStocks.bySymbol[normalizeSymbol(item.symbol)] ?? 0;
    }
    return next;
  }

  if (!positiveSpread(next.spreadDeviation)) {
    next.spreadDeviation =
      catalog.stocks.byId[item.instrumentId] ??
      catalog.stocks.byToken[String(item.instrumentToken || "").trim()] ??
      0;
  }
  return next;
}

export function enrichPortfolioSpreads({ positions = [], holdings = [] }, catalog) {
  if (!catalog) {
    return { positions, holdings };
  }
  return {
    positions: positions.map((p) => enrichPositionItem(p, catalog)),
    holdings: holdings.map((h) => enrichHoldingItem(h, catalog)),
  };
}

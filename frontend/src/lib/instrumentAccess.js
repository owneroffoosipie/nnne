/** Client-side instrument / market access checks (mirrors backend rules). */

const MARKET_ENABLE = {
  stocks: "enableStocks",
  options: "enableOptions",
  mcx: "enableMcx",
  futures: "enableFutures",
  crypto: "enableCrypto",
  forex: "enableForex",
  comex: "enableComex",
  indices: "enableIndices",
  us_stocks: "enableUsStocks",
};

function brokerAllowsMarket(user, market) {
  const bma = user?.brokerMarketAccess;
  if (!bma?.restricted) return true;
  return Array.isArray(bma.markets) && bma.markets.includes(market);
}

function brokerAllowsInstrument(user, market, id) {
  const bma = user?.brokerMarketAccess;
  if (!bma?.restricted) return true;
  if (!brokerAllowsMarket(user, market)) return false;
  const allow = bma.allowedInstruments?.[market];
  if (!Array.isArray(allow) || allow.length === 0) return true;
  return allow.includes(Number(id));
}

export function isInstrumentBlocked(user, market, id) {
  const list = user?.blockedInstruments?.[market];
  if (Array.isArray(list) && list.includes(Number(id))) return true;
  return !brokerAllowsInstrument(user, market, id);
}

export function isMarketEnabledForUser(user, market) {
  if (!user || !market) return true;
  const camel = MARKET_ENABLE[market];
  const snake = camel?.replace(/([A-Z])/g, "_$1").toLowerCase();
  if (user[camel] === 0 || user[snake] === 0) return false;
  if (!brokerAllowsMarket(user, market)) return false;
  return true;
}

export function resolveOptionInstrumentMarket(inst) {
  if (!inst) return "options";
  if (inst.is_mcx ?? inst.isMcx) return "mcx";
  if (inst.is_future ?? inst.isFuture) return "futures";
  return "options";
}

export function isOptionInstrumentBlocked(user, inst) {
  if (!inst) return false;
  const market = resolveOptionInstrumentMarket(inst);
  if (!isMarketEnabledForUser(user, market)) return true;
  return isInstrumentBlocked(user, market, inst.id);
}

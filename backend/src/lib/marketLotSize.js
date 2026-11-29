/** Canonical crypto lot sizes (migration 051). Used when DB value is missing. */
const CRYPTO_LOT_SIZE_BY_SYMBOL = {
  BTCUSDT: 0.001,
  ETHUSDT: 0.01,
  SOLUSDT: 0.1,
  XRPUSDT: 1,
  BNBUSDT: 0.01,
  DOGEUSDT: 1,
  ADAUSDT: 1,
  SUIUSDT: 1,
  LINKUSDT: 0.1,
  AVAXUSDT: 0.1,
};

export function resolveCryptoLotSize(inst) {
  const fromInst = Number(inst?.lotSize ?? inst?.lot_size);
  if (Number.isFinite(fromInst) && fromInst > 0) return fromInst;
  const sym = String(inst?.symbol || '').toUpperCase();
  if (CRYPTO_LOT_SIZE_BY_SYMBOL[sym] != null) return CRYPTO_LOT_SIZE_BY_SYMBOL[sym];
  return 0.001;
}

export function resolveMarketLotSize(market, inst) {
  const m = String(market || 'crypto').toLowerCase();
  if (m === 'crypto') return resolveCryptoLotSize(inst);
  const n = Number(inst?.lotSize ?? inst?.lot_size);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

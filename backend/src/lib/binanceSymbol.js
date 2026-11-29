/** Normalize Binance trading pair symbol (uppercase, no separators). */
export function normalizeBinanceSymbol(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/** Default TradingView widget symbol for Binance spot. */
export function defaultTradingViewSymbol(symbol) {
  const sym = normalizeBinanceSymbol(symbol);
  return sym ? `BINANCE:${sym}` : '';
}

export function mapCryptoRow(row) {
  if (!row) return row;
  return {
    id: row.id,
    name: row.name,
    symbol: row.symbol,
    tradingviewSymbol: row.tradingview_symbol ?? row.tradingviewSymbol ?? null,
    logoUrl: row.logo_url ?? row.logoUrl ?? null,
    baseAsset: row.base_asset ?? row.baseAsset ?? null,
    quoteAsset: row.quote_asset ?? row.quoteAsset ?? null,
    pricePrecision: row.price_precision ?? row.pricePrecision ?? null,
    qtyPrecision: row.qty_precision ?? row.qtyPrecision ?? null,
    minQty: row.min_qty != null ? Number(row.min_qty) : row.minQty != null ? Number(row.minQty) : null,
    spreadDeviation: row.spread_deviation != null ? Number(row.spread_deviation) : row.spreadDeviation != null ? Number(row.spreadDeviation) : 0,
    lotSize: row.lot_size ?? row.lotSize ?? 0.001,
    sortOrder: row.sort_order ?? row.sortOrder ?? 0,
    isActive: row.is_active != null ? !!row.is_active : row.isActive != null ? !!row.isActive : true,
    createdAt: row.createdAt ?? row.created_at,
    updatedAt: row.updatedAt ?? row.updated_at,
  };
}

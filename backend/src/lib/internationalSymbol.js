const MARKETS = new Set(['forex', 'comex', 'indices', 'stocks']);

export function normalizeInternationalSymbol(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().toUpperCase();
}

export function ltpTokenPrefix(market) {
  const m = String(market || 'forex').toLowerCase();
  return MARKETS.has(m) ? m : 'forex';
}

export function toLtpToken(market, symbol) {
  const sym = String(symbol || '').trim().replace(/\//g, '').toUpperCase();
  const m = ltpTokenPrefix(market);
  return sym ? `${m}:${sym}`.toLowerCase() : '';
}

export function defaultTradingViewSymbol(market, symbol) {
  const sym = String(symbol || '').trim().toUpperCase();
  if (!sym) return '';
  const m = ltpTokenPrefix(market);
  if (m === 'forex') {
    const compact = sym.replace('/', '');
    return compact ? `FX:${compact}` : '';
  }
  if (m === 'indices') {
    if (sym === 'US30' || sym.includes('US30')) return 'DJ:DJI';
    if (sym === 'NAS100') return 'NASDAQ:NDX';
    if (sym === 'SP500') return 'SP:SPX';
    if (sym === 'US2000') return 'TVC:RUT';
    if (sym === 'JPN225') return 'TVC:NI225';
    return sym;
  }
  if (m === 'stocks') {
    return sym.includes(':') ? sym : `NASDAQ:${sym}`;
  }
  if (sym.startsWith('XAU')) return 'TVC:GOLD';
  if (sym.startsWith('XAG')) return 'TVC:SILVER';
  if (sym === 'WTI' || sym.startsWith('WTI')) return 'TVC:USOIL';
  if (sym === 'BRENT') return 'TVC:UKOIL';
  if (sym === 'NATGAS' || sym.startsWith('NG')) return 'NYMEX:NG1!';
  if (sym === 'COPPER') return 'TVC:COPPER';
  if (sym === 'PLATINUM') return 'TVC:PLATINUM';
  return sym;
}

export function mapInternationalRow(row, market) {
  if (!row) return row;
  const symbol = row.symbol;
  return {
    id: row.id,
    name: row.name,
    symbol,
    tradingviewSymbol: row.tradingviewSymbol || row.tradingview_symbol || defaultTradingViewSymbol(market, symbol),
    logoUrl: row.logoUrl ?? row.logo_url ?? null,
    lotSize: row.lotSize != null ? Number(row.lotSize) : Number(row.lot_size),
    minLots: row.minLots != null ? Number(row.minLots) : Number(row.min_lots ?? 1),
    spreadDeviation: row.spreadDeviation != null ? Number(row.spreadDeviation) : Number(row.spread_deviation ?? 0),
    pricePrecision: row.pricePrecision ?? row.price_precision ?? 5,
    sortOrder: row.sortOrder ?? row.sort_order ?? 0,
    isActive: row.isActive === 1 || row.isActive === true,
    useCustomHours: row.useCustomHours === 1 || row.useCustomHours === true || row.use_custom_hours === 1,
    marketStart: row.marketStart ?? row.market_start ?? null,
    marketEnd: row.marketEnd ?? row.market_end ?? null,
    newTradeCutoff: row.newTradeCutoff ?? row.new_trade_cutoff ?? null,
    instrumentToken: toLtpToken(market, symbol),
    createdAt: row.createdAt ?? row.created_at,
    updatedAt: row.updatedAt ?? row.updated_at,
  };
}

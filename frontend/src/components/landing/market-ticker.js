"use client";

const TICKER_ITEMS = [
  { symbol: "NIFTY 50", price: "24,182.45", change: 0.62 },
  { symbol: "BANK NIFTY", price: "52,341.20", change: -0.21 },
  { symbol: "RELIANCE", price: "1,024.80", change: 1.12 },
  { symbol: "TCS", price: "3,845.50", change: 0.45 },
  { symbol: "INFY", price: "1,612.30", change: -0.33 },
  { symbol: "HDFC BANK", price: "1,678.90", change: 0.88 },
  { symbol: "GOLD", price: "62,450", change: 0.55 },
  { symbol: "SILVER", price: "72,180", change: -0.12 },
  { symbol: "CRUDEOIL", price: "6,245", change: 1.02 },
  { symbol: "NATURALGAS", price: "218.40", change: -0.45 },
  { symbol: "SENSEX", price: "79,456.32", change: 0.71 },
  { symbol: "ITC", price: "458.20", change: 0.28 },
  { symbol: "SBIN", price: "812.60", change: 1.15 },
  { symbol: "ICICI BANK", price: "1,124.40", change: 0.39 },
  { symbol: "BHARTI", price: "1,345.80", change: -0.18 },
];

function TickerItem({ symbol, price, change }) {
  const isUp = change >= 0;
  return (
    <div className="flex shrink-0 items-center gap-4 border-r border-border/80 bg-card/90 px-6 py-3 backdrop-blur-md">
      <span className="font-display text-sm font-semibold tracking-tight text-foreground">{symbol}</span>
      <span className="font-mono tabular-nums text-sm font-medium text-foreground">{price}</span>
      <span
        className={`flex items-center gap-0.5 font-mono text-xs font-semibold ${
          isUp ? "text-emerald-600" : "text-red-600"
        }`}
      >
        {isUp ? "▲" : "▼"} {Math.abs(change).toFixed(2)}%
      </span>
    </div>
  );
}

export function MarketTicker() {
  const duplicated = [...TICKER_ITEMS, ...TICKER_ITEMS];
  return (
    <div className="relative overflow-hidden border-b border-border bg-gradient-to-r from-muted/50 via-muted/30 to-muted/50 py-0.5">
      <div className="pointer-events-none absolute left-0 top-0 z-10 h-full w-16 ticker-fade-left" />
      <div className="pointer-events-none absolute right-0 top-0 z-10 h-full w-16 ticker-fade-right" />
      <div className="flex ticker-track w-max">
        {duplicated.map((item, i) => (
          <TickerItem key={`${item.symbol}-${i}`} {...item} />
        ))}
      </div>
    </div>
  );
}

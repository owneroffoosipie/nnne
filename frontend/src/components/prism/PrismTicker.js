"use client";

const TICKERS = [
  { sym: "NIFTY", price: "24,892", chg: "+0.84%", up: true },
  { sym: "BANKNIFTY", price: "51,340", chg: "+1.12%", up: true },
  { sym: "GOLD", price: "72,450", chg: "-0.32%", up: false },
  { sym: "BTC/USDT", price: "97,842", chg: "+2.41%", up: true },
  { sym: "ETH/USDT", price: "3,456", chg: "+1.89%", up: true },
  { sym: "EUR/USD", price: "1.0842", chg: "-0.08%", up: false },
  { sym: "CRUDE", price: "6,842", chg: "+0.56%", up: true },
  { sym: "AAPL", price: "228.40", chg: "+0.94%", up: true },
  { sym: "NVDA", price: "892.10", chg: "+3.21%", up: true },
  { sym: "SILVER", price: "89,120", chg: "+0.44%", up: true },
];

function TickerItem({ item }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-3 px-6 text-xs sm:text-sm">
      <span className="font-semibold tracking-wide text-slate-300">{item.sym}</span>
      <span className="font-mono text-white">{item.price}</span>
      <span className={item.up ? "text-emerald-400" : "text-rose-400"}>{item.chg}</span>
      <span className="text-slate-600">|</span>
    </span>
  );
}

export default function PrismTicker() {
  const items = [...TICKERS, ...TICKERS];

  return (
    <div className="relative z-10 border-b border-white/5 bg-black/30 backdrop-blur-sm">
      <div className="overflow-hidden py-2.5">
        <div className="prism-ticker-track">
          {items.map((item, i) => (
            <TickerItem key={i} item={item} />
          ))}
        </div>
      </div>
    </div>
  );
}

"use client";

const ITEMS = [
  { sym: "NIFTY", val: "24,892", chg: "+0.84%", up: true },
  { sym: "BANKNIFTY", val: "51,340", chg: "+1.12%", up: true },
  { sym: "GOLD MCX", val: "72,450", chg: "-0.32%", up: false },
  { sym: "BTC/USDT", val: "97,842", chg: "+2.41%", up: true },
  { sym: "ETH/USDT", val: "3,456", chg: "+1.89%", up: true },
  { sym: "EUR/USD", val: "1.0842", chg: "-0.08%", up: false },
  { sym: "CRUDE OIL", val: "6,842", chg: "+0.56%", up: true },
  { sym: "AAPL", val: "228.40", chg: "+0.94%", up: true },
];

export default function LuxeTicker() {
  const row = [...ITEMS, ...ITEMS];

  return (
    <div className="relative z-10 border-y border-stone-200/80 bg-white/60 backdrop-blur-md">
      <div className="overflow-hidden py-3">
        <div className="luxe-ticker-inner flex w-max items-center gap-0">
          {row.map((item, i) => (
            <span key={i} className="inline-flex shrink-0 items-center gap-3 px-8 text-sm">
              <span className="font-semibold text-stone-800">{item.sym}</span>
              <span className="font-mono text-stone-600">{item.val}</span>
              <span className={item.up ? "font-medium text-emerald-600" : "font-medium text-rose-500"}>
                {item.chg}
              </span>
              <span className="text-stone-300">·</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

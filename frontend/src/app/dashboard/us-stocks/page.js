"use client";

import InternationalMarketPage from "@/components/InternationalMarketPage";

export default function UsStocksPage() {
  return (
    <InternationalMarketPage
      market="stocks"
      title="US Stocks"
      subtitle="NYSE & NASDAQ top equities · live via London Strategic Edge"
      apiPath="/api/us-stocks-instruments"
      chartBase="/dashboard/us-stocks/chart"
      enabledKey="usStocksEnabled"
      accentClass="bg-primary/10 text-primary"
      emptyHint="No US stocks configured. Admin can add instruments under Admin → US Stocks Instruments."
      userFlag="enable_us_stocks"
    />
  );
}

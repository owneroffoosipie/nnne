"use client";

import InternationalMarketPage from "@/components/InternationalMarketPage";

export default function ForexPage() {
  return (
    <InternationalMarketPage
      market="forex"
      title="Forex"
      subtitle="Major currency pairs · live charts via TradingView"
      apiPath="/api/forex-instruments"
      chartBase="/dashboard/forex/chart"
      enabledKey="forexEnabled"
      accentClass="bg-primary/10 text-primary"
      emptyHint="No forex pairs configured. Admin can add instruments under Admin → Forex Instruments."
      userFlag="enable_forex"
    />
  );
}

"use client";

import InternationalMarketPage from "@/components/InternationalMarketPage";

export default function ComexPage() {
  return (
    <InternationalMarketPage
      market="comex"
      title="COMEX"
      subtitle="Gold, silver, oil & gas · live charts via TradingView"
      apiPath="/api/comex-instruments"
      chartBase="/dashboard/comex/chart"
      enabledKey="comexEnabled"
      accentClass="bg-amber-500/15 text-amber-600 dark:text-amber-400"
      emptyHint="No COMEX contracts configured. Admin can add instruments under Admin → COMEX Instruments."
      userFlag="enable_comex"
    />
  );
}

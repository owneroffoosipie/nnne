"use client";

import InternationalMarketPage from "@/components/InternationalMarketPage";

export default function IndicesPage() {
  return (
    <InternationalMarketPage
      market="indices"
      title="Indices"
      subtitle="US30, NAS100, SP500 & global benchmarks · live via London Strategic Edge"
      apiPath="/api/indices-instruments"
      chartBase="/dashboard/indices/chart"
      enabledKey="indicesEnabled"
      accentClass="bg-blue-500/15 text-blue-600 dark:text-blue-400"
      emptyHint="No indices configured. Admin can add instruments under Admin → Indices Instruments."
      userFlag="enable_indices"
    />
  );
}

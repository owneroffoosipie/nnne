"use client";

import IntlMarketChartPage from "@/components/IntlMarketChartPage";

export default function UsStocksChartPage() {
  return <IntlMarketChartPage market="stocks" backPath="/dashboard/us-stocks" marketLabel="US Stocks" />;
}

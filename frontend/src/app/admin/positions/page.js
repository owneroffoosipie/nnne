"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { AllPositionsPanel } from "@/components/admin/AllPositionsPanel";
import { OptionPositionsPanel } from "@/components/admin/OptionPositionsPanel";
import { StockPositionsPanel } from "@/components/admin/StockPositionsPanel";
import { MarketPositionsPanel } from "@/components/admin/MarketPositionsPanel";

const TABS = [
  { id: "all", label: "All" },
  { id: "option", label: "Options / F&O" },
  { id: "stock", label: "Stocks" },
  { id: "crypto", label: "Crypto" },
  { id: "forex", label: "Forex" },
  { id: "comex", label: "COMEX" },
  { id: "indices", label: "Indices" },
  { id: "us_stock", label: "US Stocks" },
];

const VALID_TABS = new Set(TABS.map((t) => t.id));

export default function AdminPositionsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const typeParam = searchParams.get("type");
  const [tab, setTab] = useState("all");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (typeParam && VALID_TABS.has(typeParam)) {
      setTab(typeParam);
    } else if (!typeParam) {
      setTab("all");
    }
  }, [typeParam]);

  const setActiveTab = (id) => {
    setTab(id);
    const url = id === "all" ? "/admin/positions" : `/admin/positions?type=${id}`;
    router.replace(url, { scroll: false });
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">Positions</h1>
          <p className="text-sm text-zinc-500 mt-1">
            All open positions across users — P&amp;L uses trading price mode (Bid/Ask or LTP)
          </p>
        </div>
        <button
          onClick={() => setRefreshKey((k) => k + 1)}
          className="flex items-center gap-2 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
        >
          <RefreshCw className="size-4" />
          Refresh
        </button>
      </div>

      <div className="mb-6 overflow-x-auto pb-1 [scrollbar-width:thin]">
        <div className="flex flex-nowrap gap-2 min-w-min">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                tab === id ? "bg-primary text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === "all" && <AllPositionsPanel refreshKey={refreshKey} />}

      {tab === "option" && (
        <div key={`option-${refreshKey}`}>
          <OptionPositionsPanel embedded />
        </div>
      )}

      {tab === "stock" && (
        <div key={`stock-${refreshKey}`}>
          <StockPositionsPanel embedded />
        </div>
      )}

      {tab === "crypto" && (
        <div key={`crypto-${refreshKey}`}>
          <MarketPositionsPanel market="crypto" embedded />
        </div>
      )}

      {tab === "forex" && (
        <div key={`forex-${refreshKey}`}>
          <MarketPositionsPanel market="forex" embedded />
        </div>
      )}

      {tab === "comex" && (
        <div key={`comex-${refreshKey}`}>
          <MarketPositionsPanel market="comex" embedded />
        </div>
      )}

      {tab === "indices" && (
        <div key={`indices-${refreshKey}`}>
          <MarketPositionsPanel market="indices" embedded />
        </div>
      )}

      {tab === "us_stock" && (
        <div key={`us_stock-${refreshKey}`}>
          <MarketPositionsPanel market="us_stock" embedded />
        </div>
      )}
    </div>
  );
}

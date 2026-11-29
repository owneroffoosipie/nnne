"use client";

import { Landmark } from "lucide-react";
import InternationalInstrumentsAdmin from "@/components/admin/InternationalInstrumentsAdmin";

function defaultTv(symbol) {
  const sym = String(symbol || "").trim().toUpperCase();
  if (!sym) return "";
  return `NASDAQ:${sym}`;
}

export default function AdminUsStocksInstrumentsPage() {
  return (
    <InternationalInstrumentsAdmin
      market="stocks"
      title="US Stocks Instruments"
      subtitle="NYSE & NASDAQ equities — LSE symbol, lot size, logo, and TradingView chart symbol."
      settingsHref="/admin/settings?tab=markets"
      defaultTv={defaultTv}
      Icon={Landmark}
    />
  );
}

"use client";

import { BarChart3 } from "lucide-react";
import InternationalInstrumentsAdmin from "@/components/admin/InternationalInstrumentsAdmin";

function defaultTv(symbol) {
  const sym = String(symbol || "").trim().toUpperCase();
  if (!sym) return "";
  if (sym === "US30") return "DJ:DJI";
  if (sym === "NAS100") return "NASDAQ:NDX";
  if (sym === "SP500" || sym === "US500") return "SP:SPX";
  if (sym === "US2000") return "TVC:RUT";
  if (sym === "JPN225" || sym === "JP225") return "TVC:NI225";
  return `TVC:${sym}`;
}

export default function AdminIndicesInstrumentsPage() {
  return (
    <InternationalInstrumentsAdmin
      market="indices"
      title="Indices Instruments"
      subtitle="Global indices — LSE symbol, lot size, logo, and TradingView chart symbol."
      settingsHref="/admin/settings?tab=markets"
      defaultTv={defaultTv}
      Icon={BarChart3}
    />
  );
}

"use client";

import { LineChart } from "lucide-react";
import InternationalInstrumentsAdmin from "@/components/admin/InternationalInstrumentsAdmin";

function defaultTv(symbol) {
  const sym = String(symbol || "").trim().toUpperCase();
  if (!sym) return "";
  if (sym.startsWith("XAU")) return "TVC:GOLD";
  if (sym.startsWith("XAG")) return "TVC:SILVER";
  if (sym.startsWith("WTI")) return "TVC:USOIL";
  if (sym.startsWith("BRENT") || sym === "BCO") return "TVC:UKOIL";
  if (sym.startsWith("NG")) return "NYMEX:NG1!";
  return sym;
}

export default function AdminComexInstrumentsPage() {
  return (
    <InternationalInstrumentsAdmin
      market="comex"
      title="COMEX Instruments"
      subtitle="Top commodities — LSE symbol, lot size, logo, and TradingView chart symbol."
      settingsHref="/admin/settings?tab=markets"
      defaultTv={defaultTv}
      Icon={LineChart}
    />
  );
}

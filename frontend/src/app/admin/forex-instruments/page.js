"use client";

import { Globe } from "lucide-react";
import InternationalInstrumentsAdmin from "@/components/admin/InternationalInstrumentsAdmin";

function defaultTv(symbol) {
  const sym = String(symbol || "").trim().toUpperCase();
  if (!sym) return "";
  return `FX:${sym.replace("/", "")}`;
}

export default function AdminForexInstrumentsPage() {
  return (
    <InternationalInstrumentsAdmin
      market="forex"
      title="Forex Instruments"
      subtitle="Major currency pairs — LSE symbol, lot size, logo, and TradingView chart symbol."
      settingsHref="/admin/settings?tab=markets"
      defaultTv={defaultTv}
      Icon={Globe}
    />
  );
}

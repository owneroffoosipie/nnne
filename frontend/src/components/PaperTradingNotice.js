"use client";

import { useAppType } from "@/context/AppSettingsContext";

export function PaperTradingNotice({ className = "" }) {
  const appType = useAppType();
  if (appType !== "paper") return null;

  return (
    <div className={`rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 ${className}`}>
      <p className="text-sm font-semibold">Paper Trading Platform</p>
      <p className="mt-1 text-xs leading-relaxed text-amber-800">
        This is paper trading — no real money is involved. Practice with virtual balance only.
      </p>
    </div>
  );
}

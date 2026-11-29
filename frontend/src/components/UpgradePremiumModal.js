"use client";

import { useState } from "react";
import { Crown, X } from "lucide-react";
import { useSubscription } from "@/context/SubscriptionContext";
import { HEADER_OVERLAY_CLASS } from "@/lib/mobileLayout";

function formatDate(value) {
  if (!value) return null;
  try {
    return new Date(value).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return null;
  }
}

export default function UpgradePremiumModal() {
  const {
    upgradeOpen,
    closeUpgrade,
    startPayment,
    paying,
    checkingPayment,
    pendingOrderId,
    checkPaymentStatus,
    subscription,
    paperMode,
  } = useSubscription();
  const [checkMessage, setCheckMessage] = useState("");

  if (!upgradeOpen || !paperMode) return null;

  const expires = formatDate(subscription?.expires_at);
  const started = formatDate(subscription?.started_at);

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 pointer-events-none lg:pointer-events-auto">
      <button
        type="button"
        className={`${HEADER_OVERLAY_CLASS} pointer-events-auto`}
        aria-label="Close"
        onClick={closeUpgrade}
      />
      <div className="relative pointer-events-auto w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-border dark:bg-card">
        <button
          type="button"
          onClick={closeUpgrade}
          className="absolute right-4 top-4 flex size-8 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600"
          aria-label="Close"
        >
          <X className="size-4" />
        </button>

        <div className="flex size-12 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
          <Crown className="size-6" />
        </div>

        <h2 className="mt-4 text-lg font-bold text-zinc-900">Upgrade to Premium</h2>
        <p className="mt-2 text-sm leading-relaxed text-zinc-600">
          Paper trading charts, buy/sell orders, and option exits require an active Pro Plan
          subscription. Get 30 days of unlimited paper trading for ₹499.
        </p>

        {started && expires && (
          <p className="mt-3 rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-500">
            Last plan: {started} – {expires} (expired)
          </p>
        )}

        <ul className="mt-4 space-y-1.5 text-sm text-zinc-700">
          <li>• Real-time charts and market data</li>
          <li>• Unlimited paper trades</li>
          <li>• Options and stock trading</li>
        </ul>

        {pendingOrderId && (
          <p className="mt-3 rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-600">
            Pending order saved: <span className="font-mono">{pendingOrderId}</span>
          </p>
        )}
        {checkMessage && (
          <p className={`mt-3 text-xs ${checkMessage.includes("activated") ? "text-emerald-600" : "text-zinc-600"}`}>
            {checkMessage}
          </p>
        )}

        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={startPayment}
            disabled={paying}
            className="flex-1 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white shadow-sm transition-opacity disabled:opacity-60"
          >
            {paying ? "Redirecting…" : "Upgrade — ₹499 / 30 days"}
          </button>
          <button
            type="button"
            onClick={closeUpgrade}
            className="rounded-xl border border-zinc-200 px-4 py-3 text-sm font-medium text-zinc-600 hover:bg-zinc-50"
          >
            Not now
          </button>
        </div>

        {pendingOrderId && (
          <button
            type="button"
            disabled={checkingPayment}
            onClick={async () => {
              const result = await checkPaymentStatus();
              setCheckMessage(result.message);
              if (result.ok) closeUpgrade();
            }}
            className="mt-2 w-full rounded-xl border border-primary/30 py-2.5 text-sm font-medium text-primary hover:bg-primary/5 disabled:opacity-60"
          >
            {checkingPayment ? "Checking payment…" : "I already paid — check status"}
          </button>
        )}
      </div>
    </div>
  );
}

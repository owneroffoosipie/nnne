"use client";

import { useEffect, useRef } from "react";
import { Check, Loader2 } from "lucide-react";
import SlideToConfirm from "@/components/SlideToConfirm";
import { BTN_BUY, BTN_SELL } from "@/lib/tradeUi";

function playSuccessSound() {
  if (typeof window === "undefined") return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const tone = (freq, start, duration) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      osc.type = "sine";
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.01, start + duration);
      osc.start(start);
      osc.stop(start + duration);
    };
    tone(523.25, 0, 0.12);
    tone(659.25, 0.12, 0.16);
  } catch {
    /* ignore */
  }
}

function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return Number.isNaN(num)
    ? "—"
    : num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Fixed above mobile footer nav: slide-to-confirm (circular).
 * Desktop (lg+): standard click button.
 * Shows Required vs Available so the trade cost is obvious.
 */
export default function TradeConfirmBar({
  side = "buy",
  label,
  loadingLabel = "Placing order…",
  successLabel = "Order placed",
  loading = false,
  success = false,
  disabled = false,
  onConfirm,
  requiredAmount,
  availableAmount,
  currency = "₹",
}) {
  const isBuy = side === "buy";
  const slideLabel = label || (isBuy ? "Slide to buy" : "Slide to sell");
  const btnClass = isBuy ? BTN_BUY : BTN_SELL;
  const shortfall =
    requiredAmount != null &&
    availableAmount != null &&
    Number(availableAmount) < Number(requiredAmount);
  const showFunds =
    requiredAmount != null || availableAmount != null;
  const sounded = useRef(false);

  useEffect(() => {
    if (success && !sounded.current) {
      sounded.current = true;
      // Desktop path (mobile already sounded on slide). Harmless if double-gated by sounded.
      if (typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches) {
        playSuccessSound();
      }
    }
    if (!success) sounded.current = false;
  }, [success]);

  return (
    <div className="fixed inset-x-0 bottom-[var(--mobile-bottom-nav-offset,0px)] z-30 border-t border-zinc-200/80 bg-white/95 px-4 py-2.5 backdrop-blur-md dark:border-zinc-800 dark:bg-background/95 lg:static lg:z-auto lg:mx-auto lg:mt-1 lg:max-w-md lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
      {showFunds ? (
        <div className="mb-2 grid grid-cols-2 gap-2 lg:mb-3">
          <div className="rounded-2xl bg-zinc-100 px-3 py-2 dark:bg-zinc-800/70">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
              Required
            </p>
            <p className="mt-0.5 text-[15px] font-bold tabular-nums tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
              {currency}{fmt(requiredAmount)}
            </p>
          </div>
          <div
            className={`rounded-2xl px-3 py-2 ${
              shortfall
                ? "bg-red-50 dark:bg-red-950/40"
                : "bg-emerald-50 dark:bg-emerald-950/30"
            }`}
          >
            <p
              className={`text-[10px] font-semibold uppercase tracking-wide ${
                shortfall ? "text-red-400" : "text-emerald-600/80 dark:text-emerald-400/80"
              }`}
            >
              Available
            </p>
            <p
              className={`mt-0.5 text-[15px] font-bold tabular-nums tracking-[-0.02em] ${
                shortfall
                  ? "text-red-600 dark:text-red-400"
                  : "text-emerald-700 dark:text-emerald-400"
              }`}
            >
              {currency}{fmt(availableAmount)}
            </p>
          </div>
        </div>
      ) : null}

      {/* Mobile slide */}
      <div className="lg:hidden">
        <SlideToConfirm
          side={side}
          label={slideLabel}
          loadingLabel={loadingLabel}
          successLabel={successLabel}
          loading={loading}
          success={success}
          disabled={disabled || success}
          onConfirm={onConfirm}
        />
      </div>

      {/* Desktop click */}
      <button
        type="button"
        onClick={onConfirm}
        disabled={disabled || loading || success}
        className={`hidden lg:flex ${
          success
            ? "flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3.5 text-[15px] font-bold text-white"
            : btnClass
        }`}
      >
        {success ? (
          <>
            <Check className="size-5" strokeWidth={3} />
            {successLabel}
          </>
        ) : loading ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            {loadingLabel}
          </>
        ) : (
          label || (isBuy ? "Buy" : "Sell")
        )}
      </button>
    </div>
  );
}

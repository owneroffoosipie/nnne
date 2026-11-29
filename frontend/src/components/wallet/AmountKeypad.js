"use client";

import { Delete } from "lucide-react";
import { QUICK_AMOUNTS, formatAmountDisplay } from "@/lib/walletUi";
import { unlockWalletSuccessAudio } from "@/lib/walletSuccessSound";

/** Compact on short phones so keypad + Continue fit without heavy scroll. */
const KEY_CLASS =
  "flex h-11 items-center justify-center rounded-xl bg-white text-lg font-semibold text-zinc-900 shadow-[0_1px_3px_rgba(15,23,42,0.06)] ring-1 ring-zinc-100 transition-transform active:scale-95 dark:bg-zinc-900 dark:text-zinc-50 dark:ring-zinc-800 " +
  "min-[400px]:h-12 sm:h-14 sm:rounded-2xl sm:text-xl " +
  "[@media(max-height:720px)]:h-10 [@media(max-height:720px)]:text-base [@media(max-height:720px)]:rounded-xl " +
  "[@media(max-height:640px)]:h-9";

export default function AmountKeypad({
  value,
  onChange,
  label = "Enter amount",
  minHint,
  maxDigits = 8,
  showQuickAmounts = true,
}) {
  const appendDigit = (digit) => {
    unlockWalletSuccessAudio();
    const next = `${value || ""}${digit}`.replace(/^0+(?=\d)/, "");
    if (next.length > maxDigits) return;
    onChange(next);
  };

  const backspace = () => {
    unlockWalletSuccessAudio();
    onChange((value || "").slice(0, -1));
  };

  const setQuick = (amount) => {
    unlockWalletSuccessAudio();
    onChange(String(amount));
  };

  const display = formatAmountDisplay(value);

  return (
    <div className="select-none touch-manipulation">
      <p className="text-center text-[10px] font-semibold uppercase tracking-wide text-zinc-500 sm:text-[11px]">
        {label}
      </p>
      <div
        className="mt-2 flex min-h-[52px] items-center justify-center rounded-xl bg-[var(--dash-bg)] px-3 py-2.5 dark:bg-zinc-800/50 sm:mt-3 sm:min-h-[64px] sm:rounded-2xl sm:px-4 sm:py-3.5 [@media(max-height:720px)]:mt-1.5 [@media(max-height:720px)]:min-h-[44px] [@media(max-height:720px)]:py-2"
        aria-live="polite"
        aria-label={`Amount rupees ${display}`}
      >
        <span className="text-3xl font-bold tabular-nums tracking-[-0.03em] text-zinc-900 dark:text-zinc-50 sm:text-4xl [@media(max-height:720px)]:text-[28px] [@media(max-height:640px)]:text-2xl">
          ₹{display}
        </span>
      </div>
      {minHint ? (
        <p className="mt-1.5 text-center text-[11px] text-zinc-500 [@media(max-height:720px)]:mt-1">
          {minHint}
        </p>
      ) : null}

      {showQuickAmounts ? (
        <div className="mt-3 flex flex-wrap justify-center gap-1.5 sm:mt-4 sm:gap-2 [@media(max-height:720px)]:mt-2">
          {QUICK_AMOUNTS.map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => setQuick(a)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors sm:px-3 sm:py-1.5 sm:text-xs ${
                Number(value) === a
                  ? "bg-primary/10 text-primary ring-1 ring-primary/25"
                  : "bg-white text-zinc-600 ring-1 ring-zinc-200 hover:bg-zinc-50 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-700"
              }`}
            >
              ₹{a.toLocaleString("en-IN")}
            </button>
          ))}
        </div>
      ) : null}

      <div className="mt-3 grid grid-cols-3 gap-1.5 sm:mt-5 sm:gap-2.5 [@media(max-height:720px)]:mt-2 [@media(max-height:720px)]:gap-1.5">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
          <button key={d} type="button" onClick={() => appendDigit(String(d))} className={KEY_CLASS}>
            {d}
          </button>
        ))}
        <button type="button" onClick={backspace} className={`${KEY_CLASS} text-zinc-500`} aria-label="Delete">
          <Delete className="size-4 sm:size-5" />
        </button>
        <button type="button" onClick={() => appendDigit("0")} className={KEY_CLASS}>
          0
        </button>
        <div aria-hidden className="pointer-events-none opacity-0" />
      </div>
    </div>
  );
}

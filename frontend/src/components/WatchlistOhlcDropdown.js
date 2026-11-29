"use client";

import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { useLtpToken } from "@/hooks/useLtp";

function fmtPrice(n, currency = "₹") {
  if (n == null || n === "" || Number.isNaN(Number(n))) return "—";
  const num = Number(n);
  const formatted = num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${currency}${formatted}`;
}

export function WatchlistOhlcToggle({ open, onToggle }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={`flex size-6 shrink-0 items-center justify-center rounded-md border transition-colors ${
        open
          ? "border-primary/40 bg-primary/10 text-primary"
          : "border-zinc-200 bg-zinc-50 text-zinc-500 hover:bg-zinc-100 dark:border-border dark:bg-zinc-800/60 dark:text-muted-foreground dark:hover:bg-zinc-800"
      }`}
      aria-expanded={open}
      aria-label={open ? "Hide OHLC" : "Show OHLC"}
      title="Day OHLC"
    >
      <ChevronDown className={`size-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
    </button>
  );
}

export function WatchlistOhlcExpandPanel({
  open,
  instrumentToken,
  currency = "₹",
}) {
  const { ltp, ohlc } = useLtpToken(instrumentToken);

  const cells = [
    { label: "Open", value: ohlc?.open },
    { label: "High", value: ohlc?.high },
    { label: "Low", value: ohlc?.low },
    { label: "Close", value: ohlc?.close ?? ltp },
  ];
  const hasData = cells.some((c) => c.value != null && !Number.isNaN(Number(c.value)));

  if (!instrumentToken) return null;

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="ohlc-panel"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
          className="overflow-hidden"
        >
          <div
            className="border-t border-zinc-100 bg-zinc-50/80 px-5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/40"
            onClick={(e) => e.stopPropagation()}
          >
            {hasData ? (
              <div className="grid grid-cols-4 gap-2">
                {cells.map(({ label, value }) => (
                  <div key={label} className="min-w-0 text-center">
                    <p className="text-[9px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-muted-foreground">
                      {label}
                    </p>
                    <p className="mt-0.5 text-[11px] font-bold tabular-nums text-zinc-900 dark:text-foreground">
                      {fmtPrice(value, currency)}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-center text-[10px] text-zinc-500 dark:text-muted-foreground">
                Day OHLC not available yet
              </p>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

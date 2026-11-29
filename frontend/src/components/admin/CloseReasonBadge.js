"use client";

const STYLES = {
  tp: "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900",
  sl: "bg-red-100 text-red-800 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900",
  manual: "bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
  admin: "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900",
  liquidation: "bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-900",
};

export default function CloseReasonBadge({ closeReason, closeReasonLabel, status, compact = false }) {
  if (status !== "closed" || !closeReasonLabel) {
    return compact ? null : <span className="text-xs text-zinc-400">—</span>;
  }

  const style = STYLES[closeReason] || STYLES.manual;

  return (
    <span
      className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${style}`}
      title={closeReasonLabel}
    >
      {closeReasonLabel}
    </span>
  );
}

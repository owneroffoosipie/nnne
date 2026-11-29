"use client";

function fmtPrice(n) {
  if (n == null || n === "") return null;
  const num = Number(n);
  if (!Number.isFinite(num)) return null;
  return num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

export default function SlTpCell({ pendingGtt, slTpLabel, slTpEnabled, slTpTypeLabel, hasTp, hasSl, compact = false }) {
  const enabled = slTpEnabled ?? !!pendingGtt;

  if (!enabled) {
    return (
      <div className="space-y-0.5">
        <span className="inline-flex rounded-md bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
          Not set
        </span>
        {!compact && (
          <p className="text-[10px] text-zinc-400">No pending SL/TP on this position</p>
        )}
      </div>
    );
  }

  const gtt = pendingGtt || {};
  const tp = fmtPrice(gtt.triggerPrice);
  const sl = fmtPrice(gtt.stopLossPrice);
  const typeLabel = slTpTypeLabel || gtt.exitTypeLabel || gtt.orderKindLabel || "SL / TP active";
  const showTp = hasTp ?? gtt.hasTp ?? !!tp;
  const showSl = hasSl ?? gtt.hasSl ?? !!sl;

  if (compact && slTpLabel) {
    return (
      <span className="text-[11px] font-medium text-violet-700 dark:text-violet-300" title={typeLabel}>
        {slTpLabel}
      </span>
    );
  }

  return (
    <div className="min-w-[100px] space-y-1 text-[11px] leading-snug">
      <div className="flex flex-wrap items-center gap-1">
        <span className="inline-flex rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
          Active
        </span>
        <span className="inline-flex rounded-md bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-800 dark:bg-violet-950/50 dark:text-violet-300">
          {typeLabel}
        </span>
      </div>
      {showTp && tp ? (
        <p className="font-semibold text-emerald-600 dark:text-emerald-400">
          TP (target): ₹{tp}
        </p>
      ) : null}
      {showSl && sl ? (
        <p className="font-semibold text-red-600 dark:text-red-400">
          SL (stop): ₹{sl}
        </p>
      ) : null}
      {gtt.lots > 0 ? (
        <p className="text-zinc-500">{gtt.lots} lot{gtt.lots === 1 ? "" : "s"} covered</p>
      ) : null}
    </div>
  );
}

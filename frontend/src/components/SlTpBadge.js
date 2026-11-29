"use client";

function fmtPrice(n) {
  if (n == null || n === "") return null;
  const num = Number(n);
  if (!Number.isFinite(num)) return null;
  return num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

/** Compact SL/TP indicator for portfolio position rows. */
export default function SlTpBadge({
  pendingGtt,
  slTpLabel,
  slTpEnabled,
  hasTp,
  hasSl,
  showWhenUnset = false,
}) {
  const enabled = slTpEnabled ?? !!pendingGtt;
  if (!enabled) {
    if (!showWhenUnset) return null;
    return (
      <span className="inline-flex rounded bg-zinc-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-zinc-400 dark:bg-zinc-800">
        No SL/TP
      </span>
    );
  }

  const gtt = pendingGtt || {};
  const label =
    slTpLabel ||
    [hasTp ?? gtt.hasTp ? "TP" : null, hasSl ?? gtt.hasSl ? "SL" : null].filter(Boolean).join("/") ||
    "SL/TP";
  const tp = fmtPrice(gtt.triggerPrice);
  const sl = fmtPrice(gtt.stopLossPrice);
  const titleParts = ["Active SL/TP"];
  if (tp) titleParts.push(`TP ₹${tp}`);
  if (sl) titleParts.push(`SL ₹${sl}`);
  if (gtt.lots > 0) titleParts.push(`${gtt.lots} lot${gtt.lots === 1 ? "" : "s"}`);

  return (
    <span
      className="inline-flex items-center gap-0.5 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:bg-violet-950/40 dark:text-violet-300"
      title={titleParts.join(" · ")}
    >
      {label}
    </span>
  );
}

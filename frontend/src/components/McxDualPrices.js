"use client";

import { memo } from "react";
import { useLtpToken } from "@/hooks/useLtp";
import { fmtMcxPrice } from "@/lib/mcxPrices";

/**
 * Live Future + MCX spot prices for commodity option rows (MCX tab, option chain header).
 */
function McxDualPricesInner({ mcxToken, futureToken, size = "sm", align = "right" }) {
  const mcxTok = mcxToken ? String(mcxToken).trim() : null;
  const futTok = futureToken ? String(futureToken).trim() : null;
  const { ltp: mcxLtp } = useLtpToken(mcxTok);
  const { ltp: futLtp } = useLtpToken(futTok);

  const mcxVal = mcxLtp != null && !Number.isNaN(Number(mcxLtp)) ? Number(mcxLtp) : null;
  const futVal = futLtp != null && !Number.isNaN(Number(futLtp)) ? Number(futLtp) : null;

  if (!mcxTok && !futTok) {
    return <p className="text-sm text-zinc-400">—</p>;
  }

  const textSize = size === "md" ? "text-sm" : "text-xs";
  const labelSize = size === "md" ? "text-[11px]" : "text-[10px]";
  const alignClass = align === "left" ? "items-start text-left" : "items-end text-right";

  return (
    <div className={`flex flex-col gap-0.5 ${alignClass}`}>
      {futTok && (
        <div className={`${textSize} leading-tight tabular-nums`}>
          <span className={`${labelSize} font-semibold uppercase text-zinc-400`}>Fut </span>
          <span className="font-semibold text-zinc-900 dark:text-foreground">{fmtMcxPrice(futVal)}</span>
        </div>
      )}
      {mcxTok && (
        <div className={`${textSize} leading-tight tabular-nums`}>
          <span className={`${labelSize} font-semibold uppercase text-zinc-400`}>MCX </span>
          <span className="font-semibold text-zinc-900 dark:text-foreground">{fmtMcxPrice(mcxVal)}</span>
        </div>
      )}
    </div>
  );
}

const McxDualPrices = memo(McxDualPricesInner);
export default McxDualPrices;

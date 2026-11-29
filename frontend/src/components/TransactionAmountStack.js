"use client";

import {
  amountColorClass,
  formatMarginReturnedLine,
  formatSignedAmount,
  isCloseStyleTypeStrict,
} from "@/lib/transactionAmount";

/**
 * Primary amount (P&L / margin blocked) plus optional margin-returned line on closes.
 */
export default function TransactionAmountStack({
  amount,
  type,
  description,
  title,
  className = "",
  primaryClassName = "text-[13px] font-semibold tabular-nums shrink-0",
  secondaryClassName = "text-[11px] font-medium tabular-nums text-sky-700 dark:text-sky-400",
  align = "end",
}) {
  const formatted = formatSignedAmount(amount, type, description, title);
  const colorClass = amountColorClass(amount, type, description, title);
  const marginLine =
    isCloseStyleTypeStrict(type, title) ? formatMarginReturnedLine(description) : null;

  const alignClass = align === "start" ? "items-start text-left" : "items-end text-right";

  if (formatted == null && !marginLine) {
    return <span className={`text-zinc-400 font-medium text-xs ${className}`}>Filled</span>;
  }

  return (
    <div className={`flex flex-col gap-0.5 ${alignClass} ${className}`}>
      {formatted != null && formatted !== "Neutral" ? (
        <span className={`${primaryClassName} ${colorClass}`}>{formatted}</span>
      ) : formatted === "Neutral" ? (
        <span className={`${primaryClassName} text-zinc-400 font-medium`}>Filled</span>
      ) : null}
      {marginLine ? <span className={secondaryClassName}>{marginLine}</span> : null}
    </div>
  );
}

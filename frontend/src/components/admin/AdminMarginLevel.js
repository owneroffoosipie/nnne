"use client";

import { formatMarginLevel } from "@/lib/marginLevel";
import InlineLossLimitEditor from "@/components/admin/InlineLossLimitEditor";

export function marginLevelTextClass(user) {
  if (!user) return "text-zinc-400";
  if (user.atLiquidationRisk) return "text-red-600 font-semibold";
  if (user.inMarginCall) return "text-amber-600 font-semibold";
  return "text-zinc-900 dark:text-foreground";
}

export function MarginLevelCell({
  user,
  compact = false,
  /** Show editable loss limit beside margin % */
  editableLossLimit = false,
  onLossLimitSaved,
}) {
  if (!user) {
    return <span className="text-zinc-400">—</span>;
  }
  const hasMargin = user.marginLevel != null;
  const label = hasMargin ? formatMarginLevel(user.marginLevel) : "—";
  const hint =
    user.atLiquidationRisk
      ? "Liquidation risk"
      : user.inMarginCall
        ? "Margin call"
        : null;

  return (
    <div className={compact ? "inline-flex flex-col items-end gap-1" : "leading-tight space-y-1"}>
      <div className="inline-flex flex-wrap items-center justify-end gap-2">
        <span className={`tabular-nums ${hasMargin ? marginLevelTextClass(user) : "text-zinc-400"}`}>
          {label}
        </span>
        {editableLossLimit ? (
          <InlineLossLimitEditor
            user={user}
            compact={compact}
            onSaved={onLossLimitSaved}
          />
        ) : null}
      </div>
      {hint && !compact && (
        <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wide text-zinc-400">{hint}</p>
      )}
    </div>
  );
}

export function UserMarginSummary({ user }) {
  if (!user) return null;
  return (
    <>
      <div>
        <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">Margin level</p>
        <p className={`text-xl font-bold tabular-nums ${marginLevelTextClass(user)}`}>
          {formatMarginLevel(user.marginLevel)}
        </p>
        {user.inMarginCall && (
          <p className="mt-0.5 text-[10px] text-amber-600">Margin call (≤ {user.marginCallLevel ?? 120}%)</p>
        )}
        {user.atLiquidationRisk && (
          <p className="mt-0.5 text-[10px] text-red-600">At liquidation risk</p>
        )}
      </div>
      {user.balanceLossPct != null && Number.isFinite(Number(user.balanceLossPct)) && (
        <div>
          <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">Open loss / wallet</p>
          <p className="text-xl font-bold tabular-nums text-zinc-900 dark:text-foreground">
            {Number(user.balanceLossPct).toFixed(1)}%
          </p>
        </div>
      )}
    </>
  );
}

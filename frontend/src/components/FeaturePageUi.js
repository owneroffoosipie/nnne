"use client";

import Link from "next/link";
import { Loader2 } from "lucide-react";
import { BTN_PRIMARY, BTN_SECONDARY, INPUT_CLASS, LABEL_CLASS, PAGE_BG, TRADE_CARD } from "@/lib/tradeUi";
import { TradePageHeader } from "@/components/TradeOrderUi";
import TradeBottomSheet from "@/components/TradeBottomSheet";
import { SheetHeader, SheetScaffold } from "@/components/TradeSheetUi";
import EmptyState from "@/components/EmptyState";

export { TradePageHeader, BTN_PRIMARY, BTN_SECONDARY, INPUT_CLASS, LABEL_CLASS, PAGE_BG, TRADE_CARD };

export function FeaturePageShell({ children, wide = false, className = "" }) {
  return (
    <div
      className={`mx-auto w-full pb-[var(--mobile-bottom-nav-offset)] lg:pb-8 ${wide ? "max-w-7xl" : "max-w-lg lg:max-w-5xl"} ${className}`}
    >
      {children}
    </div>
  );
}

export function FeaturePageBody({ children, className = "" }) {
  return <div className={`space-y-4 p-4 lg:px-8 lg:py-6 ${className}`}>{children}</div>;
}

export function FeatureCard({ children, className = "", padding = "p-4 lg:p-5", ...props }) {
  return (
    <div className={`${TRADE_CARD} ${padding} ${className}`} {...props}>
      {children}
    </div>
  );
}

export function FeatureStatCard({ label, value, icon: Icon, tone = "blue", sub }) {
  const iconBg =
    tone === "emerald"
      ? "bg-emerald-500/10 text-emerald-600"
      : tone === "amber"
        ? "bg-amber-500/10 text-amber-600"
        : "bg-primary/10 text-primary";
  return (
    <FeatureCard>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#8E95A1]">{label}</p>
          <p className="mt-1 text-xl font-bold tabular-nums tracking-[-0.02em] text-[#0A0A0A] dark:text-zinc-50 lg:text-2xl">
            {value}
          </p>
          {sub ? <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{sub}</p> : null}
        </div>
        {Icon ? (
          <div className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${iconBg}`}>
            <Icon className="size-5" />
          </div>
        ) : null}
      </div>
    </FeatureCard>
  );
}

export function FeatureHeroCard({ children, className = "" }) {
  return (
    <div
      className={`rounded-2xl bg-gradient-to-br from-primary via-[var(--primary)] to-primary p-5 text-white shadow-[0_8px_30px_hsl(340_72%_40%/0.28)] ring-1 ring-white/10 ${className}`}
    >
      {children}
    </div>
  );
}

export function FeatureBadge({ children, tone = "emerald" }) {
  const cls =
    tone === "blue"
      ? "bg-primary/10 text-primary"
      : tone === "amber"
        ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
        : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${cls}`}>
      {children}
    </span>
  );
}

export function FeatureSectionTitle({ children, action }) {
  return (
    <div className="flex items-center justify-between gap-2 px-0.5">
      <h2 className="text-sm font-bold tracking-[-0.02em] text-[#0A0A0A] dark:text-zinc-50">{children}</h2>
      {action}
    </div>
  );
}

export function FeatureListCard({ title, children, className = "" }) {
  return (
    <FeatureCard padding="p-0" className={`overflow-hidden ${className}`}>
      {title ? (
        <p className="border-b border-zinc-100 px-4 py-3 text-sm font-semibold text-zinc-900 dark:border-zinc-800 dark:text-zinc-50">
          {title}
        </p>
      ) : null}
      <div className="divide-y divide-zinc-100 dark:divide-zinc-800">{children}</div>
    </FeatureCard>
  );
}

export function FeatureListRow({ children, className = "" }) {
  return <div className={`flex items-center justify-between gap-3 px-4 py-3 ${className}`}>{children}</div>;
}

export function FeatureEmptyState({ icon, title, subtitle, action }) {
  return (
    <div className="rounded-2xl border border-dashed border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900/40">
      <EmptyState icon={icon} title={title} subtitle={subtitle} action={action} />
    </div>
  );
}

export function FeatureLoader({ label = "Loading…" }) {
  return (
    <div className="flex flex-col items-center justify-center py-20">
      <Loader2 className="size-8 animate-spin text-primary" />
      {label ? <p className="mt-3 text-sm text-zinc-500">{label}</p> : null}
    </div>
  );
}

export function FeatureAlert({ type = "error", children }) {
  const cls =
    type === "success"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"
      : type === "info"
        ? "border-primary/20 bg-primary/5 text-primary dark:text-blue-300"
        : "border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300";
  return <div className={`rounded-xl border px-4 py-3 text-sm font-medium ${cls}`}>{children}</div>;
}

export function FeatureModal({
  open,
  onClose,
  title,
  subtitle,
  badge,
  symbol,
  children,
  footer,
  disableClose = false,
}) {
  return (
    <TradeBottomSheet open={open} onClose={disableClose ? undefined : onClose}>
      <SheetScaffold
        header={
          <SheetHeader
            title={title}
            subtitle={subtitle}
            badge={badge}
            symbol={symbol || title}
            onClose={() => {
              if (!disableClose) onClose?.();
            }}
          />
        }
        footer={footer}
      >
        {children}
      </SheetScaffold>
    </TradeBottomSheet>
  );
}

export function FeatureBlockedState({ title, message, backHref = "/dashboard/profile" }) {
  return (
    <FeaturePageShell>
      <FeaturePageBody className="flex min-h-[60vh] flex-col items-center justify-center text-center">
        <FeatureEmptyState
          title={title}
          subtitle={message}
          action={
            <Link href={backHref} className={BTN_PRIMARY}>
              Go back
            </Link>
          }
        />
      </FeaturePageBody>
    </FeaturePageShell>
  );
}

"use client";

import Link from "next/link";
import { ArrowLeft, Cpu } from "lucide-react";
import { getImageUrl } from "@/lib/imageUrl";

export function AlgoBotFace({ className = "size-10" }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" fill="none">
      <rect x="14" y="18" width="36" height="32" rx="8" stroke="currentColor" strokeWidth="2.4" />
      <rect x="22" y="8" width="20" height="8" rx="3" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="26" cy="32" r="4.2" fill="currentColor" />
      <circle cx="38" cy="32" r="4.2" fill="currentColor" />
      <path d="M26 42h12" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M14 28H8M56 28h-6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function AlgoStatusChip({ children, tone = "live" }) {
  const cls =
    tone === "warn"
      ? "algo-chip algo-chip--warn"
      : tone === "idle"
        ? "algo-chip algo-chip--idle"
        : "algo-chip";
  return (
    <span className={cls}>
      <span className="algo-led" />
      {children}
    </span>
  );
}

export function AlgoBotAvatar({ src, alt = "", size = "md" }) {
  const box = size === "lg" ? "size-16" : size === "sm" ? "size-10" : "size-12";
  return (
    <div className={`algo-bot-avatar ${box}`}>
      {src ? (
        <img src={getImageUrl(src)} alt={alt} className="size-full object-cover" />
      ) : (
        <AlgoBotFace className={size === "lg" ? "size-9" : "size-6"} />
      )}
    </div>
  );
}

export function AlgoPageShell({ children, wide = false, className = "" }) {
  return (
    <div className={`algo-hud min-h-full ${className}`}>
      <div className={`relative z-[1] mx-auto w-full pb-[var(--mobile-bottom-nav-offset)] lg:pb-8 ${wide ? "max-w-7xl" : "max-w-lg lg:max-w-5xl"}`}>
        {children}
      </div>
    </div>
  );
}

export function AlgoHeader({ title, subtitle, backHref, status = "Active" }) {
  return (
    <div className="algo-header">
      {backHref ? (
        <Link href={backHref} className="algo-back" aria-label="Back">
          <ArrowLeft className="size-5" />
        </Link>
      ) : (
        <div className="algo-back algo-back--static">
          <Cpu className="size-5" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="algo-title">{title}</h1>
          {status ? <AlgoStatusChip>{status}</AlgoStatusChip> : null}
        </div>
        {subtitle ? <p className="algo-subtitle">{subtitle}</p> : null}
      </div>
    </div>
  );
}

export function AlgoCard({ children, className = "", padding = "p-4", as: Tag = "div", ...props }) {
  return (
    <Tag className={`algo-card ${padding} ${className}`} {...props}>
      {children}
    </Tag>
  );
}

export function AlgoHero({ children, className = "" }) {
  return <div className={`algo-hero ${className}`}>{children}</div>;
}

export function AlgoLinkRow({ href, children }) {
  return (
    <Link href={href} className="algo-link-row">
      {children}
    </Link>
  );
}

export function AlgoEmpty({ icon: Icon = Cpu, title, subtitle, action }) {
  return (
    <AlgoCard className="flex flex-col items-center py-16 text-center" padding="px-6 py-16">
      <div className="algo-bot-avatar mb-4 size-16">
        <Icon className="size-8" />
      </div>
      <p className="text-base font-semibold text-zinc-900 dark:text-foreground">{title}</p>
      {subtitle ? <p className="mt-2 max-w-xs text-sm text-zinc-500 dark:text-muted-foreground">{subtitle}</p> : null}
      {action ? <div className="mt-6 w-full max-w-xs">{action}</div> : null}
    </AlgoCard>
  );
}

export const ALGO_BTN =
  "algo-btn flex w-full items-center justify-center gap-2 py-3.5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45";
export const ALGO_BTN_GHOST =
  "flex w-full items-center justify-center gap-2 rounded-2xl border border-zinc-200 bg-white py-3.5 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-40 dark:border-border dark:bg-card dark:text-foreground dark:hover:bg-zinc-800";
export const ALGO_INPUT =
  "w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-primary/40 focus:ring-2 focus:ring-primary/15 dark:border-border dark:bg-card dark:text-foreground";
export const ALGO_LABEL =
  "mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-muted-foreground";

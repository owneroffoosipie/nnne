"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function WalletFlowShell({ title, step, totalSteps, children, footer, compact = false }) {
  return (
    <div
      className={`min-h-full bg-[var(--dash-bg)] dark:bg-background lg:pb-8 ${
        footer
          ? "pb-[calc(var(--mobile-bottom-nav-offset,0px)+4.75rem)]"
          : "pb-28"
      }`}
    >
      <div
        className={`mx-auto max-w-md px-4 lg:max-w-lg lg:pt-5 ${
          compact ? "pt-2 [@media(max-height:720px)]:pt-1.5" : "pt-3"
        }`}
      >
        <div
          className={`flex items-center gap-3 ${
            compact ? "mb-3 [@media(max-height:720px)]:mb-2" : "mb-5"
          }`}
        >
          <Link
            href="/dashboard/wallet"
            className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white text-zinc-700 shadow-sm ring-1 ring-zinc-100 transition-colors hover:bg-zinc-50 dark:bg-zinc-900 dark:text-zinc-200 dark:ring-zinc-800 [@media(max-height:720px)]:size-9"
            aria-label="Back to wallet"
          >
            <ArrowLeft className="size-5" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50 [@media(max-height:720px)]:text-base">
              {title}
            </h1>
            {totalSteps > 1 ? (
              <p className="text-[11px] text-zinc-500">
                Step {step} of {totalSteps}
              </p>
            ) : null}
          </div>
        </div>

        {totalSteps > 1 ? (
          <div
            className={`flex gap-1.5 ${
              compact ? "mb-3 [@media(max-height:720px)]:mb-2" : "mb-5"
            }`}
          >
            {Array.from({ length: totalSteps }, (_, i) => (
              <div
                key={i}
                className={`h-1 flex-1 rounded-full transition-colors ${
                  i + 1 <= step ? "bg-primary" : "bg-zinc-200 dark:bg-zinc-700"
                }`}
              />
            ))}
          </div>
        ) : null}

        <div
          className={`rounded-2xl bg-white shadow-[0_1px_3px_rgba(15,23,42,0.05)] ring-1 ring-zinc-100 dark:bg-zinc-900/60 dark:ring-zinc-800 ${
            compact
              ? "p-3 sm:p-5 [@media(max-height:720px)]:p-2.5"
              : "p-4 sm:p-5"
          }`}
        >
          {children}
        </div>
      </div>

      {footer ? (
        <div className="fixed inset-x-0 bottom-[var(--mobile-bottom-nav-offset,0px)] z-20 border-t border-zinc-200/80 bg-[var(--dash-bg)]/95 px-4 py-2.5 backdrop-blur-md dark:border-zinc-800 dark:bg-background/95 lg:static lg:mx-auto lg:mt-4 lg:max-w-lg lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none [@media(max-height:720px)]:py-2">
          {footer}
        </div>
      ) : null}
    </div>
  );
}

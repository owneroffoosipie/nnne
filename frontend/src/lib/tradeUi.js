/** Shared buy/sell / order ticket design — matches dashboard radius + magenta accent. */

export const PAGE_BG = "min-h-full bg-[var(--dash-bg)] dark:bg-background";

/** Extra bottom pad clears fixed slide bar + required/available strip + mobile footer nav. */
export const TRADE_SHELL =
  "mx-auto max-w-md space-y-3 px-4 pb-[calc(var(--mobile-bottom-nav-offset,0px)+8.75rem)] pt-2 lg:mt-2 lg:pb-12";

export const TRADE_CARD =
  "rounded-xl bg-[var(--dash-muted)]/70 p-3 dark:bg-zinc-900/50";

export const TRADE_CARD_SOFT =
  "rounded-xl border border-zinc-100/80 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950/40";

export const TRADE_HEADER =
  "sticky top-0 z-10 bg-[var(--dash-bg)]/95 px-4 py-2.5 backdrop-blur-md dark:bg-background/95";

export const INPUT_CLASS =
  "w-full rounded-xl border-0 bg-white px-3.5 py-3 text-[15px] font-semibold tabular-nums text-[#0B1220] outline-none ring-1 ring-zinc-200/80 transition focus:ring-2 focus:ring-primary/30 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-zinc-700";

export const LABEL_CLASS =
  "mb-1.5 block text-[10px] font-bold uppercase tracking-[0.08em] text-zinc-400";

export const BTN_BUY =
  "flex w-full items-center justify-center gap-2 rounded-xl bg-buy py-3.5 text-[15px] font-bold tracking-[-0.01em] text-buy-foreground shadow-[0_8px_24px_rgba(16,185,129,0.35)] transition-all active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none";

export const BTN_SELL =
  "flex w-full items-center justify-center gap-2 rounded-xl bg-sell py-3.5 text-[15px] font-bold tracking-[-0.01em] text-sell-foreground shadow-[0_8px_24px_rgba(239,68,68,0.35)] transition-all active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none";

export const BTN_PRIMARY = BTN_BUY;

export const BTN_SECONDARY =
  "flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white py-4 text-[15px] font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200";

export const ORDER_TAB_WRAP =
  "flex items-center gap-1 rounded-xl bg-[var(--dash-muted)] p-1 dark:bg-zinc-900/70";

export const ORDER_TAB_ACTIVE =
  "flex-1 rounded-lg bg-white px-3 py-2 text-[12px] font-bold text-[#0B1220] shadow-sm dark:bg-zinc-800 dark:text-zinc-50";

export const ORDER_TAB_INACTIVE =
  "flex-1 rounded-lg px-3 py-2 text-[12px] font-semibold text-zinc-400 transition-colors hover:text-zinc-700 dark:hover:text-zinc-200";

export const MARGIN_PANEL =
  "rounded-xl bg-white p-3 text-[13px] ring-1 ring-zinc-100 dark:bg-zinc-950/50 dark:ring-zinc-800";

export const TRADE_ALERT_ERROR =
  "rounded-xl bg-rose-50 px-3.5 py-2.5 text-[13px] font-medium text-rose-700 ring-1 ring-rose-100 dark:bg-rose-950/30 dark:text-rose-300 dark:ring-rose-900/40";

export const TRADE_ALERT_WARN =
  "rounded-xl bg-amber-50 px-3.5 py-2.5 text-[13px] font-medium text-amber-800 ring-1 ring-amber-100 dark:bg-amber-950/30 dark:text-amber-200 dark:ring-amber-900/40";

export const TRADE_ALERT_OK =
  "rounded-xl bg-primary/8 px-3.5 py-2.5 text-[13px] font-medium text-primary ring-1 ring-primary/15";

export const SIDE_BUY_PILL =
  "rounded-lg bg-buy px-3 py-1.5 text-[11px] font-bold text-buy-foreground shadow-sm";

export const SIDE_SELL_PILL =
  "rounded-lg bg-sell px-3 py-1.5 text-[11px] font-bold text-sell-foreground shadow-sm";

export const BADGE_BUY =
  "shrink-0 rounded-lg bg-buy px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-buy-foreground";

export const BADGE_SELL =
  "shrink-0 rounded-lg bg-sell px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sell-foreground";

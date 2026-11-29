/**
 * Shared user-panel design system — one radius, one accent, one row language.
 */

/** Controls, chips, cards, search — same 12px radius everywhere. */
export const DASH_RADIUS = "rounded-xl";

export const DASH_CANVAS = "bg-[var(--dash-bg)] dark:bg-background";
export const DASH_PAGE = `min-h-full ${DASH_CANVAS}`;
export const DASH_PAGE_FILL =
  `flex h-full min-h-0 flex-1 flex-col overflow-hidden ${DASH_CANVAS}`;
export const DASH_SURFACE = "bg-[var(--dash-surface)] dark:bg-[var(--dash-surface)]";

export const DASH_CARD =
  "rounded-xl border border-zinc-100 bg-white dark:border-zinc-800 dark:bg-[var(--dash-surface)]";
export const DASH_ELEVATED_CARD =
  "rounded-2xl bg-white shadow-[0_1px_3px_rgba(15,23,42,0.06)] ring-1 ring-zinc-100/90 dark:bg-[var(--dash-surface)] dark:ring-zinc-800";

export const DASH_SEARCH =
  "flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl bg-[var(--dash-muted)] px-3.5 dark:bg-zinc-900/60";

export const DASH_ICON_BTN =
  "flex size-11 shrink-0 items-center justify-center rounded-xl bg-[var(--dash-muted)] text-zinc-500 transition-colors hover:text-zinc-700 dark:bg-zinc-900/60 dark:hover:text-zinc-300";

export const DASH_ICON_BTN_ACTIVE =
  "flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary";

export const DASH_CHIP =
  "shrink-0 rounded-xl px-3 py-1.5 text-[12px] font-semibold transition-colors";

export const DASH_CHIP_ACTIVE = "bg-primary text-primary-foreground";
export const DASH_CHIP_IDLE =
  "bg-[var(--dash-muted)] text-zinc-500 hover:text-zinc-700 dark:bg-zinc-900/60";

export const DASH_LINK = "font-semibold text-primary hover:text-primary/80";
export const DASH_FOCUS =
  "outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/15";
export const DASH_SPIN =
  "size-6 animate-spin rounded-full border-2 border-primary border-t-transparent";
export const DASH_AVATAR =
  "flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[13px] font-bold text-primary";
export const DASH_SIDEBAR_ACTIVE = "bg-primary/10 text-primary";
export const DASH_SIDEBAR_IDLE =
  "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-foreground";

/**
 * Live price / day-change colors — classic market green / red.
 */
export const DASH_UP = "#059669";
export const DASH_DOWN = "#E11D48";
export const DASH_FLAT = "#94A3B8";
export const DASH_UP_FILL = "rgba(5, 150, 105, 0.14)";
export const DASH_DOWN_FILL = "rgba(225, 29, 72, 0.12)";
export const DASH_UP_TEXT = "text-emerald-600 dark:text-emerald-400";
export const DASH_DOWN_TEXT = "text-red-500 dark:text-red-400";
export const DASH_FLASH_UP = "text-emerald-600 dark:text-emerald-400";
export const DASH_FLASH_DOWN = "text-red-500 dark:text-red-400";

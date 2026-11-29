/** Height reserved for flush mobile bottom nav (bar + safe area). */
export const MOBILE_BOTTOM_NAV_INSET =
  "calc(3.5rem + env(safe-area-inset-bottom, 0px))";

/** @deprecated Use MOBILE_BOTTOM_NAV_INSET */
export const MOBILE_BOTTOM_NAV_OFFSET = MOBILE_BOTTOM_NAV_INSET;

/** Bottom nav uses z-[9999]; sheets must render above it when open. */
export const SHEET_BACKDROP_CLASS =
  "fixed inset-0 z-[10000] bg-black/40 touch-none";

/** Sliding trade sheet panel — stacks above mobile bottom nav. */
export const SHEET_PANEL_CLASS =
  "fixed inset-x-0 bottom-0 z-[10001] flex max-h-[92dvh] flex-col overflow-hidden rounded-t-[28px] bg-white pb-[env(safe-area-inset-bottom,0px)] shadow-[0_-20px_60px_rgba(15,23,42,0.2)] will-change-transform dark:bg-background";

/** Scrollable body inside a portaled sheet (sits flush on screen bottom; covers mobile nav). */
export const SHEET_BODY_CLASS = "min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-4 pb-6 pt-1";

/** Modals opened from inside a sheet (watchlist picker, GTT, SL/TP, etc.) — above trade sheet panel. */
export const SHEET_NESTED_OVERLAY_CLASS =
  "fixed inset-0 z-[10003] flex items-end justify-center bg-black/40 sm:items-center sm:p-4";

/** Inner panel for nested sheet modals (SL/TP, GTT, etc.) */
export const SHEET_NESTED_PANEL_CLASS =
  "relative z-[10004] w-full max-w-sm rounded-t-[28px] bg-white p-4 pb-[max(1.5rem,env(safe-area-inset-bottom,0px))] shadow-xl dark:bg-background sm:rounded-2xl sm:pb-6";

/** Header dropdown dim overlay — same bottom nav carve-out on mobile. */
export const HEADER_OVERLAY_CLASS =
  "fixed inset-x-0 top-0 bottom-[var(--mobile-bottom-nav-offset)] z-[200] bg-black/15 dark:bg-black/30 lg:inset-0 lg:bottom-0";

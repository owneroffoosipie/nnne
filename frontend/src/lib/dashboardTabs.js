/** Footer tabs kept alive on mobile for instant switches. */
export const DASHBOARD_SHELL_TABS = [
  { id: "watchlist", href: "/dashboard/watchlist", label: "Watchlist" },
  { id: "markets", href: "/dashboard/live-market", label: "Markets" },
  { id: "portfolio", href: "/dashboard/portfolio", label: "Portfolio" },
  { id: "ledger", href: "/dashboard/ledger", label: "Orders" },
  { id: "account", href: "/dashboard/profile", label: "Account" },
];

/** @deprecated alias — same as shell tabs */
export const DASHBOARD_PRIMARY_TABS = DASHBOARD_SHELL_TABS;

/**
 * Exact footer routes only.
 * Nested routes like /dashboard/profile/transactions or /dashboard/wallet stay off-shell.
 */
export function primaryTabIdFromPathname(pathname) {
  if (!pathname) return null;
  if (pathname === "/dashboard" || pathname === "/dashboard/watchlist") return "watchlist";
  if (pathname === "/dashboard/live-market") return "markets";
  if (pathname === "/dashboard/portfolio") return "portfolio";
  if (pathname === "/dashboard/ledger") return "ledger";
  if (pathname === "/dashboard/profile") return "account";
  return null;
}

export function isPrimaryDashboardTab(pathname) {
  return primaryTabIdFromPathname(pathname) != null;
}

export function hrefForPrimaryTabId(id) {
  return DASHBOARD_SHELL_TABS.find((t) => t.id === id)?.href || "/dashboard/watchlist";
}

export function labelForPrimaryTabId(id) {
  return DASHBOARD_SHELL_TABS.find((t) => t.id === id)?.label || "Dashboard";
}

/** Soft-sync portfolio ?tab= without remounting Suspense. */
export function replacePortfolioTabUrl(tabId) {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (!tabId || tabId === "open") url.searchParams.delete("tab");
    else url.searchParams.set("tab", tabId);
    const next = `${url.pathname}${url.search}`;
    window.history.replaceState({ ...window.history.state, portfolioTab: tabId || "open" }, "", next);
  } catch {
    /* ignore */
  }
}

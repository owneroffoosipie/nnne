"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  hrefForPrimaryTabId,
  isPrimaryDashboardTab,
  primaryTabIdFromPathname,
} from "@/lib/dashboardTabs";
import { clearStaleSheetScrollLock } from "@/hooks/useSheetScrollLock";

const DashboardTabContext = createContext({
  activeTabId: null,
  displayPathname: "/dashboard/watchlist",
  /** True only when URL is an exact footer tab — never for wallet/history/buy. */
  isPrimaryMobileShell: false,
  switchPrimaryTab: () => false,
});

function softHaptic() {
  if (typeof window === "undefined" || typeof navigator === "undefined") return;
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches
    || window.navigator.standalone === true;
  if (!standalone || !navigator.vibrate) return;
  try {
    navigator.vibrate(10);
  } catch {
    /* ignore */
  }
}

export function DashboardTabProvider({ children, isMobile }) {
  const pathname = usePathname();
  const router = useRouter();
  const pathTabId = primaryTabIdFromPathname(pathname);

  // CRITICAL: shell only when the real URL is a footer tab.
  // Wallet / transactions / buy / sell always use normal {children}.
  const isPrimaryMobileShell = Boolean(isMobile && pathTabId);

  const [pendingTabId, setPendingTabId] = useState(null);

  // Drop pending when URL matches or we left the shell.
  let effectivePending = pendingTabId;
  if (effectivePending && (!pathTabId || effectivePending === pathTabId)) {
    effectivePending = null;
    if (pendingTabId != null) setPendingTabId(null);
  }

  const activeTabId = isPrimaryMobileShell
    ? (effectivePending || pathTabId)
    : null;

  useEffect(() => {
    if (!isMobile) return undefined;
    const onPop = () => {
      const id = primaryTabIdFromPathname(window.location.pathname);
      setPendingTabId(id || null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [isMobile]);

  const switchPrimaryTab = useCallback(
    (href) => {
      const id = primaryTabIdFromPathname(href);
      if (!id || !isMobile) return false;

      clearStaleSheetScrollLock();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("dashboard:navigate"));
      }

      const currentId = effectivePending || pathTabId;
      if (id === currentId && isPrimaryDashboardTab(pathname)) {
        softHaptic();
        return true;
      }

      softHaptic();
      const nextHref = hrefForPrimaryTabId(id);

      // Instant panel flip only while already inside the shell.
      if (pathTabId) setPendingTabId(id);
      router.push(nextHref, { scroll: false });
      return true;
    },
    [effectivePending, isMobile, pathTabId, pathname, router]
  );

  const displayPathname = activeTabId
    ? hrefForPrimaryTabId(activeTabId)
    : pathname;

  const value = useMemo(
    () => ({
      activeTabId,
      displayPathname,
      isPrimaryMobileShell,
      switchPrimaryTab,
    }),
    [activeTabId, displayPathname, isPrimaryMobileShell, switchPrimaryTab]
  );

  return (
    <DashboardTabContext.Provider value={value}>
      {children}
    </DashboardTabContext.Provider>
  );
}

export function useDashboardTab() {
  return useContext(DashboardTabContext);
}

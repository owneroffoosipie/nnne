"use client";

import { lazy, Suspense, useEffect, useState } from "react";
import { DASHBOARD_SHELL_TABS, hrefForPrimaryTabId } from "@/lib/dashboardTabs";
import { useDashboardTab } from "@/context/DashboardTabContext";
import { prefersReducedMotion } from "@/lib/viewTransition";

const WatchlistPage = lazy(() => import("@/app/dashboard/watchlist/page"));
const MarketsPage = lazy(() => import("@/app/dashboard/live-market/page"));
const PortfolioPage = lazy(() => import("@/app/dashboard/portfolio/page"));
const LedgerPage = lazy(() => import("@/app/dashboard/ledger/page"));
const ProfilePage = lazy(() => import("@/app/dashboard/profile/page"));

const TAB_COMPONENTS = {
  watchlist: WatchlistPage,
  markets: MarketsPage,
  portfolio: PortfolioPage,
  ledger: LedgerPage,
  account: ProfilePage,
};

function TabPanelFallback() {
  return (
    <div className="flex h-full min-h-[40vh] flex-col gap-3 p-4">
      <div className="h-10 w-full animate-pulse rounded-xl bg-zinc-200/80 dark:bg-zinc-800" />
      <div className="h-16 w-full animate-pulse rounded-xl bg-zinc-200/70 dark:bg-zinc-800/80" />
      <div className="h-16 w-full animate-pulse rounded-xl bg-zinc-200/70 dark:bg-zinc-800/80" />
      <div className="h-16 w-full animate-pulse rounded-xl bg-zinc-200/70 dark:bg-zinc-800/80" />
    </div>
  );
}

function TabPanel({ tabId, active, mounted }) {
  const Comp = TAB_COMPONENTS[tabId];
  if (!mounted || !Comp) return null;

  const scrollable = tabId === "account" || tabId === "ledger";
  const reduceMotion = prefersReducedMotion();

  return (
    <div
      id={`dashboard-tab-${tabId}`}
      role="tabpanel"
      aria-hidden={!active}
      className={`dashboard-tab-panel absolute inset-0 flex min-h-0 flex-col bg-[var(--dash-bg)] dark:bg-background ${
        scrollable
          ? "overflow-y-auto overscroll-y-contain touch-pan-y [-webkit-overflow-scrolling:touch]"
          : "overflow-hidden"
      } ${active ? "pointer-events-auto" : "pointer-events-none"}`}
      style={{
        opacity: active ? 1 : 0,
        transition: reduceMotion ? "none" : "opacity 120ms ease",
        zIndex: active ? 2 : 0,
        visibility: active ? "visible" : "hidden",
      }}
    >
      <Suspense fallback={<TabPanelFallback />}>
        <Comp />
      </Suspense>
    </div>
  );
}

function withTab(mounted, id) {
  if (!id || mounted.includes(id)) return mounted;
  return [...mounted, id];
}

export default function DashboardTabShell() {
  const { activeTabId } = useDashboardTab();
  const initialId = activeTabId || "watchlist";
  const [mountedTabs, setMountedTabs] = useState(() => [initialId]);

  const nextMounted = withTab(mountedTabs, activeTabId);
  if (nextMounted !== mountedTabs) {
    setMountedTabs(nextMounted);
  }

  // Warm neighboring footer tabs after idle (not all at once — avoids mount storms).
  useEffect(() => {
    if (!activeTabId || typeof window === "undefined") return undefined;
    const ids = DASHBOARD_SHELL_TABS.map((t) => t.id);
    const idx = ids.indexOf(activeTabId);
    const warmIds = [ids[idx - 1], ids[idx + 1]].filter(Boolean);
    let cancelled = false;
    const warm = () => {
      if (cancelled) return;
      setMountedTabs((prev) => {
        let next = prev;
        for (const id of warmIds) next = withTab(next, id);
        return next;
      });
    };
    let idleId;
    let timeoutId;
    if (typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(warm, { timeout: 2500 });
    } else {
      timeoutId = window.setTimeout(warm, 1200);
    }
    return () => {
      cancelled = true;
      if (idleId != null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
      if (timeoutId != null) window.clearTimeout(timeoutId);
    };
  }, [activeTabId]);

  return (
    <div
      className="relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden"
      data-dashboard-tab-shell=""
      data-active-tab={activeTabId || ""}
      data-active-href={hrefForPrimaryTabId(activeTabId)}
    >
      {DASHBOARD_SHELL_TABS.map((tab) => (
        <TabPanel
          key={tab.id}
          tabId={tab.id}
          active={tab.id === activeTabId}
          mounted={nextMounted.includes(tab.id)}
        />
      ))}
    </div>
  );
}

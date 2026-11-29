"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import {
  Bookmark,
  Briefcase,
  TrendingUp,
  Wallet,
  Bot,
  Cpu,
  LogOut,
  ShieldCheck,
  Gift,
  Bell,
  MessageCircle,
  ScrollText,
  Menu,
} from "lucide-react";
import { useAppType } from "@/context/AppSettingsContext";
import { AppBrand, AppLogo } from "@/components/AppLogo";
import ThemeToggle from "@/components/ThemeToggle";
import WalletDropdown from "@/components/WalletDropdown";
import UserProfileDropdown from "@/components/UserProfileDropdown";
import MobileAccountDrawer from "@/components/MobileAccountDrawer";
import DashboardBottomNav, { isDashboardNavActive } from "@/components/DashboardBottomNav";
import UserAvatar from "@/components/UserAvatar";
import DashboardTabShell from "@/components/DashboardTabShell";
import { MOBILE_BOTTOM_NAV_INSET } from "@/lib/mobileLayout";
import { SubscriptionProvider } from "@/context/SubscriptionContext";
import { DashboardTabProvider, useDashboardTab } from "@/context/DashboardTabContext";
import { useIsDesktop } from "@/hooks/useIsDesktop";
import { labelForPrimaryTabId } from "@/lib/dashboardTabs";
import { isSmoothTradePath, navigateWithViewTransition } from "@/lib/viewTransition";
import UpgradePremiumModal from "@/components/UpgradePremiumModal";
import BetaPopupModal from "@/components/BetaPopupModal";
import NotificationPopupModal from "@/components/NotificationPopupModal";

import ImpersonationBanner from "@/components/ImpersonationBanner";
import MpinLockScreen from "@/components/mpin/MpinLockScreen";
import { useChatFloatingPref } from "@/hooks/useChatFloatingPref";
import { clearStaleSheetScrollLock } from "@/hooks/useSheetScrollLock";
import { getClientApiBase } from "@/lib/apiBase";
import { hasOpenSupportChatIntent, consumeOpenSupportChat, OPEN_SUPPORT_CHAT_EVENT } from "@/lib/supportChatIntent";
import {
  checkSessionRevokedResponse,
  clearAllSessions,
  handleSessionRevoked,
  handleAccountBlocked,
  logoutServerSession,
} from "@/lib/panelSession";
import { clearImpersonationBackup } from "@/lib/impersonation";
import {
  getHasMpinCache,
  isMpinUnlocked,
  setHasMpinCache,
  setMpinUnlocked,
  shouldShowMpinLock,
} from "@/lib/mpinSession";
import { usePresenceHeartbeat } from "@/hooks/usePresenceHeartbeat";
import { useLtpBootstrap } from "@/hooks/useLtp";
import { useDeferredMount } from "@/hooks/useDeferredMount";
import PushEnableBanner from "@/components/PushEnableBanner";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { SHOW_USER_FD_UI } from "@/lib/algoCopy";

const SIDEBAR_NAV = [
  { label: "Watchlist", href: "/dashboard/watchlist", icon: Bookmark },
  { label: "Markets", href: "/dashboard/live-market", icon: TrendingUp },
  { label: "Portfolio", href: "/dashboard/portfolio", icon: Briefcase },
  { label: "Order History", href: "/dashboard/ledger", icon: ScrollText },
  { label: "Wallet", href: "/dashboard/wallet", icon: Wallet },
  { label: "Live Chat", href: "/dashboard/chat", icon: MessageCircle },
  { label: "Refer & Earn", href: "/dashboard/profile/refer", icon: Gift, hideOnPaper: true },
  // Hidden via SHOW_USER_FD_UI — keep entries so they can be re-enabled later
  { label: "Algo Trading Plans", href: "/dashboard/fixed-deposits", icon: Bot, hideOnPaper: true, fdOnly: true },
  { label: "My Algo Holdings", href: "/dashboard/my-fds", icon: Cpu, hideOnPaper: true, fdOnly: true },
];

export default function DashboardLayout({ children }) {
  const { isDesktop, ready: bpReady } = useIsDesktop();
  const isMobile = bpReady && !isDesktop;

  return (
    <SubscriptionProvider>
      <DashboardTabProvider isMobile={isMobile}>
        <DashboardLayoutInner>{children}</DashboardLayoutInner>
      </DashboardTabProvider>
    </SubscriptionProvider>
  );
}

function DashboardLayoutInner({ children }) {
  const router   = useRouter();
  const pathname = usePathname();
  const { isPrimaryMobileShell, activeTabId, displayPathname } = useDashboardTab();
  const appType = useAppType();
  const isPaper = appType === "paper";
  const sidebarNav = SIDEBAR_NAV.filter(
    (item) => !(item.hideOnPaper && isPaper) && !(item.fdOnly && !SHOW_USER_FD_UI)
  );
  const [user, setUser]   = useState(null);
  const [ready, setReady] = useState(false);
  const [mpinLocked, setMpinLocked] = useState(false);
  const handleMpinUnlocked = useCallback(() => {
    setMpinUnlocked(true);
    setMpinLocked(false);
  }, []);
  const [forceChatFromLanding, setForceChatFromLanding] = useState(false);
  const [accountDrawerOpen, setAccountDrawerOpen] = useState(false);
  const { enabled: chatFloatingEnabled } = useChatFloatingPref();
  const deferredHeavyUi = useDeferredMount(3500);
  usePushNotifications({ enabled: ready && !mpinLocked });
  useLtpBootstrap();
  usePresenceHeartbeat(ready && deferredHeavyUi && !mpinLocked);

  useEffect(() => {
    // Portaled sheets (Help & support, etc.) render on document.body and need this var.
    document.documentElement.style.setProperty("--mobile-bottom-nav-offset", MOBILE_BOTTOM_NAV_INSET);
    return () => {
      document.documentElement.style.removeProperty("--mobile-bottom-nav-offset");
    };
  }, []);

  useEffect(() => {
    // Warm common nested routes after shell is ready so first open feels fast.
    if (!ready) return undefined;
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      import("@/lib/prefetchRoutes").then(({ prefetchProfileFlows }) => {
        if (!cancelled) prefetchProfileFlows(router);
      });
    };
    const t = window.setTimeout(run, 800);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [ready, router]);

  useEffect(() => {
    if (hasOpenSupportChatIntent()) {
      consumeOpenSupportChat();
      router.push("/dashboard/chat");
    }
    const onOpen = () => router.push("/dashboard/chat");
    window.addEventListener(OPEN_SUPPORT_CHAT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SUPPORT_CHAT_EVENT, onOpen);
  }, [router]);

  // Smooth buy/sell/chart navigations without touching wallet/history.
  useEffect(() => {
    const onClick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target?.closest?.("a[href]");
      if (!a) return;
      const href = a.getAttribute("href") || "";
      if (!isSmoothTradePath(href)) return;
      if (a.target && a.target !== "_self") return;
      e.preventDefault();
      clearStaleSheetScrollLock();
      navigateWithViewTransition(() => router.push(href));
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router]);

  useEffect(() => {
    const token   = localStorage.getItem("token");
    const userStr = localStorage.getItem("user");
    if (!token || !userStr) { router.replace("/login"); return; }
    try {
      const parsed = JSON.parse(userStr);
      setUser(parsed);
      if (Boolean(Number(parsed?.hasMpin))) setHasMpinCache(true);
    } catch { router.replace("/login"); return; }
    setReady(true);
    // Mount-only session bootstrap — router identity must not re-run this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready) return;
    setMpinLocked(shouldShowMpinLock());
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    const token = localStorage.getItem("token");
    if (!token) return;
    let cancelled = false;
    fetch(`${getClientApiBase()}/api/user/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        if (cancelled) return;
        if (await checkSessionRevokedResponse(r)) {
          if (r.status === 403) handleAccountBlocked("/login");
          else handleSessionRevoked("/login");
          return;
        }
        if (r.status === 401 || r.status === 403) {
          clearAllSessions();
          router.replace("/login");
          return;
        }
        const data = await r.json().catch(() => ({}));
        if (data?.user) {
          const hasMpin = Boolean(Number(data.user.hasMpin));
          setHasMpinCache(hasMpin);
          setUser((prev) => ({ ...(prev || {}), ...data.user }));
          try {
            const raw = localStorage.getItem("user");
            const prev = raw ? JSON.parse(raw) : {};
            localStorage.setItem("user", JSON.stringify({ ...prev, ...data.user }));
          } catch { /* ignore */ }
          if (!isMpinUnlocked()) {
            setMpinLocked(hasMpin);
          } else {
            setMpinLocked(false);
          }
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [ready, router]);

  useEffect(() => {
    if (!ready) return;
    const onAccessRefresh = (evt) => {
      const next = evt?.detail?.user;
      if (!next) return;
      setUser((prev) => ({ ...(prev || {}), ...next }));
      try {
        const raw = localStorage.getItem("user");
        const prev = raw ? JSON.parse(raw) : {};
        localStorage.setItem("user", JSON.stringify({ ...prev, ...next }));
      } catch { /* ignore */ }
    };
    const onUserUpdated = (evt) => {
      const next = evt?.detail;
      if (!next) return;
      setUser((prev) => ({ ...(prev || {}), ...next }));
    };
    window.addEventListener("user:access-refresh", onAccessRefresh);
    window.addEventListener("user:updated", onUserUpdated);
    return () => {
      window.removeEventListener("user:access-refresh", onAccessRefresh);
      window.removeEventListener("user:updated", onUserUpdated);
    };
  }, [ready]);

  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!ready) return;
    const token = localStorage.getItem("token");
    if (!token) return;

    let cancelled = false;

    const fetchUnread = () => {
      fetch(`${getClientApiBase()}/api/user/notifications`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((r) => (r.ok ? r.json() : []))
        .then((data) => {
          if (cancelled) return;
          const unread = data.filter((n) => n.is_read === 0).length;
          setUnreadCount(unread);
        })
        .catch(() => {});
    };

    fetchUnread();
    const interval = setInterval(fetchUnread, 60000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [ready]);

  useEffect(() => {
    clearStaleSheetScrollLock();
    setAccountDrawerOpen(false);
  }, [pathname]);

  // Chart pans must not trigger browser pull-to-refresh (full page reload).
  useEffect(() => {
    const onChart =
      pathname === "/dashboard/chart" ||
      pathname?.startsWith("/dashboard/crypto/chart") ||
      pathname?.startsWith("/dashboard/forex/chart") ||
      pathname?.startsWith("/dashboard/comex/chart") ||
      pathname?.startsWith("/dashboard/indices/chart") ||
      pathname?.startsWith("/dashboard/us-stocks/chart");
    if (!onChart) return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtml = html.style.overscrollBehaviorY;
    const prevBody = body.style.overscrollBehaviorY;
    html.style.overscrollBehaviorY = "none";
    body.style.overscrollBehaviorY = "none";
    return () => {
      html.style.overscrollBehaviorY = prevHtml;
      body.style.overscrollBehaviorY = prevBody;
    };
  }, [pathname]);

  const logout = () => {
    clearImpersonationBackup();
    logoutServerSession().finally(() => router.replace("/login"));
  };

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const initials = (user?.name || "U")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const titlePath = isPrimaryMobileShell ? (displayPathname || pathname) : pathname;
  const currentPage = isPrimaryMobileShell && activeTabId
    ? labelForPrimaryTabId(activeTabId)
    : titlePath === "/dashboard" || titlePath === "/dashboard/watchlist" || titlePath?.startsWith("/dashboard/watchlist/")
    ? "Watchlist"
    : titlePath === "/dashboard/ledger" || titlePath?.startsWith("/dashboard/ledger/")
      ? "Order History"
    : titlePath === "/dashboard/fixed-deposits" || titlePath?.startsWith("/dashboard/fixed-deposits/")
      ? "Algo Trading Plans"
      : titlePath === "/dashboard/my-fds" || titlePath?.startsWith("/dashboard/my-fds/")
        ? "My Algo Holdings"
      : titlePath === "/dashboard/profile" || titlePath?.startsWith("/dashboard/profile/")
        ? "Account"
        : titlePath?.match(/^\/dashboard\/live-market\/options\//)
          ? "Option Chain"
          : titlePath === "/dashboard/forex" || titlePath?.startsWith("/dashboard/forex/")
            ? "Forex"
            : titlePath === "/dashboard/comex" || titlePath?.startsWith("/dashboard/comex/")
              ? "COMEX"
              : titlePath === "/dashboard/indices" || titlePath?.startsWith("/dashboard/indices/")
                ? "Indices"
                : titlePath === "/dashboard/us-stocks" || titlePath?.startsWith("/dashboard/us-stocks/")
                  ? "US Stocks"
                  : sidebarNav.find((n) => n.href === titlePath)?.label
                    ?? "Dashboard";

  const isOptionChain = Boolean(pathname?.match(/^\/dashboard\/live-market\/options\//));
  const isChartPage = Boolean(
    pathname?.startsWith("/dashboard/crypto/chart")
      || pathname?.startsWith("/dashboard/forex/chart")
      || pathname?.startsWith("/dashboard/comex/chart")
      || pathname?.startsWith("/dashboard/indices/chart")
      || pathname?.startsWith("/dashboard/us-stocks/chart")
      || pathname === "/dashboard/chart"
  );
  const isWatchlistPage =
    (isPrimaryMobileShell && activeTabId === "watchlist")
    || (!isPrimaryMobileShell && (pathname === "/dashboard/watchlist" || pathname?.startsWith("/dashboard/watchlist/")));
  const isMarketsListPage =
    (isPrimaryMobileShell && activeTabId === "markets")
    || (!isPrimaryMobileShell && pathname === "/dashboard/live-market");
  const isPortfolioPage =
    (isPrimaryMobileShell && activeTabId === "portfolio")
    || (!isPrimaryMobileShell && pathname === "/dashboard/portfolio");
  const isLedgerPage =
    (isPrimaryMobileShell && activeTabId === "ledger")
    || (!isPrimaryMobileShell && (pathname === "/dashboard/ledger" || pathname?.startsWith("/dashboard/ledger/")));
  const isHomePage = pathname === "/dashboard";
  const isWalletPage = pathname === "/dashboard/wallet";
  const isWalletFlowPage = pathname?.startsWith("/dashboard/wallet/deposit") || pathname?.startsWith("/dashboard/wallet/withdraw");
  // Nested profile routes (transactions, etc.) are NOT the shell account tab.
  const isProfilePage =
    (!isPrimaryMobileShell && (pathname === "/dashboard/profile" || pathname?.startsWith("/dashboard/profile/")))
    || (isPrimaryMobileShell && activeTabId === "account");
  const isSegmentTabsPage =
    isWatchlistPage || isMarketsListPage || isPortfolioPage || isLedgerPage || isPrimaryMobileShell;
  const isChatPage = pathname === "/dashboard/chat";
  const isFullHeightPage = isOptionChain || isChartPage;
  const isTradeOrderPage =
    pathname?.includes("/buy") || pathname?.includes("/sell");
  const isFdPage =
    pathname === "/dashboard/fixed-deposits"
    || pathname?.startsWith("/dashboard/fixed-deposits/")
    || pathname === "/dashboard/my-fds"
    || pathname?.startsWith("/dashboard/my-fds/");
  const isNotificationsPage = pathname === "/dashboard/notifications";
  const isInternationalListPage =
    pathname === "/dashboard/forex"
    || pathname === "/dashboard/comex"
    || pathname === "/dashboard/indices"
    || pathname === "/dashboard/us-stocks";
  const usePageChromeBg = isSegmentTabsPage || isOptionChain || isProfilePage || isHomePage || isWalletPage || isWalletFlowPage || isTradeOrderPage || isChartPage || isFdPage || isNotificationsPage || isInternationalListPage || isChatPage;

  const bottomNavPadding = "pb-[var(--mobile-bottom-nav-offset)] lg:pb-0";
  const desktopHeaderBg = usePageChromeBg
    ? "bg-[var(--dash-bg)] dark:bg-background"
    : "bg-background dark:bg-background";

  return (
    <>
    {mpinLocked ? (
      <MpinLockScreen onUnlocked={handleMpinUnlocked} />
    ) : null}
    <div
      className={`flex min-w-0 w-full overflow-x-hidden bg-[var(--dash-bg)] dark:bg-background ${
        isFullHeightPage || isWatchlistPage || isMarketsListPage || isPortfolioPage || isChatPage || isPrimaryMobileShell
          ? "h-dvh overflow-hidden lg:h-screen lg:overflow-hidden"
          : "min-h-screen"
      } ${mpinLocked ? "pointer-events-none select-none blur-[2px]" : ""}`}
      style={{ "--mobile-bottom-nav-offset": MOBILE_BOTTOM_NAV_INSET }}
      aria-hidden={mpinLocked || undefined}
    >
      {/* ─── DESKTOP SIDEBAR ─────────────────────────────────── */}
      <aside className="hidden lg:flex w-60 flex-col bg-[var(--dash-bg)] dark:bg-background border-r border-zinc-200 dark:border-border fixed inset-y-0 left-0 z-30">
        <div className="flex h-14 shrink-0 items-center border-b border-zinc-200/80 px-5 dark:border-border">
          <Link href="/dashboard/watchlist" className="min-w-0 hover:opacity-90 transition-opacity">
            <AppBrand size="sm" />
          </Link>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {sidebarNav.map(({ label, href, icon: Icon }) => {
            const active = isDashboardNavActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-primary/10 text-primary"
                    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-foreground"
                }`}
              >
                <Icon className="size-[18px]" />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-zinc-200/80 dark:border-border px-3 py-4 space-y-1">
          <Link
            href="/dashboard/profile"
            className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-foreground transition-colors"
          >
            <UserAvatar
              name={user?.name}
              profilePicture={user?.profilePicture}
              size="sm"
              showDefaultArt
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-zinc-800 dark:text-foreground">{user?.name || "User"}</p>
              <p className="truncate text-[11px] text-zinc-400 dark:text-muted-foreground">{user?.email || user?.phone}</p>
            </div>
          </Link>

          {(user?.role === "admin" || user?.role === "super_admin") && (
            <Link
              href="/admin"
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/30 transition-colors"
            >
              <ShieldCheck className="size-[18px]" />
              Admin Panel
            </Link>
          )}
          {user?.role === "sales" && (
            <Link
              href="/sales-panel"
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-teal-700 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950/30 transition-colors"
            >
              <ShieldCheck className="size-[18px]" />
              Sales Panel
            </Link>
          )}
          {user?.role === "rm" && (
            <Link
              href="/rm-panel"
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-indigo-700 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/30 transition-colors"
            >
              <ShieldCheck className="size-[18px]" />
              RM Panel
            </Link>
          )}
          {user?.role === "distributor" && (
            <Link
              href="/distributor"
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-violet-700 hover:bg-violet-50 dark:text-violet-400 dark:hover:bg-violet-950/30 transition-colors"
            >
              <ShieldCheck className="size-[18px]" />
              Distributor Panel
            </Link>
          )}

          <button
            onClick={logout}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-zinc-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400 transition-colors"
          >
            <LogOut className="size-[18px]" />
            Logout
          </button>
        </div>
      </aside>

      {/* ─── MAIN AREA ───────────────────────────────────────── */}
      <div
        className={`flex min-h-0 min-w-0 flex-1 flex-col w-full lg:pl-60 ${
          usePageChromeBg ? "lg:bg-[var(--dash-bg)] dark:lg:bg-background" : "lg:bg-background"
        } ${isFullHeightPage || isWatchlistPage || isMarketsListPage || isPortfolioPage || isChatPage ? "overflow-hidden" : ""}`}
      >
        <ImpersonationBanner />

        {/* ─── DESKTOP HEADER ───────────────────── */}
        <header
          className={`hidden lg:flex sticky top-0 z-20 h-14 shrink-0 items-center justify-between px-6 ${desktopHeaderBg}`}
        >
          <h2 className="truncate text-sm font-semibold text-foreground">{currentPage}</h2>
          <div className="relative z-[120] flex items-center gap-2">
            <Link
              href="/dashboard/notifications"
              className="relative flex size-9 items-center justify-center rounded-xl bg-card border border-zinc-200 dark:border-border text-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors animate-fadeIn"
              aria-label="Notifications"
            >
              <Bell className="size-[18px]" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white ring-2 ring-white dark:ring-zinc-950 animate-pulse">
                  {unreadCount}
                </span>
              )}
            </Link>
            <WalletDropdown user={user} />
            <ThemeToggle />
            <UserProfileDropdown user={user} onLogout={logout} />
          </div>
        </header>

        {/* ─── MOBILE HEADER — menu | logo | title | bell | theme | avatar ── */}
        <header
          className="lg:hidden fixed top-0 inset-x-0 z-30 flex h-14 shrink-0 items-center justify-between gap-1.5 bg-[var(--dash-bg)] px-2.5 dark:bg-background"
        >
          <div className="flex min-w-0 flex-1 items-center gap-1">
            <button
              type="button"
              onClick={() => setAccountDrawerOpen(true)}
              className="flex size-10 shrink-0 items-center justify-center rounded-xl text-zinc-700 transition-colors active:bg-zinc-100 dark:text-zinc-200 dark:active:bg-zinc-800"
              aria-label="Open menu"
            >
              <Menu className="size-6" strokeWidth={2} />
            </button>
            <Link href="/dashboard/watchlist" className="flex shrink-0 items-center" aria-label="Home">
              <AppLogo size="sm" className="h-8 max-w-[96px]" />
            </Link>
            <h1 className="min-w-0 truncate pl-1 text-[16px] font-bold tracking-[-0.02em] text-zinc-800 dark:text-zinc-50">
              {currentPage}
            </h1>
          </div>
          <div className="relative z-[120] flex shrink-0 items-center gap-0.5">
            <Link
              href="/dashboard/notifications"
              className="relative flex size-10 items-center justify-center rounded-full text-zinc-500 transition-colors active:bg-zinc-100 dark:text-zinc-400 dark:active:bg-zinc-800"
              aria-label="Notifications"
            >
              <Bell className="size-5" strokeWidth={1.75} />
              {unreadCount > 0 && (
                <span className="absolute right-1.5 top-1.5 flex size-3.5 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white ring-2 ring-white dark:ring-zinc-950">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </Link>
            <ThemeToggle className="size-10 rounded-full border-zinc-200 dark:border-zinc-700" />
            <button
              type="button"
              onClick={() => setAccountDrawerOpen(true)}
              className="ml-0.5 flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full transition-opacity active:opacity-80"
              aria-label="Account menu"
            >
              <UserAvatar
                name={user?.name}
                profilePicture={user?.profilePicture}
                size="sm"
                showDefaultArt
              />
            </button>
          </div>
        </header>

        <MobileAccountDrawer
          open={accountDrawerOpen}
          onClose={() => setAccountDrawerOpen(false)}
          user={user}
          onLogout={logout}
          unreadCount={unreadCount}
        />

        {/* ─── PAGE CONTENT ─────────────────────── */}
        <main
          data-sheet-lock-scroll={isFullHeightPage || isSegmentTabsPage ? undefined : ""}
          className={`min-h-0 min-w-0 flex-1 overflow-x-hidden ${
            isOptionChain
              ? `fixed inset-x-0 top-14 z-0 flex flex-col overflow-hidden bg-[var(--dash-bg)] dark:bg-background bottom-[var(--mobile-bottom-nav-offset)] lg:static lg:z-auto lg:inset-auto lg:top-auto lg:bottom-auto lg:flex lg:flex-1 lg:min-h-0 lg:overflow-hidden lg:bg-transparent lg:pt-3 lg:pb-0`
              : isFullHeightPage
              ? `flex flex-col overflow-hidden pt-14 lg:pt-3 ${bottomNavPadding} lg:min-h-0`
              : isChatPage
                ? `fixed inset-x-0 top-14 z-0 flex flex-col overflow-hidden bg-[var(--dash-bg)] dark:bg-background bottom-[var(--mobile-bottom-nav-offset)] lg:static lg:z-auto lg:inset-auto lg:top-auto lg:bottom-auto lg:flex lg:flex-1 lg:min-h-0 lg:overflow-hidden lg:bg-transparent lg:pt-3 lg:pb-0`
                : isWatchlistPage || isPrimaryMobileShell
                ? `fixed inset-x-0 top-14 z-0 flex flex-col overflow-hidden bg-[var(--dash-bg)] dark:bg-background bottom-[var(--mobile-bottom-nav-offset)] lg:static lg:z-auto lg:inset-auto lg:top-auto lg:bottom-auto lg:flex lg:flex-1 lg:min-h-0 lg:overflow-hidden lg:bg-transparent lg:pt-3 lg:pb-0`
              : isSegmentTabsPage
                ? `fixed inset-x-0 top-14 z-0 flex flex-col overflow-hidden bg-[var(--dash-bg)] dark:bg-background bottom-[var(--mobile-bottom-nav-offset)] lg:static lg:z-auto lg:inset-auto lg:top-auto lg:bottom-auto lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-hidden lg:bg-transparent lg:pt-3 lg:pb-0`
                : isHomePage || isProfilePage || isWalletPage || isWalletFlowPage
                  ? `overflow-y-auto bg-[var(--dash-bg)] pt-14 dark:bg-background lg:bg-transparent lg:pt-3 ${bottomNavPadding} lg:h-auto`
                : isFdPage
                  ? `overflow-y-auto bg-[var(--dash-bg)] pt-14 dark:bg-background lg:bg-transparent lg:pt-6 ${bottomNavPadding} lg:h-auto`
                : `overflow-y-auto bg-[var(--dash-bg)] pt-14 dark:bg-background lg:bg-transparent lg:pt-6 ${bottomNavPadding} lg:h-auto`
          }`}
        >
          {!isChatPage && !isFullHeightPage && !isSegmentTabsPage && !isPrimaryMobileShell ? <PushEnableBanner /> : null}
          <div
            className={
              isPrimaryMobileShell
                ? "relative flex h-full min-h-0 flex-1 flex-col overflow-hidden"
                : isChatPage || isWatchlistPage || isOptionChain || isChartPage
                ? "flex h-full min-h-0 flex-1 flex-col overflow-hidden"
                : isMarketsListPage || isPortfolioPage
                  ? "flex min-h-0 flex-1 flex-col overflow-hidden"
                  : isSegmentTabsPage
                    ? "flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-none lg:overflow-visible"
                    : isHomePage || isProfilePage || isWalletPage || isWalletFlowPage
                      ? "min-h-0 overflow-x-clip"
                      : "min-h-0 overflow-hidden"
            }
            style={
              isSmoothTradePath(pathname || "")
                ? { viewTransitionName: "dashboard-page-content" }
                : undefined
            }
          >
            {isPrimaryMobileShell ? <DashboardTabShell /> : children}
          </div>
        </main>

        <DashboardBottomNav pathname={pathname} user={user} />
      </div>
    </div>
    <UpgradePremiumModal />
    <BetaPopupModal />
    <NotificationPopupModal />

    </>
  );
}

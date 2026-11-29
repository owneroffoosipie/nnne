"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Settings,
  CandlestickChart,
  Layers,
  LogOut,
  Menu,
  X,
  ChevronDown,
  ExternalLink,
  DollarSign,
  ArrowDownToLine,
  IdCard,
  Bot,
  Wallet,
  BarChart3,
  LineChart,
  History,
  CalendarOff,
  MessageCircle,
  StickyNote,
  Coins,
  Globe,
  Store,
  SlidersHorizontal,
  Landmark,
  UserCog,
  Gift,
  ShieldAlert,
  Mail,
  Clock,
  Plug2,
  Timer,
  Radio,
  ImageIcon,
} from "lucide-react";
import { AppBrand } from "@/components/AppLogo";
import ThemeToggle from "@/components/ThemeToggle";
import { useAppSettings } from "@/context/AppSettingsContext";
import { checkSessionRevokedResponse, clearAllSessions, handleSessionRevoked, logoutServerSession } from "@/lib/panelSession";
import { useAdminNavCounts } from "@/hooks/useAdminNavCounts";
import {
  AdminAlertToast,
  AdminAlertsBell,
  useAdminRequestAlerts,
} from "@/components/admin/AdminRequestAlerts";
import { getClientApiBase } from "@/lib/apiBase";
import {
  isAdminRole,
  canAccessAdminHref,
  firstAllowedAdminPath,
} from "@/lib/adminPermissions";
import { usePresenceHeartbeat } from "@/hooks/usePresenceHeartbeat";

const NAV_GROUPS = [
  {
    label: null,
    items: [
      { label: "Overview", href: "/admin", icon: LayoutDashboard },
    ],
  },
  {
    label: "Users & Support",
    items: [
      { label: "Users", href: "/admin/users", icon: Users, countKey: "users" },
      { label: "CRM Notes", href: "/admin/crm-notes", icon: StickyNote },
      { label: "Sales Staff", href: "/admin/users?role=sales", icon: Users },
      { label: "RM Staff", href: "/admin/users?role=rm", icon: Users },
      { label: "Distributors", href: "/admin/distributors", icon: Store },
      { label: "Live Chat", href: "/admin/chat", icon: MessageCircle, countKey: "chat" },
      { label: "Mail / Notifications", href: "/admin/notifications", icon: Mail },
    ],
  },
  {
    label: "Requests",
    items: [
      { label: "Deposit Requests", href: "/admin/deposit-requests", icon: DollarSign, countKey: "depositRequests" },
      { label: "Withdrawal Requests", href: "/admin/withdrawal-requests", icon: ArrowDownToLine, countKey: "withdrawalRequests" },
      { label: "Referral Transfers", href: "/admin/referral-transfers", icon: Gift, countKey: "referralTransfers" },
      { label: "Dist. Withdrawals", href: "/admin/distributor-withdrawals", icon: Store, countKey: "distributorWithdrawals" },
      { label: "KYC Requests", href: "/admin/kyc-requests", icon: IdCard, countKey: "kycRequests" },
    ],
  },
  {
    label: "Algo Trading",
    items: [
      { label: "Algo Trading Plans", href: "/admin/fd-plans", icon: Bot },
      { label: "User Holdings", href: "/admin/fd-investments", icon: Wallet },
    ],
  },
  {
    label: "Instruments",
    items: [
      { label: "Stocks", href: "/admin/instruments", icon: CandlestickChart },
      { label: "Option Instruments", href: "/admin/option-instruments", icon: Layers },
      { label: "Crypto", href: "/admin/crypto-instruments", icon: Coins },
      { label: "Forex", href: "/admin/forex-instruments", icon: Globe },
      { label: "COMEX", href: "/admin/comex-instruments", icon: LineChart },
      { label: "Indices", href: "/admin/indices-instruments", icon: BarChart3 },
      { label: "US Stocks", href: "/admin/us-stocks-instruments", icon: Landmark },
      { label: "Max Open Lots", href: "/admin/instrument-lot-limits", icon: SlidersHorizontal },
    ],
  },
  {
    label: "Trading",
    items: [
      { label: "Positions", href: "/admin/positions", icon: BarChart3 },
      { label: "Pending Orders", href: "/admin/pending-orders", icon: Timer },
      { label: "Trade History", href: "/admin/trade-history", icon: History },
      { label: "Group Trading", href: "/admin/group-trading", icon: ShieldAlert },
      { label: "Carry Forward Logs", href: "/admin/carry-forward", icon: Clock },
    ],
  },
  {
    label: "System",
    items: [
      { label: "Admins & Powers", href: "/admin/admins", icon: UserCog, superOnly: true },
      { label: "Market Holidays", href: "/admin/market-holidays", icon: CalendarOff },
      { label: "CRM Integration", href: "/admin/crm-integration", icon: Plug2 },
      { label: "Website CRM API", href: "/admin/website-crm", icon: Radio },
      { label: "Homepage Banners", href: "/admin/homepage-banners", icon: ImageIcon },
      { label: "Settings", href: "/admin/settings", icon: Settings },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

function AdminLayoutContent({ children }) {
  const router   = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { app_name } = useAppSettings();
  const [user,        setUser]        = useState(null);
  const [permissions, setPermissions] = useState(null);
  const [ready,       setReady]       = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Alert watcher owns nav-count polling so badges stay in sync without a second timer.
  const { counts, applyCounts } = useAdminNavCounts(ready, 0);
  const onAlertCounts = useCallback((data) => applyCounts(data), [applyCounts]);
  const { toast: alertToast, clearToast: clearAlertToast } = useAdminRequestAlerts(ready, onAlertCounts);
  usePresenceHeartbeat(ready);

  useEffect(() => {
    const token   = localStorage.getItem("token");
    const userStr = localStorage.getItem("user");
    if (!token || !userStr) { router.replace("/login"); return; }
    let cancelled = false;
    try {
      const u = JSON.parse(userStr);
      if (!isAdminRole(u.role)) { router.replace("/dashboard/watchlist"); return; }
      setUser(u);

      fetch(`${getClientApiBase()}/api/admin/me/permissions`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(async (r) => {
          if (cancelled) return;
          if (await checkSessionRevokedResponse(r)) {
            handleSessionRevoked("/login");
            return;
          }
          if (r.status === 401 || r.status === 403) {
            clearAllSessions();
            router.replace("/login");
            return;
          }
          const data = await r.json().catch(() => ({}));
          setPermissions(data.permissions || {});
          if (data.role && data.role !== u.role) {
            const synced = { ...u, role: data.role };
            setUser(synced);
            try {
              localStorage.setItem("user", JSON.stringify(synced));
            } catch { /* ignore */ }
          }
          setReady(true);
        })
        .catch(() => {
          if (cancelled) return;
          if (u.role === "super_admin") {
            setPermissions({});
            setReady(true);
          } else {
            router.replace("/dashboard/watchlist");
          }
        });
    } catch {
      router.replace("/login");
    }
    return () => { cancelled = true; };
  }, [router]);

  useEffect(() => {
    if (!ready || !user || !permissions) return;
    const href = `${pathname}${searchParams?.toString() ? `?${searchParams}` : ""}`;
    if (!canAccessAdminHref(href, { role: user.role, permissions })) {
      router.replace(firstAllowedAdminPath({ role: user.role, permissions }));
    }
  }, [ready, user, permissions, pathname, searchParams, router]);

  const logout = () => {
    logoutServerSession().finally(() => router.replace("/login"));
  };

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const accessCtx = { role: user?.role, permissions: permissions || {} };

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (item.superOnly) return user?.role === "super_admin";
      return canAccessAdminHref(item.href, accessCtx);
    }),
  })).filter((g) => g.items.length > 0);

  const visibleItems = visibleGroups.flatMap((g) => g.items);

  const initials = (user?.name || "A")
    .split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2);

  const isNavActive = (href) => {
    const [path, query = ""] = href.split("?");
    if (path === "/admin") return pathname === "/admin";
    if (!pathname.startsWith(path)) return false;
    if (!query) {
      if (path === "/admin/users") return !searchParams.get("role");
      return true;
    }
    const wanted = new URLSearchParams(query);
    return [...wanted.entries()].every(([k, v]) => searchParams.get(k) === v);
  };

  const currentPage = visibleItems.find((n) => isNavActive(n.href))?.label
    ?? ALL_NAV_ITEMS.find((n) => isNavActive(n.href))?.label
    ?? "Admin";

  // Render helper (not a nested component) so nav overflow scroll is preserved across re-renders.
  const renderSidebar = () => (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2.5 border-b border-zinc-200 px-5 py-5 dark:border-border">
        <AppBrand size="sm" />
        <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
          user?.role === "super_admin"
            ? "bg-amber-100 text-amber-700"
            : "bg-sky-100 text-sky-700"
        }`}>
          {user?.role === "super_admin" ? "Super" : "Admin"}
        </span>
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-4">
        {visibleGroups.map((group, gi) => (
          <div key={group.label || `group-${gi}`}>
            {group.label && (
              <p className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                {group.label}
              </p>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const { label, href, icon: Icon, countKey } = item;
                const active = isNavActive(href);
                const count = countKey ? counts[countKey] : 0;
                return (
                  <Link
                    key={href}
                    href={href}
                    scroll={false}
                    onClick={() => setSidebarOpen(false)}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? "bg-primary/10 text-primary"
                        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                    }`}
                  >
                    <Icon className="size-[18px] shrink-0" />
                    <span className="flex-1 truncate">{label}</span>
                    {count > 0 && (
                      <span className={`shrink-0 min-w-[1.25rem] rounded-full px-1.5 py-0.5 text-center text-[10px] font-bold leading-none ${
                        active ? "bg-primary text-white" : "bg-red-500 text-white"
                      }`}>
                        {count > 99 ? "99+" : count}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}

        <div className="pt-2 border-t border-zinc-100">
          <Link
            href="/dashboard"
            onClick={() => setSidebarOpen(false)}
            className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 transition-colors"
          >
            <ExternalLink className="size-[18px]" />
            User Dashboard
          </Link>
        </div>
      </nav>

      <div className="shrink-0 border-t border-zinc-100 px-3 py-4 space-y-1 dark:border-border">
        <div className="flex items-center gap-3 rounded-lg px-3 py-2.5">
          <div className="flex size-8 items-center justify-center rounded-full bg-primary/15 text-primary text-xs font-bold shrink-0">
            {initials}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-zinc-800">{user?.name}</p>
            <p className="truncate text-[11px] text-zinc-400 capitalize">{user?.role?.replace("_", " ")}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={logout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-zinc-500 hover:bg-red-50 hover:text-red-600 transition-colors"
        >
          <LogOut className="size-[18px]" />
          Logout
        </button>
      </div>
    </div>
  );

  const isSplitScrollPage =
    pathname === "/admin/settings" ||
    pathname === "/admin/users" ||
    pathname === "/admin/crm-notes" ||
    pathname === "/admin/chat";

  return (
    <div className={`flex bg-background ${isSplitScrollPage ? "h-dvh overflow-hidden" : "min-h-screen"}`}>

      {/* ── Desktop sidebar ──────────────────── */}
      <aside className="hidden lg:flex h-dvh w-60 flex-col overflow-hidden bg-card border-r border-zinc-200 dark:border-border fixed inset-y-0 left-0 z-30">
        {renderSidebar()}
      </aside>

      {/* ── Mobile sidebar overlay ───────────── */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-dvh w-64 flex-col overflow-hidden bg-card border-r border-zinc-200 dark:border-border transition-transform duration-300 lg:hidden ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="absolute right-3 top-3">
          <button
            onClick={() => setSidebarOpen(false)}
            className="flex size-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100"
          >
            <X className="size-5" />
          </button>
        </div>
        {renderSidebar()}
      </aside>

      {/* ── Main area ────────────────────────── */}
      <div className={`flex flex-1 flex-col min-w-0 lg:pl-60 ${isSplitScrollPage ? "h-dvh overflow-hidden" : ""}`}>

        {/* Header */}
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between border-b border-zinc-200 dark:border-border bg-card px-4 lg:px-6">
          <div className="flex items-center gap-3">
            {/* Hamburger (mobile) */}
            <button
              onClick={() => setSidebarOpen(true)}
              className="flex size-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 transition-colors lg:hidden"
            >
              <Menu className="size-5" />
            </button>
            <h2 className="text-sm sm:text-base font-bold text-zinc-900 tracking-tight truncate max-w-[50vw] sm:max-w-none">{currentPage}</h2>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <AdminAlertsBell />
            <div className="flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-1.5 cursor-pointer hover:bg-zinc-50">
              <div className="flex size-6 items-center justify-center rounded-full bg-primary/15 text-primary text-[10px] font-bold">
                {initials}
              </div>
              <span className="hidden sm:block text-sm font-medium text-zinc-700 max-w-[100px] truncate">{user?.name}</span>
              <ChevronDown className="size-3.5 text-zinc-400" />
            </div>
          </div>
        </header>

        {/* Page content */}
        <main
          className={`flex-1 min-w-0 overflow-x-hidden p-4 lg:p-6 ${
            isSplitScrollPage ? "flex min-h-0 flex-col overflow-hidden" : "overflow-y-auto"
          }`}
        >
          <div className={`min-w-0 w-full ${isSplitScrollPage ? "flex min-h-0 flex-1 flex-col" : ""}`}>
            {children}
          </div>
        </main>
      </div>

      <AdminAlertToast toast={alertToast} onClear={clearAlertToast} />
    </div>
  );
}

export default function AdminLayout({ children }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-zinc-50">
          <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      }
    >
      <AdminLayoutContent>{children}</AdminLayoutContent>
    </Suspense>
  );
}

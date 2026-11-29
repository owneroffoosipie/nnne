"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Settings,
  LogOut,
  Menu,
  X,
  BarChart3,
  History,
  ExternalLink,
  MessageCircle,
  Wallet,
  QrCode,
} from "lucide-react";
import { AppBrand } from "@/components/AppLogo";
import ThemeToggle from "@/components/ThemeToggle";
import LiveChatWidget from "@/components/LiveChatWidget";
import { useAppSettings } from "@/context/AppSettingsContext";
import { getDistributorToken, getSessionUser, logoutServerSession, syncDistributorSession } from "@/lib/panelSession";

const NAV = [
  { label: "Overview", href: "/distributor", icon: LayoutDashboard },
  { label: "Users", href: "/distributor/users", icon: Users },
  { label: "Payment QR", href: "/distributor/payment-qr", icon: QrCode },
  { label: "Wallet", href: "/distributor/withdraw", icon: Wallet },
  { label: "Positions", href: "/distributor/positions", icon: BarChart3 },
  { label: "Trade History", href: "/distributor/trade-history", icon: History },
  { label: "Live Chat", href: "/distributor/chat", icon: MessageCircle },
  { label: "Settings", href: "/distributor/settings", icon: Settings },
];

export default function DistributorLayout({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const { app_name } = useAppSettings();
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [qrPermissionEnabled, setQrPermissionEnabled] = useState(false);

  const isLoginPage = pathname === "/distributor/login";
  const isChatPage = pathname === "/distributor/chat";

  useEffect(() => {
    if (isLoginPage) {
      setReady(true);
      return;
    }

    const token = getDistributorToken();
    const u = getSessionUser();
    if (!token || !u || u.role !== "distributor") {
      router.replace("/distributor/login");
      return;
    }

    // Keep both session stores in sync (user login ↔ distributor panel)
    syncDistributorSession({ token, user: u, distributor: u });
    setUser(u);
    setReady(true);

    let cancelled = false;
    fetch("/api/distributor/me", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json().catch(() => ({})))
      .then((data) => {
        if (cancelled) return;
        const dist = data?.distributor || data;
        const allowed = !!(
          dist?.brokerQrPermissionEnabled ??
          dist?.broker_qr_permission_enabled ??
          data?.brokerQrPermissionEnabled
        );
        setQrPermissionEnabled(allowed);
        if (!allowed && pathname.startsWith("/distributor/payment-qr")) {
          router.replace("/distributor");
        }
      })
      .catch(() => {
        if (!cancelled) setQrPermissionEnabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, [router, isLoginPage, pathname]);

  const logout = () => {
    logoutServerSession().finally(() => router.replace("/login"));
  };

  if (isLoginPage) {
    return <>{children}</>;
  }

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const initials = (user?.name || "D")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const currentPage =
    NAV.find((n) =>
      n.href === "/distributor" ? pathname === "/distributor" : pathname.startsWith(n.href)
    )?.label ?? "Distributor";

  const renderSidebar = () => (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2.5 border-b border-zinc-200 px-5 py-5 dark:border-border">
        <AppBrand size="sm" />
        <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 uppercase tracking-wide">
          Distributor
        </span>
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 space-y-0.5">
        {NAV.filter((item) => item.href !== "/distributor/payment-qr" || qrPermissionEnabled).map(
          ({ label, href, icon: Icon }) => {
          const active =
            href === "/distributor" ? pathname === "/distributor" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              scroll={false}
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? "bg-primary/10 text-primary"
                  : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
              }`}
            >
              <Icon className="size-[18px]" />
              {label}
            </Link>
          );
        }
        )}

        <div className="pt-2 border-t border-zinc-100 mt-2">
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
          <div className="flex size-8 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold shrink-0">
            {initials}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-zinc-800">{user?.name}</p>
            <p className="truncate text-[11px] text-zinc-400 font-mono">{user?.code}</p>
          </div>
        </div>
        <button
          onClick={logout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-zinc-500 hover:bg-red-50 hover:text-red-600 transition-colors"
        >
          <LogOut className="size-[18px]" />
          Logout
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden lg:flex h-dvh w-60 flex-col overflow-hidden bg-card border-r border-zinc-200 dark:border-border fixed inset-y-0 left-0 z-30">
        {renderSidebar()}
      </aside>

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

      <div className="flex flex-1 flex-col min-w-0 lg:pl-60">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-zinc-200 dark:border-border bg-card px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="flex size-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 transition-colors lg:hidden"
            >
              <Menu className="size-5" />
            </button>
            <h2 className="text-sm sm:text-base font-bold text-zinc-900 tracking-tight truncate max-w-[50vw] sm:max-w-none">
              {currentPage}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <div className="hidden sm:flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-1.5">
              <div className="flex size-6 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                {initials}
              </div>
              <span className="text-sm font-medium text-zinc-700 max-w-[120px] truncate">{user?.name}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 lg:p-6 min-w-0">
          <div className="min-w-0 w-full">{children}</div>
        </main>
        {!isLoginPage && !isChatPage && <LiveChatWidget portal="distributor" />}
      </div>
    </div>
  );
}

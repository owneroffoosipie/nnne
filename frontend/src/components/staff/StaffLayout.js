"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  CalendarDays,
  LogOut,
  Menu,
  X,
  ExternalLink,
  MessageSquare,
} from "lucide-react";
import { AppBrand } from "@/components/AppLogo";
import ThemeToggle from "@/components/ThemeToggle";
import { useAppSettings } from "@/context/AppSettingsContext";
import { getClientApiBase } from "@/lib/apiBase";
import { checkSessionRevokedResponse, clearAllSessions, handleSessionRevoked, logoutServerSession } from "@/lib/panelSession";

export default function StaffLayout({ children, role }) {
  const router = useRouter();
  const pathname = usePathname();
  const { app_name } = useAppSettings();
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const panelName = role === "sales" ? "Sales Panel" : "RM Panel";
  const isChatPage = pathname?.endsWith("/chat");
  const isUsersListPage = pathname === `/${role}-panel/users`;
  const isFixedHeightPage = isChatPage || isUsersListPage;
  const navItems = [
    { label: "Overview", href: `/${role}-panel`, icon: LayoutDashboard },
    { label: "Users", href: `/${role}-panel/users`, icon: Users },
    { label: "Calendar", href: `/${role}-panel/calendar`, icon: CalendarDays },
    { label: "Live Chat", href: `/${role}-panel/chat`, icon: MessageSquare },
  ];

  useEffect(() => {
    const token = localStorage.getItem("token");
    const userStr = localStorage.getItem("user");
    if (!token || !userStr) {
      router.replace("/login");
      return;
    }

    let cancelled = false;
    try {
      const u = JSON.parse(userStr);
      if (u.role !== role) {
        router.replace("/dashboard/watchlist");
        return;
      }

      fetch(`${getClientApiBase()}/api/staff/stats`, {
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
          setUser(u);
          setReady(true);
        })
        .catch(() => {
          if (cancelled) return;
          setUser(u);
          setReady(true);
        });
    } catch {
      router.replace("/login");
    }

    return () => {
      cancelled = true;
    };
  }, [router, role]);

  const logout = () => {
    logoutServerSession().finally(() => router.replace("/login"));
  };

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 dark:bg-zinc-950">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const initials = (user?.name || "S")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const currentPage =
    navItems.find((n) =>
      n.href === `/${role}-panel` ? pathname === `/${role}-panel` : pathname.startsWith(n.href)
    )?.label ?? "Staff";

  const renderSidebar = () => (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2.5 border-b border-zinc-200 px-5 py-5 dark:border-border">
        <AppBrand size="sm" />
        <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary uppercase tracking-wide">
          {panelName}
        </span>
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 space-y-0.5">
        {navItems.map(({ label, href, icon: Icon }) => {
          const active =
            href === `/${role}-panel` ? pathname === `/${role}-panel` : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              scroll={false}
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? "bg-primary/10 text-primary"
                  : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              }`}
            >
              <Icon className="size-[18px]" />
              {label}
            </Link>
          );
        })}

        <div className="pt-2 border-t border-zinc-100 dark:border-border mt-2">
          <Link
            href="/dashboard"
            onClick={() => setSidebarOpen(false)}
            className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200 transition-colors"
          >
            <ExternalLink className="size-[18px]" />
            User Dashboard
          </Link>
        </div>
      </nav>

      <div className="shrink-0 border-t border-zinc-100 px-3 py-4 space-y-1 dark:border-border">
        <div className="flex items-center gap-3 rounded-lg px-3 py-2.5">
          <div className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold shrink-0">
            {initials}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-zinc-800 dark:text-zinc-200">{user?.name}</p>
            <p className="truncate text-[11px] text-zinc-400 font-mono capitalize">{user?.role}</p>
          </div>
        </div>
        <button
          onClick={logout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-zinc-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/20 dark:hover:text-red-400 transition-colors"
        >
          <LogOut className="size-[18px]" />
          Logout
        </button>
      </div>
    </div>
  );

  return (
    <div className={`flex bg-background text-foreground ${isFixedHeightPage ? "h-screen overflow-hidden" : "min-h-screen"}`}>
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

      <div className={`flex flex-1 flex-col min-w-0 lg:pl-60 ${isFixedHeightPage ? "h-screen overflow-hidden" : ""}`}>
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between border-b border-zinc-200 dark:border-border bg-card px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="flex size-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 transition-colors lg:hidden"
            >
              <Menu className="size-5" />
            </button>
            <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 tracking-tight truncate max-w-[50vw] sm:max-w-none">
              {currentPage}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
          </div>
        </header>
        <main
          className={
            isChatPage
              ? "flex flex-col flex-1 min-h-0 overflow-hidden"
              : isUsersListPage
                ? "flex flex-1 min-h-0 flex-col overflow-hidden p-4 lg:p-6"
                : "flex-1 overflow-y-auto p-4 lg:p-6"
          }
        >
          {children}
        </main>
      </div>
    </div>
  );
}

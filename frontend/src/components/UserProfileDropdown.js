"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronDown,
  User,
  Settings,
  LogOut,
  ShieldCheck,
  Receipt,
  Wallet,
} from "lucide-react";
import { HEADER_OVERLAY_CLASS } from "@/lib/mobileLayout";

export default function UserProfileDropdown({ user, onLogout }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onNavigate = () => setOpen(false);
    window.addEventListener("dashboard:navigate", onNavigate);
    return () => window.removeEventListener("dashboard:navigate", onNavigate);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const initials = (user?.name || "U")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const role = user?.role;
  const panelLink =
    role === "admin" || role === "super_admin"
      ? { href: "/admin", label: "Admin Panel", className: "text-amber-600 dark:text-amber-400" }
      : role === "sales"
        ? { href: "/sales-panel", label: "Sales Panel", className: "text-teal-700 dark:text-teal-400" }
        : role === "rm"
          ? { href: "/rm-panel", label: "RM Panel", className: "text-indigo-700 dark:text-indigo-400" }
          : role === "distributor"
            ? { href: "/distributor", label: "Distributor Panel", className: "text-violet-700 dark:text-violet-400" }
            : null;

  const menuItems = [
    { href: "/dashboard/profile", label: "My account", icon: User },
    { href: "/dashboard/wallet", label: "Wallet", icon: Wallet },
    { href: "/dashboard/orders", label: "Orders", icon: Receipt },
    { href: "/dashboard/profile/settings", label: "Settings", icon: Settings },
  ];

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-sm transition-colors ${
          open
            ? "border-primary/40 bg-primary/10 text-primary"
            : "border-zinc-200 bg-card text-zinc-700 hover:bg-zinc-50 dark:border-border dark:text-foreground dark:hover:bg-zinc-800"
        }`}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Account menu"
      >
        <div className="flex size-7 items-center justify-center rounded-full bg-primary/15 text-[10px] font-bold text-primary">
          {initials}
        </div>
        <span className="hidden max-w-[7rem] truncate font-medium sm:inline">{user?.name || "Account"}</span>
        <ChevronDown className={`size-3.5 shrink-0 text-zinc-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            key="profile-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className={HEADER_OVERLAY_CLASS}
            onClick={() => setOpen(false)}
          />
        )}
        {open && (
          <motion.div
            key="profile-panel"
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ type: "tween", duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
            className="absolute right-0 top-[calc(100%+0.5rem)] z-[110] w-[min(16rem,calc(100vw-1.25rem))]"
            role="menu"
          >
            <div className="relative">
              <span
                aria-hidden
                className="absolute -top-1.5 right-5 size-3 rotate-45 border-l border-t border-zinc-200 bg-card dark:border-border"
              />
              <div
                className="overflow-hidden rounded-xl border border-zinc-200 bg-card shadow-lg dark:border-border"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="border-b border-zinc-100 px-4 py-3 dark:border-border">
                  <p className="truncate text-sm font-semibold text-foreground">{user?.name || "User"}</p>
                  <p className="truncate text-xs text-muted-foreground">{user?.email || user?.phone || ""}</p>
                </div>

                <div className="p-1.5">
                  {menuItems.map(({ href, label, icon: Icon }) => (
                    <Link
                      key={href}
                      href={href}
                      role="menuitem"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      <Icon className="size-4 text-zinc-500 dark:text-zinc-400" />
                      {label}
                    </Link>
                  ))}

                  {panelLink && (
                    <Link
                      href={panelLink.href}
                      role="menuitem"
                      onClick={() => setOpen(false)}
                      className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800 ${panelLink.className}`}
                    >
                      <ShieldCheck className="size-4" />
                      {panelLink.label}
                    </Link>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      onLogout?.();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
                  >
                    <LogOut className="size-4" />
                    Logout
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

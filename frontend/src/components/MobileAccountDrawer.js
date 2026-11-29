"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  X,
  Wallet,
  Bell,
  LogOut,
  ChevronRight,
  Sun,
  Moon,
  Headphones,
} from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { computeMarginLevel, formatMarginLevel } from "@/lib/marginLevel";
import UserAvatar from "@/components/UserAvatar";

function fmtMoney(n) {
  if (n == null || n === "" || Number.isNaN(Number(n))) return "—";
  return `₹${Number(n).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtPnl(n) {
  const num = Number(n) || 0;
  const sign = num > 0 ? "+" : "";
  return `${sign}₹${Math.abs(num).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function MetricCard({ label, value, tone }) {
  const tones = {
    equity: "text-primary",
    used: "text-amber-600",
    free: "text-emerald-600",
    level: "text-violet-600",
  };
  return (
    <div className="rounded-xl border border-zinc-200/80 bg-white px-3 py-2.5 dark:border-zinc-700 dark:bg-zinc-900/60">
      <p className={`text-[10px] font-bold uppercase tracking-wide ${tones[tone] || "text-zinc-500"}`}>
        {label}
      </p>
      <p className={`mt-1 text-[15px] font-bold tabular-nums leading-tight ${tones[tone] || "text-zinc-900"}`}>
        {value}
      </p>
    </div>
  );
}

function MenuRow({ href, icon: Icon, label, onClick, danger = false }) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={`flex items-center gap-3 border-b border-zinc-100 px-4 py-3.5 transition-colors active:bg-zinc-50 dark:border-zinc-800 dark:active:bg-zinc-800/50 ${
        danger ? "text-red-600" : "text-zinc-800 dark:text-zinc-100"
      }`}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1 text-[15px] font-semibold">{label}</span>
      <ChevronRight className="size-4 shrink-0 text-zinc-300" />
    </Link>
  );
}

export default function MobileAccountDrawer({ open, onClose, user, onLogout, unreadCount = 0 }) {
  const { isDark, setTheme, ready } = useTheme();

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (typeof document === "undefined") return null;

  const initials = (user?.name || "U")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const mainBalance = Number(user?.main_wallet_balance ?? user?.available_balance) || 0;
  const marginUsed = Number(user?.margin_used ?? user?.used_margin) || 0;
  const unrealizedPnl = Number(user?.unrealized_pnl) || 0;
  const equity =
    user?.equity != null ? Number(user.equity) : mainBalance + unrealizedPnl;
  const freeMargin =
    user?.free_margin != null
      ? Number(user.free_margin)
      : user?.margin_available != null
        ? Number(user.margin_available)
        : Math.max(0, equity - marginUsed);
  const marginLevel = computeMarginLevel(equity, marginUsed, user?.margin_level);
  const clientId = user?.clientId || user?.client_id || "";

  const drawer = (
    <div
      className={`lg:hidden fixed inset-0 z-[10050] ${open ? "pointer-events-auto" : "pointer-events-none"}`}
      aria-hidden={!open}
    >
      <button
        type="button"
        aria-label="Close menu"
        onClick={onClose}
        className={`absolute inset-0 bg-black/40 transition-opacity duration-300 ${
          open ? "opacity-100" : "opacity-0"
        }`}
      />

      <aside
        className={`absolute inset-y-0 left-0 flex w-[min(100vw-3rem,22rem)] max-w-full flex-col bg-white shadow-2xl transition-transform duration-300 ease-out dark:bg-[#111318] ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="Account menu"
      >
        {/* Profile header */}
        <div className="flex items-start justify-between gap-3 px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
          <div className="flex min-w-0 items-center gap-3">
            <UserAvatar
              name={user?.name}
              profilePicture={user?.profilePicture}
              size="md"
              showDefaultArt
            />
            <div className="min-w-0">
              <p className="truncate text-[16px] font-bold text-zinc-900 dark:text-zinc-50">
                {user?.name || "User"}
              </p>
              {clientId ? (
                <p className="truncate text-[12px] font-medium text-zinc-400">{clientId}</p>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800"
            aria-label="Close"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Margin summary */}
        <div className="mx-3 rounded-2xl bg-[#EEF2FF] p-3 dark:bg-primary/10">
          <div className="grid grid-cols-2 gap-2">
            <MetricCard label="Equity" value={fmtMoney(equity)} tone="equity" />
            <MetricCard label="Used Margin" value={fmtMoney(marginUsed)} tone="used" />
            <MetricCard label="Free Margin" value={fmtMoney(freeMargin)} tone="free" />
            <MetricCard label="Margin Level" value={formatMarginLevel(marginLevel)} tone="level" />
          </div>
          <p
            className={`mt-2.5 px-0.5 text-[13px] font-semibold tabular-nums ${
              unrealizedPnl > 0
                ? "text-emerald-600"
                : unrealizedPnl < 0
                  ? "text-red-500"
                  : "text-zinc-500"
            }`}
          >
            Open P&L: {fmtPnl(unrealizedPnl)}
          </p>
        </div>

        {/* Menu */}
        <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
          <MenuRow href="/dashboard/wallet" icon={Wallet} label="Wallet" onClick={onClose} />
          <MenuRow
            href="/dashboard/notifications"
            icon={Bell}
            label={unreadCount > 0 ? `Notifications (${unreadCount})` : "Notifications"}
            onClick={onClose}
          />
          <MenuRow href="/dashboard/chat" icon={Headphones} label="Help & support" onClick={onClose} />

          <div className="flex items-center gap-3 border-b border-zinc-100 px-4 py-3.5 dark:border-zinc-800">
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold text-zinc-800 dark:text-zinc-100">Appearance</p>
              <p className="text-[12px] text-zinc-400">Light or dark</p>
            </div>
            {ready && (
              <div className="flex shrink-0 items-center rounded-full bg-zinc-100 p-0.5 dark:bg-zinc-800">
                <button
                  type="button"
                  onClick={() => setTheme("light")}
                  className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                    !isDark
                      ? "bg-primary text-white shadow-sm"
                      : "text-zinc-500"
                  }`}
                  aria-pressed={!isDark}
                >
                  <Sun className="size-3.5" />
                  Light
                </button>
                <button
                  type="button"
                  onClick={() => setTheme("dark")}
                  className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                    isDark
                      ? "bg-primary text-white shadow-sm"
                      : "text-zinc-500"
                  }`}
                  aria-pressed={isDark}
                >
                  <Moon className="size-3.5" />
                  Dark
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onLogout?.();
            }}
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-red-600 transition-colors active:bg-red-50 dark:active:bg-red-950/20"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-500 dark:bg-red-950/40">
              <LogOut className="size-4" />
            </span>
            <span className="min-w-0 flex-1 text-[15px] font-semibold">Logout</span>
            <ChevronRight className="size-4 shrink-0 text-zinc-300" />
          </button>
        </div>
      </aside>
    </div>
  );

  return createPortal(drawer, document.body);
}

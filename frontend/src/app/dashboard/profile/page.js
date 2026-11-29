"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  LogOut,
  IndianRupee,
  IdCard,
  Settings,
  BadgeCheck,
  Shield,
  Bot,
  Wallet,
  Receipt,
  BarChart3,
  Download,
  Share,
  Headphones,
  ExternalLink,
  ChevronRight,
  Crown,
  X,
  Gift,
  Lock,
  MessageCircle,
  Pencil,
  TrendingUp,
  ArrowUpRight,
  ArrowDownToLine,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { usePWAInstall } from "@/context/PWAInstallContext";
import { useAppSettings, useAppType } from "@/context/AppSettingsContext";
import { useSubscription } from "@/context/SubscriptionContext";
import { getSupportChannels } from "@/lib/supportLinks";
import { computeMarginLevel, formatMarginLevel } from "@/lib/marginLevel";
import { checkSessionRevokedResponse, handleSessionRevoked, logoutServerSession } from "@/lib/panelSession";
import { SHEET_BACKDROP_CLASS, SHEET_BODY_CLASS, SHEET_PANEL_CLASS } from "@/lib/mobileLayout";
import ClientIdBadge from "@/components/ClientIdBadge";
import NotificationSettingsCard from "@/components/NotificationSettingsCard";
import ProfilePictureEditor from "@/components/ProfilePictureEditor";
import { SHOW_USER_FD_UI } from "@/lib/algoCopy";
import { DASH_PAGE, DASH_UP_TEXT, DASH_DOWN_TEXT } from "@/lib/dashboardUi";
import { WALLET_CARD, fmt } from "@/lib/walletUi";
import { prefetchProfileFlows } from "@/lib/prefetchRoutes";

const API_BASE = "";

const BTN_SM_PRIMARY =
  "inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary py-2.5 text-[13px] font-bold text-primary-foreground transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50";
const BTN_SM_SECONDARY =
  "inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white py-2.5 text-[13px] font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200";

function fmtPnl(n) {
  const num = Number(n);
  if (Number.isNaN(num)) return "—";
  return `${num >= 0 ? "+" : ""}₹${fmt(num)}`;
}

function SettingsGroup({ children }) {
  return (
    <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-100/90 dark:bg-zinc-900/50 dark:ring-zinc-800">
      {children}
    </div>
  );
}

function SettingsRow({ href, label, icon: Icon, onClick, danger = false }) {
  const inner = (
    <div
      className={`flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors ${
        danger
          ? "text-rose-600 dark:text-rose-400"
          : "text-zinc-900 active:bg-zinc-50 dark:text-zinc-50 dark:active:bg-zinc-800/60"
      }`}
    >
      <Icon
        className={`size-[18px] shrink-0 ${danger ? "text-rose-500" : "text-zinc-400"}`}
        strokeWidth={1.9}
      />
      <span className="min-w-0 flex-1 truncate text-[14px] font-medium tracking-[-0.01em]">
        {label}
      </span>
      {!danger ? <ChevronRight className="size-4 shrink-0 text-zinc-300 dark:text-zinc-600" /> : null}
    </div>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="w-full border-b border-zinc-100/80 last:border-b-0 dark:border-zinc-800/70">
        {inner}
      </button>
    );
  }
  return (
    <Link
      href={href}
      className="block border-b border-zinc-100/80 last:border-b-0 dark:border-zinc-800/70"
    >
      {inner}
    </Link>
  );
}

function QuickLinkButton({ href, label, icon: Icon }) {
  return (
    <Link
      href={href}
      className="flex flex-col items-center gap-1.5 rounded-xl bg-white px-2 py-2.5 ring-1 ring-zinc-100 transition-all hover:bg-zinc-50 active:scale-[0.98] dark:bg-zinc-900/60 dark:ring-zinc-800 dark:hover:bg-zinc-800/80"
    >
      <span className="flex size-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
        <Icon className="size-4" strokeWidth={2} />
      </span>
      <span className="text-center text-[10px] font-semibold leading-tight text-zinc-700 dark:text-zinc-200">
        {label}
      </span>
    </Link>
  );
}

function MetricTile({ label, value, valueClassName = "text-zinc-900 dark:text-zinc-50", hint }) {
  return (
    <div className="rounded-xl bg-[var(--dash-bg)] px-2.5 py-2 dark:bg-zinc-800/50">
      <p className="text-[9px] font-bold uppercase tracking-[0.08em] text-zinc-500">{label}</p>
      <p className={`mt-0.5 text-[13px] font-bold tabular-nums tracking-[-0.02em] ${valueClassName}`}>
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-[9px] font-medium leading-snug text-zinc-400">{hint}</p> : null}
    </div>
  );
}

export default function ProfilePage() {
  const router = useRouter();
  const appSettings = useAppSettings();
  const appType = useAppType();
  const isPaper = appType === "paper";
  const {
    subscription,
    canTrade,
    openUpgrade,
    startPayment,
    paying,
    pendingOrderId,
    checkPaymentStatus,
    checkingPayment,
  } = useSubscription();
  const [paymentCheckMsg, setPaymentCheckMsg] = useState("");
  const { isInstalled, triggerInstall } = usePWAInstall();
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [walletData, setWalletData] = useState(null);
  const [supportOpen, setSupportOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => prefetchProfileFlows(router), 1000);
    return () => window.clearTimeout(t);
    // Prefetch once after mount — avoid re-running if router identity churns.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!supportOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [supportOpen]);

  const supportChannels = getSupportChannels(appSettings);

  useEffect(() => {
    try {
      const u = localStorage.getItem("user");
      if (u) setUser(JSON.parse(u));
    } catch {}
  }, []);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) return undefined;
    let cancelled = false;
    const applyUser = (next) => {
      if (cancelled || !next) return;
      setWalletData(next);
      setUser((prev) => {
        try {
          if (prev && JSON.stringify(prev) === JSON.stringify(next)) return prev;
        } catch {
          /* fall through */
        }
        return next;
      });
      try {
        localStorage.setItem("user", JSON.stringify(next));
      } catch {
        /* ignore */
      }
    };
    const load = () =>
      fetch(`${API_BASE}/api/user/me`, { headers: { Authorization: `Bearer ${token}` } })
        .then(async (r) => {
          if (await checkSessionRevokedResponse(r)) {
            handleSessionRevoked("/login");
            return null;
          }
          return safeJson(r, {});
        })
        .then((d) => {
          if (d?.user) applyUser(d.user);
        })
        .catch(() => {});
    load();
    const onRefresh = () => load();
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    window.addEventListener("wallet:refresh", onRefresh);
    window.addEventListener("focus", onRefresh);
    document.addEventListener("visibilitychange", onVisible);
    // Slow background poll only — 3s was re-rendering the shell constantly.
    const interval = setInterval(load, 60000);
    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener("wallet:refresh", onRefresh);
      window.removeEventListener("focus", onRefresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const logout = () => {
    logoutServerSession().finally(() => router.replace("/login"));
  };

  if (!user) return null;

  const todayPnl = Number(walletData?.today_pnl) || 0;
  const mainBalance = Number(walletData?.main_wallet_balance) || 0;
  const marginUsed = Number(walletData?.margin_used ?? walletData?.used_margin) || 0;
  const gttMarginReserved = Number(walletData?.gtt_margin_reserved) || 0;
  const positionMarginUsed = Math.max(0, marginUsed - gttMarginReserved);
  const unrealizedPnl = Number(walletData?.unrealized_pnl) || 0;
  const equity =
    walletData?.equity != null ? Number(walletData.equity) : mainBalance + unrealizedPnl;
  const freeMargin =
    walletData?.free_margin != null
      ? Number(walletData.free_margin)
      : walletData?.margin_available != null
        ? Number(walletData.margin_available)
        : Math.max(0, equity - marginUsed);
  const marginLevel = computeMarginLevel(equity, marginUsed, walletData?.margin_level);
  const liquidationLevel =
    Number(walletData?.liquidation_margin_level ?? walletData?.effective_loss_limit_percent) || 0;
  const kycStatus = Number(walletData?.kyc_status) || 0;
  const canDeposit = user?.enableDeposits !== 0 && user?.enableDeposits !== false;
  const canWithdraw = user?.enableWithdrawals !== 0 && user?.enableWithdrawals !== false;

  const onAvatarUpdated = (next) => {
    setUser(next);
    try {
      localStorage.setItem("user", JSON.stringify(next));
    } catch {}
    window.dispatchEvent(new CustomEvent("user:updated", { detail: next }));
  };

  const showAlgo =
    SHOW_USER_FD_UI && !isPaper && user.enableFds !== 0 && user.enableFds !== false;

  return (
    <div className={`${DASH_PAGE} relative pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] lg:pb-8`}>
      <div className="relative mx-auto max-w-md px-4 pt-2 lg:max-w-6xl lg:px-8 lg:pt-4">
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-start lg:gap-4">
          <div className="space-y-2.5 lg:sticky lg:top-4">
            {/* Compact identity + wallet card */}
            <div className={`${WALLET_CARD} relative overflow-hidden p-3.5`}>
              <div className="relative flex items-center gap-3">
                <ProfilePictureEditor
                  user={user}
                  onUpdated={onAvatarUpdated}
                  avatarSize="lg"
                  showRemove={false}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-[16px] font-bold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
                      {user.name || "—"}
                    </p>
                    {!isPaper && kycStatus === 1 ? (
                      <BadgeCheck className="size-4 shrink-0 text-emerald-500" aria-label="KYC verified" />
                    ) : null}
                    <Link
                      href="/dashboard/profile/edit"
                      className="ml-auto flex size-7 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-zinc-700 dark:bg-zinc-800 dark:hover:bg-zinc-700"
                      aria-label="Edit profile"
                    >
                      <Pencil className="size-3.5" />
                    </Link>
                  </div>
                  <p className="mt-0.5 truncate text-[12px] font-medium text-zinc-500">
                    {user.email || user.phone || "—"}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${
                        isPaper
                          ? "bg-sky-50 text-sky-700 ring-sky-100 dark:bg-sky-950/40 dark:text-sky-300 dark:ring-sky-900/50"
                          : kycStatus === 1
                            ? "bg-emerald-50 text-emerald-700 ring-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900/50"
                            : "bg-amber-50 text-amber-700 ring-amber-100 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-900/50"
                      }`}
                    >
                      {isPaper ? "Paper" : kycStatus === 1 ? "Verified" : "KYC pending"}
                    </span>
                    {user.clientId ? (
                      <ClientIdBadge
                        clientId={user.clientId}
                        label="ID"
                        textClassName="font-mono text-[10px] font-semibold tracking-wide text-zinc-500"
                      />
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="relative mt-3 flex items-end justify-between gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                    {isPaper ? "Trading balance" : "Main wallet"}
                  </p>
                  <p className="mt-0.5 text-[22px] font-bold tabular-nums tracking-[-0.03em] text-zinc-900 dark:text-zinc-50">
                    ₹{fmt(mainBalance)}
                  </p>
                  <p
                    className={`mt-0.5 text-[12px] font-semibold tabular-nums ${
                      todayPnl >= 0 ? DASH_UP_TEXT : DASH_DOWN_TEXT
                    }`}
                  >
                    Today {fmtPnl(todayPnl)}
                  </p>
                </div>
                <span className="mb-1 flex size-9 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-300">
                  <Wallet className="size-4" />
                </span>
              </div>

              <div className={`relative mt-2.5 flex gap-2 ${isPaper ? "" : ""}`}>
                {isPaper || canDeposit ? (
                  <Link href="/dashboard/wallet/deposit" className={BTN_SM_PRIMARY}>
                    <ArrowUpRight className="size-3.5" />
                    {isPaper ? "Add balance" : "Add money"}
                  </Link>
                ) : (
                  <button type="button" disabled className={BTN_SM_PRIMARY}>
                    <ArrowUpRight className="size-3.5" />
                    Add money
                  </button>
                )}
                {!isPaper &&
                  (canWithdraw ? (
                    <Link href="/dashboard/wallet/withdraw" className={BTN_SM_SECONDARY}>
                      <ArrowDownToLine className="size-3.5" />
                      Withdraw
                    </Link>
                  ) : (
                    <button type="button" disabled className={BTN_SM_SECONDARY}>
                      <ArrowDownToLine className="size-3.5" />
                      Withdraw
                    </button>
                  ))}
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              <QuickLinkButton href="/dashboard/wallet" label="Funds" icon={IndianRupee} />
              <QuickLinkButton href="/dashboard/portfolio" label="Portfolio" icon={TrendingUp} />
              <QuickLinkButton href="/dashboard/profile/transactions" label="History" icon={Receipt} />
              <QuickLinkButton href="/dashboard/profile/settings" label="Settings" icon={Settings} />
            </div>

            <div className={`${WALLET_CARD} p-3`}>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[12px] font-bold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
                  Margin overview
                </p>
                <Link href="/dashboard/wallet" className="text-[11px] font-semibold text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200">
                  Wallet →
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <MetricTile label="Free margin" value={`₹${fmt(freeMargin)}`} />
                <MetricTile
                  label="Used margin"
                  value={`₹${fmt(marginUsed)}`}
                  hint={
                    gttMarginReserved > 0
                      ? `Pending ₹${fmt(gttMarginReserved)}${
                          positionMarginUsed > 0 ? ` · Pos ₹${fmt(positionMarginUsed)}` : ""
                        }`
                      : null
                  }
                />
                <MetricTile
                  label="Margin level"
                  value={formatMarginLevel(marginLevel)}
                  hint={liquidationLevel > 0 ? `Liq. below ${liquidationLevel}%` : null}
                />
                <MetricTile
                  label="Today's P&L"
                  value={fmtPnl(todayPnl)}
                  valueClassName={todayPnl >= 0 ? DASH_UP_TEXT : DASH_DOWN_TEXT}
                />
              </div>
            </div>

            <NotificationSettingsCard compact />

            {isPaper && (
              <div className={`${WALLET_CARD} p-3`}>
                <div className="flex items-start gap-2.5">
                  <span
                    className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${
                      canTrade ? "bg-amber-50 text-amber-600 dark:bg-amber-950/40" : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800"
                    }`}
                  >
                    <Crown className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-50">
                      {canTrade ? "Pro Plan active" : "Upgrade to Premium"}
                    </p>
                    {canTrade && subscription?.expires_at ? (
                      <p className="mt-0.5 text-[11px] text-zinc-500">
                        Until{" "}
                        {new Date(subscription.expires_at).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </p>
                    ) : (
                      <p className="mt-0.5 text-[11px] text-zinc-500">
                        Charts & trading — ₹499 / 30 days
                      </p>
                    )}
                  </div>
                </div>
                {!canTrade && (
                  <>
                    <button
                      type="button"
                      onClick={openUpgrade}
                      disabled={paying}
                      className={`mt-2.5 ${BTN_SM_PRIMARY} w-full`}
                    >
                      {paying ? "Redirecting…" : "Upgrade — ₹499"}
                    </button>
                    {pendingOrderId && (
                      <button
                        type="button"
                        disabled={checkingPayment}
                        onClick={async () => {
                          const result = await checkPaymentStatus();
                          setPaymentCheckMsg(result.message);
                        }}
                        className={`mt-1.5 ${BTN_SM_SECONDARY} w-full`}
                      >
                        {checkingPayment ? "Checking…" : "I already paid — check"}
                      </button>
                    )}
                    {paymentCheckMsg ? (
                      <p className="mt-1.5 text-[11px] text-zinc-600">{paymentCheckMsg}</p>
                    ) : null}
                  </>
                )}
                {canTrade && (
                  <button
                    type="button"
                    onClick={startPayment}
                    disabled={paying}
                    className={`mt-2.5 ${BTN_SM_SECONDARY} w-full`}
                  >
                    Renew subscription
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="mt-3 space-y-3 lg:mt-0">
            {!isInstalled && (
              <button
                type="button"
                onClick={async () => {
                  const usedNative = await triggerInstall();
                  if (!usedNative) setInstallGuideOpen(true);
                }}
                className="flex w-full items-center gap-3 rounded-2xl bg-white px-4 py-3.5 text-left ring-1 ring-zinc-100 transition-colors hover:bg-zinc-50 active:scale-[0.99] dark:bg-zinc-900/60 dark:ring-zinc-800 dark:hover:bg-zinc-800/80"
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                  <Download className="size-5" strokeWidth={2.25} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-bold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
                    Download {appSettings?.app_name || "App"}
                  </span>
                  <span className="mt-0.5 block text-[12px] font-medium text-zinc-500">
                    Install on your home screen for faster access
                  </span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-zinc-300 dark:text-zinc-600" />
              </button>
            )}

            <div className="space-y-3">
              <div>
                <p className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                  Account
                </p>
                <SettingsGroup>
                  {!isPaper && <SettingsRow href="/dashboard/profile/refer" label="Refer & Earn" icon={Gift} />}
                  {!isPaper && <SettingsRow href="/dashboard/profile/kyc" label="KYC Verification" icon={IdCard} />}
                  <SettingsRow href="/dashboard/profile/settings" label="Settings" icon={Settings} />
                  <SettingsRow href="/dashboard/profile/app-code" label="App Lock (MPIN)" icon={Lock} />
                  <SettingsRow href="/dashboard/profile/report" label="P&L Report" icon={BarChart3} />
                  <SettingsRow href="/dashboard/profile/transactions" label="Transaction History" icon={Receipt} />
                </SettingsGroup>
              </div>

              {showAlgo ? (
                <div>
                  <p className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                    Algo
                  </p>
                  <SettingsGroup>
                    <SettingsRow href="/dashboard/fixed-deposits" label="Algo Trading Plans" icon={Bot} />
                    <SettingsRow href="/dashboard/my-fds" label="My Algo Holdings" icon={Wallet} />
                  </SettingsGroup>
                </div>
              ) : null}

              <div>
                <p className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                  More
                </p>
                <SettingsGroup>
                  <SettingsRow onClick={() => setSupportOpen(true)} label="Help & support" icon={Headphones} />
                  {(user.role === "admin" || user.role === "super_admin") && (
                    <SettingsRow href="/admin" label="Admin panel" icon={Shield} />
                  )}
                  {user.role === "sales" && (
                    <SettingsRow href="/sales-panel" label="Sales panel" icon={Shield} />
                  )}
                  {user.role === "rm" && (
                    <SettingsRow href="/rm-panel" label="RM panel" icon={Shield} />
                  )}
                  {user.role === "distributor" && (
                    <SettingsRow href="/distributor" label="Distributor panel" icon={Shield} />
                  )}
                  <SettingsRow onClick={logout} label="Logout" icon={LogOut} danger />
                </SettingsGroup>
              </div>
            </div>
          </div>
        </div>
      </div>

      {mounted &&
        installGuideOpen &&
        createPortal(
          <>
            <div className={SHEET_BACKDROP_CLASS} onClick={() => setInstallGuideOpen(false)} aria-hidden />
            <div
              className={SHEET_PANEL_CLASS}
              role="dialog"
              aria-modal="true"
              aria-labelledby="install-app-title"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex shrink-0 justify-center pt-3 pb-1">
                <div className="h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-600" />
              </div>
              <div className={SHEET_BODY_CLASS}>
                <div className="mb-4 flex items-center justify-between">
                  <h2 id="install-app-title" className="text-lg font-bold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
                    Install {appSettings?.app_name || "app"}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setInstallGuideOpen(false)}
                    className="flex size-9 items-center justify-center rounded-xl bg-zinc-100 text-zinc-500 dark:bg-zinc-800"
                    aria-label="Close"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                <p className="mb-4 text-sm text-zinc-500">
                  Add this app to your home screen for a faster, full-screen experience.
                </p>
                <div className="space-y-3">
                  <div className="rounded-2xl bg-[var(--dash-bg)] px-4 py-3.5 dark:bg-zinc-800/50">
                    <p className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-50">Android (Chrome)</p>
                    <p className="mt-1 text-[12px] leading-relaxed text-zinc-500">
                      Tap the menu (⋮) → <span className="font-semibold text-zinc-700 dark:text-zinc-300">Install app</span> or{" "}
                      <span className="font-semibold text-zinc-700 dark:text-zinc-300">Add to Home screen</span>.
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[var(--dash-bg)] px-4 py-3.5 dark:bg-zinc-800/50">
                    <p className="flex items-center gap-1.5 text-[13px] font-semibold text-zinc-900 dark:text-zinc-50">
                      <Share className="size-3.5" />
                      iPhone (Safari)
                    </p>
                    <p className="mt-1 text-[12px] leading-relaxed text-zinc-500">
                      Tap Share → <span className="font-semibold text-zinc-700 dark:text-zinc-300">Add to Home Screen</span>.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </>,
          document.body
        )}

      {mounted &&
        supportOpen &&
        createPortal(
          <>
            <div className={SHEET_BACKDROP_CLASS} onClick={() => setSupportOpen(false)} aria-hidden />
            <div
              className={SHEET_PANEL_CLASS}
              role="dialog"
              aria-modal="true"
              aria-labelledby="support-dialog-title"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex shrink-0 justify-center pt-3 pb-1">
                <div className="h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-600" />
              </div>
              <div className={SHEET_BODY_CLASS}>
                <div className="mb-4 flex items-center justify-between">
                  <h2 id="support-dialog-title" className="text-lg font-bold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
                    Help & support
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSupportOpen(false)}
                    className="flex size-9 items-center justify-center rounded-xl bg-zinc-100 text-zinc-500 dark:bg-zinc-800"
                    aria-label="Close"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSupportOpen(false);
                    router.push("/dashboard/chat");
                  }}
                  className="mb-4 flex w-full items-center justify-between gap-3 border-b border-zinc-100 py-3.5 text-left transition-opacity active:opacity-80 dark:border-zinc-800"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <MessageCircle className="size-5 shrink-0 text-zinc-500" />
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-50">Live chat</p>
                      <p className="mt-0.5 truncate text-[12px] text-zinc-500">Chat with our support team</p>
                    </div>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-zinc-400" />
                </button>

                {supportChannels.length > 0 && (
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-400">
                    Other contact options
                  </p>
                )}

                {supportChannels.length === 0 ? (
                  <p className="py-4 text-center text-sm text-zinc-500">No other support channels configured.</p>
                ) : (
                  <ul>
                    {supportChannels.map((ch) => (
                      <li key={ch.id} className="border-b border-zinc-100 last:border-b-0 dark:border-zinc-800">
                        <a
                          href={ch.href}
                          target={ch.external ? "_blank" : undefined}
                          rel={ch.external ? "noopener noreferrer" : undefined}
                          className="flex items-center justify-between gap-3 py-3.5 transition-opacity active:opacity-80"
                        >
                          <div className="min-w-0">
                            <p className="text-[14px] font-semibold text-zinc-900 dark:text-zinc-50">{ch.label}</p>
                            <p className="mt-0.5 truncate text-[12px] text-zinc-500">{ch.hint}</p>
                          </div>
                          {ch.external ? (
                            <ExternalLink className="size-4 shrink-0 text-primary" />
                          ) : (
                            <ChevronRight className="size-4 shrink-0 text-zinc-400" />
                          )}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </>,
          document.body
        )}
    </div>
  );
}

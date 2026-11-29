"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  Gift,
  ArrowDownLeft,
  Clock,
  Plus,
  Wallet,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { readCachedUser } from "@/lib/cachedUser";
import { useAppType } from "@/context/AppSettingsContext";
import { displayTransactionAmount } from "@/lib/transactionAmount";
import { fmt } from "@/lib/walletUi";
import EmptyState from "@/components/EmptyState";
import { prefetchWalletFlows } from "@/lib/prefetchRoutes";

const API_BASE = "";

const TX_TYPE_LABELS = {
  wallet_deposit: { label: "Deposit", className: "bg-emerald-50 text-emerald-700" },
  wallet_withdraw: { label: "Withdraw", className: "bg-rose-50 text-rose-700" },
  referral_reward: { label: "Referral", className: "bg-violet-50 text-violet-700" },
  referral_transfer_hold: { label: "Referral hold", className: "bg-amber-50 text-amber-700" },
  referral_to_main: { label: "Referral → Main", className: "bg-violet-50 text-violet-700" },
  referral_transfer_refund: { label: "Referral refund", className: "bg-zinc-100 text-zinc-600" },
  admin_bonus_credit: { label: "Bonus credit", className: "bg-violet-50 text-violet-700" },
  admin_bonus_debit: { label: "Bonus debit", className: "bg-violet-50 text-violet-700" },
  bonus_trade_usage: { label: "Bonus used", className: "bg-violet-50 text-violet-700" },
  bonus_trade_return: { label: "Bonus returned", className: "bg-violet-50 text-violet-700" },
  distributor_withdraw_hold: { label: "Dist. hold", className: "bg-teal-50 text-teal-700" },
  distributor_withdraw: { label: "Dist. payout", className: "bg-teal-50 text-teal-700" },
  distributor_withdraw_refund: { label: "Dist. refund", className: "bg-zinc-100 text-zinc-600" },
  paper_topup: { label: "Paper", className: "bg-sky-50 text-sky-700" },
  fd_invest: { label: "Algo", className: "bg-blue-50 text-blue-700" },
  fd_close: { label: "Algo", className: "bg-blue-50 text-blue-700" },
  fd_profit: { label: "Algo yield", className: "bg-blue-50 text-blue-700" },
};

function TxTypeBadge({ type }) {
  const meta = TX_TYPE_LABELS[type];
  if (!meta) return null;
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide ${meta.className}`}>
      {meta.label}
    </span>
  );
}

function txDayKey(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "unknown";
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function txDayLabel(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "Unknown";
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (txDayKey(d) === txDayKey(today)) return "Today";
  if (txDayKey(d) === txDayKey(yesterday)) return "Yesterday";
  return d.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function txFormatTime(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

function groupByDay(items) {
  const groups = [];
  let currentKey = null;
  for (const item of items) {
    const key = txDayKey(item.createdAt);
    if (key !== currentKey) {
      groups.push({ key, label: txDayLabel(item.createdAt), items: [item] });
      currentKey = key;
    } else {
      groups[groups.length - 1].items.push(item);
    }
  }
  return groups;
}

function StatusChip({ status }) {
  if (status === "pending") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-100">
        <Clock className="size-2.5" />
        Pending
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span className="inline-flex rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-600 ring-1 ring-red-100">
        Rejected
      </span>
    );
  }
  return null;
}

function WalletTxEmpty({ message, hint }) {
  return (
    <div className="py-10">
      <EmptyState title={message} subtitle={hint} compact />
    </div>
  );
}

function WalletTxRow({ title, subtitle, description, amount, amountClass, badge, status, meta, kindLabel }) {
  const detail = description || subtitle;
  return (
    <div className="border-b border-zinc-100 py-3 dark:border-zinc-800/80">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {kindLabel ? (
            <span className="text-[12px] font-semibold text-zinc-600 dark:text-zinc-300">{kindLabel}</span>
          ) : null}
          {badge}
          <StatusChip status={status} />
        </div>
        {meta ? <span className="shrink-0 text-[11px] tabular-nums text-zinc-400">{meta}</span> : null}
      </div>
      <div className="mt-1 flex items-start justify-between gap-3">
        <p className="min-w-0 truncate text-[13px] font-semibold text-zinc-900 dark:text-zinc-50">{title}</p>
        <p className={`shrink-0 text-[14px] font-bold tabular-nums tracking-[-0.02em] ${amountClass}`}>{amount}</p>
      </div>
      {detail ? (
        <p className="mt-1 text-[12px] leading-snug text-zinc-500 line-clamp-2 dark:text-zinc-400">{detail}</p>
      ) : null}
    </div>
  );
}

function WalletTxDayGroup({ label, count, isFirst, children }) {
  return (
    <section className={isFirst ? "" : "mt-2 border-t border-dashed border-zinc-300/90 pt-2 dark:border-zinc-600"}>
      <div
        className={`sticky top-0 z-[1] border-b border-dashed border-zinc-300/90 bg-[var(--dash-bg)]/95 py-2.5 backdrop-blur-md dark:border-zinc-600 dark:bg-background/95`}
      >
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[15px] font-bold tracking-[-0.02em] text-zinc-800 dark:text-zinc-100">{label}</p>
          {count != null ? (
            <p className="shrink-0 text-[11px] font-semibold tabular-nums text-zinc-500">
              {count} {count === 1 ? "item" : "items"}
            </p>
          ) : null}
        </div>
      </div>
      <div>{children}</div>
    </section>
  );
}

function QuickAction({ href, icon: Icon, label, tone, disabled, title }) {
  const tones = {
    rose: "bg-rose-50 text-rose-500 dark:bg-rose-950/40 dark:text-rose-300",
    violet: "bg-violet-50 text-violet-500 dark:bg-violet-950/40 dark:text-violet-300",
    fuchsia: "bg-fuchsia-50 text-fuchsia-500 dark:bg-fuchsia-950/40 dark:text-fuchsia-300",
    amber: "bg-amber-50 text-amber-500 dark:bg-amber-950/40 dark:text-amber-300",
  };
  const className =
    "flex flex-col items-center gap-2 rounded-2xl px-1 py-1 text-center transition-opacity active:opacity-70 disabled:cursor-not-allowed disabled:opacity-40";
  const body = (
    <>
      <span className={`flex size-14 items-center justify-center rounded-2xl ${tones[tone] || tones.rose}`}>
        <Icon className="size-5" strokeWidth={2.25} />
      </span>
      <span className="text-[12px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200">{label}</span>
    </>
  );
  if (disabled || !href) {
    return (
      <button type="button" disabled className={className} title={title}>
        {body}
      </button>
    );
  }
  return (
    <Link href={href} className={className} title={title}>
      {body}
    </Link>
  );
}

function buildDepositItems(depositRequests, depositTxns) {
  const requests = depositRequests
    .filter((r) => r.status === "pending" || r.status === "rejected")
    .map((r) => ({
      id: `dr-${r.id}`,
      createdAt: r.createdAt,
      kind: "request",
      status: r.status,
      amount: r.amount,
      reference: r.reference,
      paymentMethod: r.paymentMethod,
      paymentAccountLabel: r.paymentAccountLabel,
      usdtAmount: r.usdtAmount,
      rejectionNote: r.rejectionNote,
    }));
  const txns = depositTxns.map((t) => ({
    id: `t-${t.id}`,
    createdAt: t.createdAt,
    kind: "txn",
    status: "completed",
    amount: t.amount,
    title: t.title,
    type: t.type,
    description: t.description,
  }));
  return [...requests, ...txns].sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );
}

function buildWithdrawItems(withdrawalRequests, withdrawTxns) {
  const requests = withdrawalRequests
    .filter((r) => r.status === "pending" || r.status === "rejected")
    .map((r) => ({
      id: `wr-${r.id}`,
      createdAt: r.createdAt,
      kind: "request",
      status: r.status,
      amount: r.amount,
      reference: r.reference,
      upiId: r.upiId,
      rejectionNote: r.rejectionNote,
    }));
  const txns = withdrawTxns.map((t) => ({
    id: `t-${t.id}`,
    createdAt: t.createdAt,
    kind: "txn",
    status: "completed",
    amount: t.amount,
    title: t.title,
    type: t.type,
  }));
  return [...requests, ...txns].sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );
}

function AlertBanner({ tone = "amber", title, children, className = "" }) {
  const tones = {
    amber: "border-amber-200/80 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200",
    red: "border-red-200/80 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200",
    blue: "border-primary/20 bg-primary/5 text-zinc-800 dark:text-zinc-200",
  };
  return (
    <div className={`rounded-2xl border px-3.5 py-3 text-xs leading-relaxed ${tones[tone] || tones.amber} ${className}`}>
      {title ? <p className="font-semibold">{title}</p> : null}
      {title && children ? <p className="mt-1">{children}</p> : children}
    </div>
  );
}

function WalletPageContent() {
  const router = useRouter();
  const appType = useAppType();
  const searchParams = useSearchParams();
  const actionParam = searchParams.get("action");
  const [user, setUser] = useState(() => readCachedUser());
  const [transactions, setTransactions] = useState([]);
  const [depositRequests, setDepositRequests] = useState([]);
  const [withdrawalRequests, setWithdrawalRequests] = useState([]);
  const [loading, setLoading] = useState(() => !readCachedUser());
  const [activeTxTab, setActiveTxTab] = useState("deposit");
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";

  const fetchData = useCallback(() => {
    if (!token) return Promise.resolve();
    return Promise.all([
      fetch(`${API_BASE}/api/user/me`, { headers: { Authorization: `Bearer ${token}` } }).then((r) =>
        safeJson(r, { user: null })
      ),
      fetch(`${API_BASE}/api/user/transactions`, { headers: { Authorization: `Bearer ${token}` } }).then((r) =>
        safeJson(r, { transactions: [] })
      ),
      fetch(`${API_BASE}/api/user/deposit-requests`, { headers: { Authorization: `Bearer ${token}` } }).then((r) =>
        safeJson(r, { depositRequests: [] })
      ),
      fetch(`${API_BASE}/api/user/withdrawal-requests`, { headers: { Authorization: `Bearer ${token}` } }).then((r) =>
        safeJson(r, { withdrawalRequests: [] })
      ),
    ]).then(([me, tx, dr, wr]) => {
      if (me.user) setUser(me.user);
      setTransactions(tx.transactions || []);
      setDepositRequests(dr.depositRequests || []);
      setWithdrawalRequests(wr.withdrawalRequests || []);
    });
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const hasCache = !!readCachedUser();
    if (!hasCache) setLoading(true);
    fetchData().catch(() => {}).finally(() => setLoading(false));
    const onRefresh = () => fetchData().catch(() => {});
    window.addEventListener("wallet:refresh", onRefresh);
    return () => window.removeEventListener("wallet:refresh", onRefresh);
  }, [token, fetchData]);

  useEffect(() => {
    prefetchWalletFlows(router);
  }, [router]);

  const refreshWallet = useCallback(() => {
    if (!token) return;
    fetch(`${API_BASE}/api/user/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => safeJson(r, { user: null }))
      .then((me) => {
        if (me.user) setUser(me.user);
      })
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const interval = setInterval(refreshWallet, 30000);
    return () => clearInterval(interval);
  }, [token, refreshWallet]);

  useEffect(() => {
    if (actionParam === "deposit") router.replace("/dashboard/wallet/deposit");
    else if (actionParam === "withdraw") router.replace("/dashboard/wallet/withdraw");
  }, [actionParam, router]);

  const isPaper = appType === "paper" || user?.paper_mode;
  const canDeposit = user?.enableDeposits !== 0 && user?.enableDeposits !== false;
  const canWithdraw = user?.enableWithdrawals !== 0 && user?.enableWithdrawals !== false;

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center bg-[var(--dash-bg)] dark:bg-background">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-2 bg-[var(--dash-bg)] px-4 text-center dark:bg-background">
        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Unable to load wallet</p>
        <p className="text-xs text-zinc-500">Please refresh or sign in again.</p>
      </div>
    );
  }

  const paperTxns = transactions.slice(0, 30);
  const depositTxns = transactions.filter((t) => (t.type || "") === "wallet_deposit");
  const withdrawTxns = transactions.filter((t) => (t.type || "") === "wallet_withdraw");
  const depositItems = buildDepositItems(depositRequests, depositTxns);
  const withdrawItems = buildWithdrawItems(withdrawalRequests, withdrawTxns);
  const activeItems = activeTxTab === "deposit" ? depositItems : withdrawItems;
  const groupedActiveItems = groupByDay(activeItems);
  const marginUsed = Number(user.margin_used ?? user.used_margin) || 0;
  const gttMarginReserved = Number(user.gtt_margin_reserved) || 0;
  const unrealizedPnl = Number(user.unrealized_pnl) || 0;
  const equity = user.equity != null
    ? Number(user.equity)
    : Number(user.main_wallet_balance) + unrealizedPnl;
  const freeMargin = user.free_margin != null
    ? Number(user.free_margin)
    : user.margin_available != null
      ? Number(user.margin_available)
      : Math.max(0, equity - marginUsed);

  const clientId = user.clientId || user.client_id || "";

  return (
    <div className="min-h-full bg-[var(--dash-bg)] pb-24 dark:bg-background lg:pb-8">
      <div className="mx-auto max-w-md px-4 pt-3 lg:max-w-xl lg:px-8 lg:pt-5">
        {isPaper && (
          <AlertBanner tone="amber" title="Paper Trading" className="mb-4">
            This is paper trading — no real money is involved. All buys, sells, and exits use your virtual balance only.
            You can add balance instantly for practice.
          </AlertBanner>
        )}

        {/* Balance card — clean, light accent (not a loud gradient clone) */}
        <div className="relative overflow-hidden rounded-[1.5rem] bg-white p-5 ring-1 ring-zinc-100 dark:bg-zinc-900/70 dark:ring-zinc-800">
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-primary"
            aria-hidden
          />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[12px] font-medium text-zinc-500">
                {isPaper ? "Trading balance" : "Wallet balance"}
              </p>
              <p className="mt-1.5 text-[2rem] font-bold tabular-nums tracking-[-0.04em] leading-none text-zinc-900 dark:text-zinc-50 lg:text-[2.15rem]">
                ₹{fmt(user.main_wallet_balance)}
              </p>
              {clientId ? (
                <p className="mt-2 text-[12px] font-medium text-zinc-400">
                  ID {clientId}
                </p>
              ) : (
                <p className="mt-2 text-[12px] text-zinc-400">
                  {isPaper ? "Virtual practice funds" : "Available for trading"}
                </p>
              )}
            </div>
            <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Wallet className="size-5" />
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-zinc-100 pt-4 dark:border-zinc-800">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">Free margin</p>
              <p className={`mt-0.5 text-[15px] font-bold tabular-nums ${freeMargin >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                ₹{fmt(freeMargin)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">Used margin</p>
              <p className="mt-0.5 text-[15px] font-bold tabular-nums text-zinc-800 dark:text-zinc-100">
                ₹{fmt(marginUsed)}
              </p>
              {gttMarginReserved > 0 ? (
                <p className="mt-0.5 text-[10px] text-zinc-400">Pending ₹{fmt(gttMarginReserved)}</p>
              ) : null}
            </div>
          </div>

          {!isPaper && (Number(user.referral_wallet_balance) > 0 || Number(user.bonus_wallet_balance) > 0) && (
            <div className="mt-3 flex flex-wrap gap-2">
              {Number(user.referral_wallet_balance) > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-700 dark:bg-violet-950/40 dark:text-violet-300">
                  <Gift className="size-3" />
                  Referral ₹{fmt(user.referral_wallet_balance)}
                </span>
              )}
              {Number(user.bonus_wallet_balance) > 0 && (
                <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">
                  Bonus ₹{fmt(user.bonus_wallet_balance ?? 0)}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Quick actions */}
        <div className={`mt-5 grid gap-2 ${isPaper ? "grid-cols-2" : "grid-cols-3"}`}>
          <QuickAction
            href={isPaper || canDeposit ? "/dashboard/wallet/deposit" : undefined}
            disabled={!(isPaper || canDeposit)}
            title={!(isPaper || canDeposit) ? "Deposits are disabled for your account" : undefined}
            icon={Plus}
            label={isPaper ? "Top up" : "Add money"}
            tone="amber"
          />
          {!isPaper && (
            <QuickAction
              href={canWithdraw ? "/dashboard/wallet/withdraw" : undefined}
              disabled={!canWithdraw}
              title={!canWithdraw ? "Withdrawals are disabled for your account" : undefined}
              icon={ArrowUpRight}
              label="Withdraw"
              tone="rose"
            />
          )}
          {!isPaper && (
            <QuickAction
              href="/dashboard/profile/refer"
              icon={Gift}
              label="Refer"
              tone="fuchsia"
            />
          )}
          {isPaper && (
            <QuickAction
              href="/dashboard/portfolio"
              icon={ArrowDownLeft}
              label="Portfolio"
              tone="violet"
            />
          )}
        </div>

        {/* Recent activity */}
        <section className="mt-8">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 className="text-[17px] font-bold tracking-[-0.03em] text-zinc-900 dark:text-zinc-50">
              Recent activity
            </h2>
            {!isPaper ? (
              <div className="flex items-center gap-3 text-[13px] font-semibold">
                {[
                  { id: "deposit", label: "Deposits" },
                  { id: "withdraw", label: "Withdraw" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTxTab(tab.id)}
                    className={
                      activeTxTab === tab.id
                        ? "text-primary"
                        : "text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
                    }
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {isPaper ? (
            paperTxns.length === 0 ? (
              <WalletTxEmpty message="No transactions yet" hint="Paper trades and balance changes will appear here" />
            ) : (
              groupByDay(
                paperTxns.map((t) => ({
                  id: t.id,
                  createdAt: t.createdAt,
                  txn: t,
                }))
              ).map((group, gi) => (
                <WalletTxDayGroup
                  key={group.key}
                  label={group.label}
                  count={group.items.length}
                  isFirst={gi === 0}
                >
                  {group.items.map(({ id, txn: t }) => {
                    const amt = displayTransactionAmount(t.amount, t.type, t.description) ?? 0;
                    const positive = amt >= 0;
                    return (
                      <WalletTxRow
                        key={id}
                        kindLabel={positive ? "Credit" : "Debit"}
                        title={t.title || t.type || "Transaction"}
                        description={t.description}
                        meta={txFormatTime(t.createdAt)}
                        badge={<TxTypeBadge type={t.type} />}
                        amount={`${positive ? "+" : "−"}₹${fmt(Math.abs(amt))}`}
                        amountClass={positive ? "text-emerald-500" : "text-zinc-900 dark:text-zinc-100"}
                      />
                    );
                  })}
                </WalletTxDayGroup>
              ))
            )
          ) : activeItems.length === 0 ? (
            <WalletTxEmpty
              message={activeTxTab === "deposit" ? "No deposits yet" : "No withdrawals yet"}
              hint={
                activeTxTab === "deposit"
                  ? "Completed deposits and pending requests will show here"
                  : "Completed withdrawals and pending requests will show here"
              }
            />
          ) : (
            groupedActiveItems.map((group, gi) => (
              <WalletTxDayGroup
                key={group.key}
                label={group.label}
                count={group.items.length}
                isFirst={gi === 0}
              >
                {group.items.map((item) => {
                  if (activeTxTab === "deposit") {
                    if (item.kind === "request") {
                      const positive = item.status !== "rejected";
                      return (
                        <WalletTxRow
                          key={item.id}
                          kindLabel="Deposit request"
                          title="Add money"
                          description={[
                            item.reference,
                            item.paymentMethod ? String(item.paymentMethod).toUpperCase() : null,
                            item.paymentAccountLabel,
                            item.usdtAmount != null && Number(item.usdtAmount) > 0
                              ? `${Number(item.usdtAmount).toFixed(4)} USDT`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                          meta={txFormatTime(item.createdAt)}
                          status={item.status}
                          amount={`${positive ? "+" : "−"}₹${fmt(item.amount)}`}
                          amountClass={item.status === "rejected" ? "text-red-500 line-through" : "text-amber-600"}
                        />
                      );
                    }
                    return (
                      <WalletTxRow
                        key={item.id}
                        kindLabel="Deposit"
                        title={item.title || "Deposit"}
                        description={item.description || "Wallet deposit"}
                        meta={txFormatTime(item.createdAt)}
                        amount={`+₹${fmt(item.amount)}`}
                        amountClass="text-emerald-500"
                      />
                    );
                  }

                  if (item.kind === "request") {
                    return (
                      <WalletTxRow
                        key={item.id}
                        kindLabel="Withdraw request"
                        title="Withdraw"
                        description={item.upiId ? `${item.reference} · ${item.upiId}` : item.reference}
                        meta={txFormatTime(item.createdAt)}
                        status={item.status}
                        amount={`−₹${fmt(item.amount)}`}
                        amountClass={item.status === "rejected" ? "text-red-500 line-through" : "text-zinc-900 dark:text-zinc-100"}
                      />
                    );
                  }
                  return (
                    <WalletTxRow
                      key={item.id}
                      kindLabel="Withdraw"
                      title={item.title || "Withdrawal"}
                      description="Sent to your UPI"
                      meta={txFormatTime(item.createdAt)}
                      amount={`−₹${fmt(item.amount != null ? Math.abs(item.amount) : 0)}`}
                      amountClass="text-zinc-900 dark:text-zinc-100"
                    />
                  );
                })}
              </WalletTxDayGroup>
            ))
          )}
        </section>
      </div>
    </div>
  );
}

export default function WalletPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center bg-[var(--dash-bg)] dark:bg-background">
          <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      }
    >
      <WalletPageContent />
    </Suspense>
  );
}

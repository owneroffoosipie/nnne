"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  Bot,
  Calendar,
  Clock,
  Cpu,
  TrendingUp,
  Wallet,
  XCircle,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { useAppType } from "@/context/AppSettingsContext";
import {
  FeatureAlert,
  FeatureLoader,
  FeatureModal,
  FeaturePageBody,
} from "@/components/FeaturePageUi";
import {
  AlgoCard,
  AlgoHeader,
  AlgoHero,
  AlgoPageShell,
  AlgoStatusChip,
  ALGO_BTN,
  ALGO_BTN_GHOST,
} from "@/components/algo/AlgoHud";
import { ALGO } from "@/lib/algoCopy";
import { FREQ_LABELS, earnPerPeriod, fmtCurrency, formatFdDate } from "@/lib/fdUi";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

export default function MyFDDetailPage() {
  const router = useRouter();
  const params = useParams();
  const investmentId = Number(params?.id);
  const appType = useAppType();

  const [investment, setInvestment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [closing, setClosing] = useState(false);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const [closeError, setCloseError] = useState("");

  useEffect(() => {
    if (appType === "paper") router.replace("/dashboard/wallet");
  }, [appType, router]);

  useEffect(() => {
    if (!token()) {
      router.replace("/login");
      return;
    }
    if (!Number.isFinite(investmentId) || investmentId <= 0) {
      router.replace("/dashboard/my-fds");
      return;
    }
    fetch(`${API_BASE}/api/user/my-fds`, { headers: { Authorization: `Bearer ${token()}` } })
      .then((r) => safeJson(r, { investments: [] }))
      .then((d) => {
        const found = (d.investments || []).find((inv) => Number(inv.id) === investmentId);
        setInvestment(found || null);
      })
      .catch(() => setInvestment(null))
      .finally(() => setLoading(false));
  }, [investmentId, router]);

  const handleClose = async () => {
    setClosing(true);
    setCloseError("");
    try {
      const res = await fetch(`${API_BASE}/api/user/fd-close`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ investmentId: investment.id }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        setCloseError(data.error || ALGO.closeFailed);
        return;
      }
      router.push("/dashboard/my-fds");
    } catch {
      setCloseError("Network error");
    } finally {
      setClosing(false);
    }
  };

  if (loading) {
    return (
      <AlgoPageShell>
        <AlgoHeader title={ALGO.detailsTitle} subtitle="Loading…" backHref="/dashboard/my-fds" />
        <FeaturePageBody>
          <FeatureLoader label={ALGO.loadingBot} />
        </FeaturePageBody>
      </AlgoPageShell>
    );
  }

  if (!investment) {
    return (
      <AlgoPageShell>
        <AlgoHeader title={ALGO.detailsTitle} backHref="/dashboard/my-fds" />
        <FeaturePageBody className="text-center">
          <p className="text-sm text-zinc-500 dark:text-muted-foreground">{ALGO.botMissing}</p>
          <Link href="/dashboard/my-fds" className={`${ALGO_BTN} mt-4`}>
            {ALGO.backToMine}
          </Link>
        </FeaturePageBody>
      </AlgoPageShell>
    );
  }

  const freq = (investment.returnFrequency || "monthly").toLowerCase();
  const freqLabel = FREQ_LABELS[freq] || "Monthly";
  const returnPct = Number(investment.returnPercentage) || 0;
  const principal = Number(investment.amount) || 0;
  const closeAmount = Number(investment.principalAmount || principal) || 0;
  const payout = Number(investment.nextPayoutAmount) || earnPerPeriod(principal, returnPct);

  return (
    <AlgoPageShell>
      <AlgoHeader
        title={investment.planName}
        subtitle={`Strategy #${investment.id}`}
        backHref="/dashboard/my-fds"
        status="Live"
      />
      <FeaturePageBody className="pb-28 lg:pb-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-muted-foreground">Status</p>
          <AlgoStatusChip>Active</AlgoStatusChip>
        </div>

        <AlgoHero>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-white/70">Capital deployed</p>
          <p className="mt-1 text-3xl font-bold tabular-nums tracking-[-0.03em]">{fmtCurrency(principal)}</p>
          <p className="mt-1 text-sm text-white/75">
            {returnPct.toFixed(2)}% {freqLabel.toLowerCase()} yield
          </p>
        </AlgoHero>

        <div className="grid grid-cols-2 gap-3">
          <AlgoCard padding="p-4">
            <div className="flex items-center gap-1.5 text-primary">
              <Calendar className="size-3.5" />
              <span className="text-[10px] font-semibold uppercase tracking-wide">Next payout</span>
            </div>
            <p className="mt-2 text-sm font-semibold text-zinc-900 dark:text-foreground">
              {formatFdDate(investment.nextPayoutAt)}
            </p>
            <p className="mt-1 text-base font-bold text-emerald-600 dark:text-emerald-400">+{fmtCurrency(payout)}</p>
          </AlgoCard>
          <AlgoCard padding="p-4">
            <div className="flex items-center gap-1.5 text-zinc-500 dark:text-muted-foreground">
              <Wallet className="size-3.5" />
              <span className="text-[10px] font-semibold uppercase tracking-wide">On stop</span>
            </div>
            <p className="mt-2 text-sm font-semibold text-zinc-900 dark:text-foreground">
              {fmtCurrency(closeAmount)}
            </p>
            <p className="mt-1 text-[10px] text-zinc-400">Capital only</p>
          </AlgoCard>
        </div>

        <AlgoCard padding="p-4">
          <p className="mb-3 text-sm font-bold text-zinc-900 dark:text-foreground">Details</p>
          <dl className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <dt className="flex items-center gap-2 text-sm text-zinc-500 dark:text-muted-foreground">
                <Clock className="size-4" />
                Started on
              </dt>
              <dd className="text-sm font-semibold text-zinc-900 dark:text-foreground">
                {formatFdDate(investment.startedAt)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="flex items-center gap-2 text-sm text-zinc-500 dark:text-muted-foreground">
                <TrendingUp className="size-4" />
                Yield frequency
              </dt>
              <dd className="text-sm font-semibold text-zinc-900 dark:text-foreground">{freqLabel}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="flex items-center gap-2 text-sm text-zinc-500 dark:text-muted-foreground">
                <Cpu className="size-4" />
                Per-cycle earning
              </dt>
              <dd className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">{fmtCurrency(payout)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="flex items-center gap-2 text-sm text-zinc-500 dark:text-muted-foreground">
                <Bot className="size-4" />
                Status
              </dt>
              <dd className="text-sm font-semibold capitalize text-zinc-900 dark:text-foreground">
                {investment.status || "active"}
              </dd>
            </div>
          </dl>
        </AlgoCard>

        <FeatureAlert type="info">
          Yield is credited to your main wallet on each payout date. Stopping early returns only the deployed capital.
        </FeatureAlert>
      </FeaturePageBody>

      <div className="fixed inset-x-0 bottom-[var(--mobile-bottom-nav-offset)] z-20 border-t border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur-md dark:border-border dark:bg-card/95 lg:static lg:mx-auto lg:mb-6 lg:max-w-lg lg:border-0 lg:bg-transparent lg:p-0 lg:px-4 lg:backdrop-blur-none">
        <button
          type="button"
          onClick={() => {
            setCloseError("");
            setShowCloseConfirm(true);
          }}
          disabled={closing}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-red-500 to-red-600 py-3.5 text-sm font-bold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_6px_20px_rgba(239,68,68,0.32)] transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
        >
          <XCircle className="size-4" />
          {ALGO.closeCta}
        </button>
      </div>

      <FeatureModal
        open={showCloseConfirm}
        title={ALGO.closeTitle}
        subtitle={investment.planName}
        badge="Live"
        symbol={investment.planName}
        onClose={() => !closing && setShowCloseConfirm(false)}
        disableClose={closing}
        footer={
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setShowCloseConfirm(false)}
              disabled={closing}
              className={ALGO_BTN_GHOST}
            >
              {ALGO.keepBot}
            </button>
            <button
              type="button"
              onClick={handleClose}
              disabled={closing}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-red-500 to-red-600 py-[15px] text-[16px] font-bold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_6px_20px_rgba(239,68,68,0.32)] transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
            >
              {closing ? ALGO.closing : ALGO.closeConfirm}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="rounded-2xl bg-[var(--dash-bg)] p-4 ring-1 ring-zinc-100 dark:bg-zinc-800/50 dark:ring-zinc-700">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[#8E95A1]">Returned to wallet</p>
            <p className="mt-1 text-2xl font-bold tabular-nums tracking-[-0.03em] text-zinc-900 dark:text-zinc-50">
              {fmtCurrency(closeAmount)}
            </p>
            <p className="mt-1 text-xs text-zinc-500">Capital only — accrued yield is not credited</p>
          </div>
          <FeatureAlert type="info">
            {ALGO.closeUndo(freqLabel.toLowerCase())}
          </FeatureAlert>
          {closeError ? <FeatureAlert>{closeError}</FeatureAlert> : null}
        </div>
      </FeatureModal>
    </AlgoPageShell>
  );
}

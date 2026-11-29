"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, ChevronRight, Cpu, Percent } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { useAppType } from "@/context/AppSettingsContext";
import {
  FeatureBlockedState,
  FeatureLoader,
  FeaturePageBody,
} from "@/components/FeaturePageUi";
import {
  AlgoBotAvatar,
  AlgoCard,
  AlgoEmpty,
  AlgoHeader,
  AlgoHero,
  AlgoLinkRow,
  AlgoPageShell,
  AlgoStatusChip,
  ALGO_BTN,
} from "@/components/algo/AlgoHud";
import { ALGO } from "@/lib/algoCopy";
import { FREQ_UPPER, fmtCurrency, getEstimatePeriods } from "@/lib/fdUi";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

function AlgoPlanCard({ plan, mainBalance }) {
  const minInv = Number(plan.minInvestment) || 0;
  const maxInv = Number(plan.maxInvestment) || 0;
  const returnPct = Number(plan.returnPercentage) || 0;
  const retAmt = minInv > 0 ? minInv * (returnPct / 100) : 0;
  const freq = (plan.returnFrequency || "monthly").toLowerCase();
  const { in1Month, in1Year } = getEstimatePeriods(freq);
  const est1Month = retAmt * in1Month;
  const est1Year = retAmt * in1Year;
  const hasBalance = mainBalance >= minInv;
  const freqLabel = FREQ_UPPER[freq] || "MONTHLY";

  return (
    <AlgoCard padding="p-0" className="overflow-hidden">
      <div className="flex items-center gap-3 border-b border-zinc-100 px-4 py-4 dark:border-border">
        <AlgoBotAvatar src={plan.imageUrl} alt={plan.name} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-bold text-zinc-900 dark:text-foreground">{plan.name}</h3>
          <p className="text-[11px] text-zinc-500 dark:text-muted-foreground">
            {fmtCurrency(minInv)} – {fmtCurrency(maxInv)}
          </p>
        </div>
        <AlgoStatusChip>{freqLabel}</AlgoStatusChip>
      </div>

      <div className="space-y-3 p-4">
        <div className="rounded-xl bg-primary/5 px-4 py-3 ring-1 ring-primary/15 dark:bg-primary/10">
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className="text-2xl font-bold tracking-[-0.03em] text-primary">{returnPct.toFixed(2)}%</p>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-muted-foreground">
                {freqLabel} yield
              </p>
            </div>
            <Percent className="size-8 text-primary/25" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-zinc-100 bg-zinc-50 px-3 py-3 dark:border-border dark:bg-zinc-900/40">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-muted-foreground">1 month est.</p>
            <p className="mt-1 text-base font-bold text-emerald-600 dark:text-emerald-400">{fmtCurrency(est1Month)}</p>
          </div>
          <div className="rounded-xl border border-zinc-100 bg-zinc-50 px-3 py-3 dark:border-border dark:bg-zinc-900/40">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-muted-foreground">1 year est.</p>
            <p className="mt-1 text-base font-bold text-emerald-600 dark:text-emerald-400">{fmtCurrency(est1Year)}</p>
          </div>
        </div>

        {hasBalance ? (
          <Link href={`/dashboard/fixed-deposits/${plan.id}`} className={`${ALGO_BTN} gap-2`}>
            View strategy
            <ChevronRight className="size-4" />
          </Link>
        ) : (
          <div className="flex w-full items-center justify-center gap-2 rounded-2xl bg-red-500/90 py-3.5 text-sm font-bold text-white">
            <AlertTriangle className="size-4" />
            Insufficient balance
          </div>
        )}
      </div>
    </AlgoCard>
  );
}

export default function FixedDepositsPage() {
  const router = useRouter();
  const appType = useAppType();
  const [plans, setPlans] = useState([]);
  const [mainBalance, setMainBalance] = useState(0);
  const [loading, setLoading] = useState(true);
  const [enableFds, setEnableFds] = useState(true);

  const fetchData = useCallback(() => {
    const t = token();
    Promise.all([
      fetch(`${API_BASE}/api/fd-plans`).then((r) => safeJson(r, { plans: [] })),
      t ? fetch(`${API_BASE}/api/user/me`, { headers: { Authorization: `Bearer ${t}` } }).then((r) => safeJson(r, {})) : Promise.resolve({}),
    ])
      .then(([planRes, meRes]) => {
        setPlans(planRes.plans || []);
        const userObj = meRes?.user;
        setMainBalance(Number(userObj?.main_wallet_balance) || 0);
        setEnableFds(userObj?.enableFds !== 0 && userObj?.enableFds !== false);
      })
      .catch(() => setPlans([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (appType === "paper") router.replace("/dashboard/wallet");
  }, [appType, router]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  if (!loading && !enableFds) {
    return (
      <FeatureBlockedState
        title={ALGO.unavailableTitle}
        message={ALGO.unavailableMessage}
      />
    );
  }

  return (
    <AlgoPageShell wide>
      <AlgoHeader
        title={ALGO.plansTitle}
        subtitle={ALGO.plansSubtitle}
        backHref="/dashboard/profile"
        status="Live"
      />
      <FeaturePageBody>
        <div className="mb-2 flex items-center justify-between gap-3">
          {!loading && mainBalance > 0 ? (
            <AlgoHero className="mb-4 flex-1">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-white/70">
                    Available capital
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums">{fmtCurrency(mainBalance)}</p>
                </div>
                <Cpu className="size-8 text-white/35" />
              </div>
            </AlgoHero>
          ) : null}
        </div>

        <AlgoLinkRow href="/dashboard/my-fds">
          <span>{ALGO.myBotsLink}</span>
          <ChevronRight className="size-4 text-zinc-400" />
        </AlgoLinkRow>

        {loading ? (
          <FeatureLoader label={ALGO.loadingPlans} />
        ) : plans.length === 0 ? (
          <AlgoEmpty
            icon={Cpu}
            title={ALGO.emptyPlans}
            subtitle={ALGO.emptyPlansHint}
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
            {plans.map((plan) => (
              <AlgoPlanCard key={plan.id} plan={plan} mainBalance={mainBalance} />
            ))}
          </div>
        )}
      </FeaturePageBody>
    </AlgoPageShell>
  );
}

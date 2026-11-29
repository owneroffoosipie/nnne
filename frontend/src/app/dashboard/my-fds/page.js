"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Calendar, ChevronRight, Cpu, TrendingUp, Wallet } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { useAppType } from "@/context/AppSettingsContext";
import {
  FeatureBlockedState,
  FeatureLoader,
  FeaturePageBody,
} from "@/components/FeaturePageUi";
import {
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
import { fmtCurrency, formatFdDate } from "@/lib/fdUi";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

function AlgoInvestmentCard({ inv }) {
  return (
    <Link href={`/dashboard/my-fds/${inv.id}`} className="block">
      <AlgoCard padding="p-0" className="overflow-hidden transition-transform active:scale-[0.99]">
        <div className="flex items-start justify-between gap-3 border-b border-zinc-100 px-4 py-4 dark:border-border">
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold text-zinc-900 dark:text-foreground">{inv.planName}</h3>
            <p className="mt-0.5 text-sm text-zinc-500 dark:text-muted-foreground">Deployed {fmtCurrency(inv.amount)}</p>
          </div>
          <AlgoStatusChip>Live</AlgoStatusChip>
        </div>

        <div className="grid grid-cols-2 gap-px bg-zinc-100 dark:bg-border">
          <div className="bg-white p-4 dark:bg-card">
            <div className="flex items-center gap-1.5 text-zinc-500 dark:text-muted-foreground">
              <Calendar className="size-3.5" />
              <span className="text-[10px] font-semibold uppercase tracking-wide">Next yield</span>
            </div>
            <p className="mt-1.5 text-sm font-semibold text-zinc-900 dark:text-foreground">
              {formatFdDate(inv.nextPayoutAt)}
            </p>
            <p className="mt-0.5 text-sm font-bold text-emerald-600 dark:text-emerald-400">+{fmtCurrency(inv.nextPayoutAmount)}</p>
          </div>
          <div className="bg-white p-4 dark:bg-card">
            <div className="flex items-center gap-1.5 text-primary">
              <Wallet className="size-3.5" />
              <span className="text-[10px] font-semibold uppercase tracking-wide">On stop</span>
            </div>
            <p className="mt-1.5 text-sm font-semibold text-zinc-900 dark:text-foreground">
              {fmtCurrency(inv.principalAmount || inv.amount)}
            </p>
            <p className="mt-0.5 text-[10px] text-zinc-400">Capital only</p>
          </div>
        </div>

        <div className="flex items-center justify-between px-4 py-3 text-sm font-semibold text-primary">
          View details
          <ChevronRight className="size-4" />
        </div>
      </AlgoCard>
    </Link>
  );
}

export default function MyFDsPage() {
  const router = useRouter();
  const appType = useAppType();
  const [investments, setInvestments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [enableFds, setEnableFds] = useState(true);

  useEffect(() => {
    try {
      const u = localStorage.getItem("user");
      if (u) {
        const parsed = JSON.parse(u);
        setEnableFds(parsed.enableFds !== 0 && parsed.enableFds !== false);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (appType === "paper") router.replace("/dashboard/wallet");
  }, [appType, router]);

  const fetchInvestments = () => {
    if (!token()) {
      setLoading(false);
      return;
    }
    fetch(`${API_BASE}/api/user/my-fds`, {
      headers: { Authorization: `Bearer ${token()}` },
    })
      .then((r) => safeJson(r, { investments: [] }))
      .then((d) => setInvestments(d.investments || []))
      .catch(() => setInvestments([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchInvestments();
  }, []);

  const totalInvested = investments.reduce((sum, inv) => sum + Number(inv.amount || 0), 0);
  const totalNextPayout = investments.reduce((sum, inv) => sum + Number(inv.nextPayoutAmount || 0), 0);

  if (!enableFds) {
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
        title={ALGO.myTitle}
        subtitle={ALGO.mySubtitle}
        backHref="/dashboard/profile"
        status="Active"
      />
      <FeaturePageBody>
        {loading ? (
          <FeatureLoader label={ALGO.loadingMine} />
        ) : investments.length === 0 ? (
          <AlgoEmpty
            icon={Cpu}
            title={ALGO.emptyMine}
            subtitle={ALGO.emptyMineHint}
            action={
              <Link href="/dashboard/fixed-deposits" className={ALGO_BTN}>
                {ALGO.browsePlans}
              </Link>
            }
          />
        ) : (
          <>
            <AlgoHero className="mb-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-white/70">
                    Total deployed
                  </p>
                  <p className="mt-1 text-3xl font-bold tabular-nums tracking-[-0.03em]">{fmtCurrency(totalInvested)}</p>
                  <p className="mt-1 text-xs text-white/70">
                    {investments.length} active strateg{investments.length !== 1 ? "ies" : "y"}
                  </p>
                </div>
                <Cpu className="size-10 text-white/35" />
              </div>
            </AlgoHero>

            <div className="mb-4 grid grid-cols-2 gap-3">
              <AlgoCard className="relative">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-muted-foreground">Next cycle yield</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{fmtCurrency(totalNextPayout)}</p>
                <p className="mt-0.5 text-xs text-zinc-400">Combined</p>
                <TrendingUp className="absolute right-4 top-4 size-5 text-emerald-500/40" />
              </AlgoCard>
              <AlgoCard className="relative">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-muted-foreground">Active</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-zinc-900 dark:text-foreground">{String(investments.length)}</p>
                <Cpu className="absolute right-4 top-4 size-5 text-primary/40" />
              </AlgoCard>
            </div>

            <AlgoLinkRow href="/dashboard/fixed-deposits">
              <span>{ALGO.exploreMore}</span>
              <ChevronRight className="size-4 text-zinc-400" />
            </AlgoLinkRow>

            <div className="space-y-4">
              {investments.map((inv) => (
                <AlgoInvestmentCard key={inv.id} inv={inv} />
              ))}
            </div>
          </>
        )}
      </FeaturePageBody>
    </AlgoPageShell>
  );
}

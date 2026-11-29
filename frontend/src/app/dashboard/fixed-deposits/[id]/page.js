"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Cpu,
  Loader2,
  Shield,
  Sparkles,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getImageUrl } from "@/lib/imageUrl";
import { useAppType } from "@/context/AppSettingsContext";
import { FeatureAlert, FeatureLoader } from "@/components/FeaturePageUi";
import WalletSuccessScreen from "@/components/wallet/WalletSuccessScreen";
import {
  AlgoBotFace,
  AlgoCard,
  AlgoLinkRow,
  AlgoPageShell,
  AlgoStatusChip,
  ALGO_BTN,
  ALGO_INPUT,
  ALGO_LABEL,
} from "@/components/algo/AlgoHud";
import { ALGO } from "@/lib/algoCopy";
import {
  FREQ_LABELS,
  FREQ_UPPER,
  buildQuickAmounts,
  earnPerPeriod,
  fmtCurrency,
  getEstimatePeriods,
} from "@/lib/fdUi";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

export default function FDPlanDetailPage() {
  const router = useRouter();
  const params = useParams();
  const planId = Number(params?.id);
  const appType = useAppType();

  const [plan, setPlan] = useState(null);
  const [mainBalance, setMainBalance] = useState(0);
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(null);

  const fetchData = useCallback(() => {
    const t = token();
    setLoading(true);
    Promise.all([
      fetch(`${API_BASE}/api/fd-plans`).then((r) => safeJson(r, { plans: [] })),
      t ? fetch(`${API_BASE}/api/user/me`, { headers: { Authorization: `Bearer ${t}` } }).then((r) => safeJson(r, {})) : Promise.resolve({}),
    ])
      .then(([planRes, meRes]) => {
        const found = (planRes.plans || []).find((p) => Number(p.id) === planId);
        setPlan(found || null);
        setMainBalance(Number(meRes?.user?.main_wallet_balance) || 0);
      })
      .catch(() => setPlan(null))
      .finally(() => setLoading(false));
  }, [planId]);

  useEffect(() => {
    if (appType === "paper") router.replace("/dashboard/wallet");
  }, [appType, router]);

  useEffect(() => {
    if (!Number.isFinite(planId) || planId <= 0) {
      router.replace("/dashboard/fixed-deposits");
      return;
    }
    fetchData();
  }, [planId, fetchData, router]);

  const minInv = Number(plan?.minInvestment) || 0;
  const maxInv = Number(plan?.maxInvestment) || 0;
  const returnPct = Number(plan?.returnPercentage) || 0;
  const freq = (plan?.returnFrequency || "monthly").toLowerCase();
  const freqLabel = FREQ_LABELS[freq] || "Monthly";
  const { in1Month, in1Year } = getEstimatePeriods(freq);
  const amountNum = Number(amount);
  const validAmount = Number.isFinite(amountNum) && amountNum >= minInv && amountNum <= maxInv;
  const hasBalance = mainBalance >= minInv;
  const quickAmounts = useMemo(
    () => (plan ? buildQuickAmounts(minInv, maxInv, mainBalance) : []),
    [plan, minInv, maxInv, mainBalance]
  );

  const handleInvest = async () => {
    if (!token()) {
      setError("Please login to deploy a strategy");
      return;
    }
    if (!validAmount) {
      setError(`Amount must be between ${fmtCurrency(minInv)} and ${fmtCurrency(maxInv)}`);
      return;
    }
    if (amountNum > mainBalance) {
      setError("Insufficient balance in main wallet");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/user/fd-invest`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ fdPlanId: plan.id, amount: amountNum }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        setError(data.error || "Deploy failed");
        return;
      }
      setSuccess({
        amount: amountNum,
        planName: plan.name,
        investmentId: data.investment?.id,
      });
    } catch {
      setError("Network error");
    } finally {
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <div className="algo-hud min-h-full pb-[var(--mobile-bottom-nav-offset)] lg:pb-8">
        <WalletSuccessScreen
          kind="deposit"
          title={ALGO.successTitle}
          subtitle={`${success.planName} is now live.`}
          detail={fmtCurrency(success.amount)}
          extra={ALGO.successExtra}
          onDone={() => router.push(success.investmentId ? `/dashboard/my-fds/${success.investmentId}` : "/dashboard/my-fds")}
        />
      </div>
    );
  }

  if (loading) {
    return (
      <AlgoPageShell>
        <FeatureLoader label={ALGO.loadingPlan} />
      </AlgoPageShell>
    );
  }

  if (!plan) {
    return (
      <AlgoPageShell>
        <div className="px-4 py-10 text-center">
          <p className="text-sm text-zinc-500 dark:text-muted-foreground">{ALGO.planMissing}</p>
          <Link href="/dashboard/fixed-deposits" className={`${ALGO_BTN} mt-4`}>
            {ALGO.backToPlans}
          </Link>
        </div>
      </AlgoPageShell>
    );
  }

  const estAtMinMonth = earnPerPeriod(minInv, returnPct) * in1Month;
  const estAtMinYear = earnPerPeriod(minInv, returnPct) * in1Year;

  return (
    <AlgoPageShell>
      <div className="mx-auto max-w-lg lg:max-w-2xl">
        <div className="relative overflow-hidden">
          {plan.imageUrl ? (
            <img
              src={getImageUrl(plan.imageUrl)}
              alt={plan.name}
              className="h-44 w-full object-cover lg:h-52"
            />
          ) : (
            <div className="flex h-44 items-center justify-center bg-gradient-to-br from-primary to-primary lg:h-52">
              <AlgoBotFace className="size-16 text-white/50" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-zinc-950/90 via-zinc-950/35 to-transparent" />
          <Link
            href="/dashboard/fixed-deposits"
            className="absolute left-4 top-4 flex size-10 items-center justify-center rounded-xl border border-white/20 bg-black/40 text-white backdrop-blur-sm"
            aria-label="Back"
          >
            <ArrowLeft className="size-5" />
          </Link>
          <div className="absolute bottom-4 left-4 right-4">
            <AlgoStatusChip>{FREQ_UPPER[freq] || "MONTHLY"}</AlgoStatusChip>
            <h1 className="mt-2 text-2xl font-bold tracking-[-0.03em] text-white">{plan.name}</h1>
            <p className="text-sm text-white/75">Automated strategy · systematic yield</p>
          </div>
        </div>

        <div className="space-y-4 px-4 pt-4 lg:px-0">
          <div className="grid grid-cols-2 gap-3">
            <AlgoCard padding="p-4" className="bg-primary/5 ring-1 ring-primary/10">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-primary">Yield rate</p>
              <p className="mt-1 text-3xl font-bold tracking-[-0.03em] text-primary">{returnPct.toFixed(2)}%</p>
              <p className="text-xs text-zinc-500 dark:text-muted-foreground">per {freqLabel.toLowerCase()}</p>
            </AlgoCard>
            <AlgoCard padding="p-4">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-muted-foreground">Your capital</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-zinc-900 dark:text-foreground">{fmtCurrency(mainBalance)}</p>
              <p className="text-xs text-zinc-500 dark:text-muted-foreground">Main wallet</p>
            </AlgoCard>
          </div>

          <AlgoCard padding="p-4">
            <div className="flex items-center gap-2 text-zinc-500 dark:text-muted-foreground">
              <Wallet className="size-4" />
              <p className="text-[10px] font-semibold uppercase tracking-wide">Deployment range</p>
            </div>
            <p className="mt-2 text-lg font-bold text-zinc-900 dark:text-foreground">
              {fmtCurrency(minInv)} – {fmtCurrency(maxInv)}
            </p>
          </AlgoCard>

          <div className="grid grid-cols-2 gap-3">
            <AlgoCard padding="p-3">
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <TrendingUp className="size-3.5" />
                <span className="text-[10px] font-semibold uppercase tracking-wide">1 month est.</span>
              </div>
              <p className="mt-1.5 text-base font-bold text-emerald-600 dark:text-emerald-400">{fmtCurrency(estAtMinMonth)}</p>
              <p className="text-[10px] text-zinc-400">at min. capital</p>
            </AlgoCard>
            <AlgoCard padding="p-3">
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <Sparkles className="size-3.5" />
                <span className="text-[10px] font-semibold uppercase tracking-wide">1 year est.</span>
              </div>
              <p className="mt-1.5 text-base font-bold text-emerald-600 dark:text-emerald-400">{fmtCurrency(estAtMinYear)}</p>
              <p className="text-[10px] text-zinc-400">at min. capital</p>
            </AlgoCard>
          </div>

          <AlgoCard padding="p-4">
            <div className="mb-3 flex items-center gap-2">
              <Shield className="size-4 text-primary" />
              <p className="text-sm font-bold text-zinc-900 dark:text-foreground">How it works</p>
            </div>
            <ul className="space-y-2 text-sm text-zinc-600 dark:text-muted-foreground">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                Fixed {returnPct.toFixed(2)}% yield credited {freqLabel.toLowerCase()}
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                Payouts land directly in your main wallet
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                Stop anytime — capital returned to wallet
              </li>
            </ul>
          </AlgoCard>

          {hasBalance ? (
            <AlgoCard padding="p-4">
              <label className={ALGO_LABEL}>Deploy capital (₹)</label>
              <input
                type="number"
                min={minInv}
                max={maxInv}
                step="100"
                placeholder={`${minInv} – ${maxInv}`}
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setError("");
                }}
                className={ALGO_INPUT}
              />
              {quickAmounts.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {quickAmounts.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => {
                        setAmount(String(q));
                        setError("");
                      }}
                      className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                        Number(amount) === q
                          ? "bg-primary text-white"
                          : "border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-border dark:bg-zinc-900 dark:text-foreground dark:hover:bg-zinc-800"
                      }`}
                    >
                      ₹{q.toLocaleString("en-IN")}
                    </button>
                  ))}
                </div>
              ) : null}
              {validAmount ? (
                <div className="mt-3 rounded-xl bg-emerald-500/10 px-3 py-2.5 ring-1 ring-emerald-500/20">
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    Strategy will credit{" "}
                    <strong>{fmtCurrency(earnPerPeriod(amountNum, returnPct))}</strong> per{" "}
                    {freqLabel.toLowerCase()}
                  </p>
                </div>
              ) : null}
              {error ? <div className="mt-3"><FeatureAlert>{error}</FeatureAlert></div> : null}
            </AlgoCard>
          ) : (
            <AlgoCard padding="p-4" className="border-amber-300 dark:border-amber-800">
              <div className="flex items-start gap-3">
                <AlertTriangle className="size-5 shrink-0 text-amber-500" />
                <div>
                  <p className="font-semibold text-amber-800 dark:text-amber-200">Insufficient capital</p>
                  <p className="mt-1 text-sm text-amber-700/80 dark:text-amber-100/70">
                    You need at least {fmtCurrency(minInv)} in your main wallet to deploy this strategy.
                  </p>
                  <Link href="/dashboard/wallet/deposit" className={`${ALGO_BTN} mt-3`}>
                    Add funds
                  </Link>
                </div>
              </div>
            </AlgoCard>
          )}

          <AlgoLinkRow href="/dashboard/my-fds">
            <span>{ALGO.myBotsLink}</span>
            <ChevronRight className="size-4 text-zinc-400" />
          </AlgoLinkRow>
        </div>
      </div>

      {hasBalance ? (
        <div className="fixed inset-x-0 bottom-[var(--mobile-bottom-nav-offset)] z-20 border-t border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur-md dark:border-border dark:bg-card/95 lg:static lg:mx-auto lg:mt-6 lg:max-w-lg lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
          <button
            type="button"
            onClick={handleInvest}
            disabled={submitting || !validAmount || amountNum > mainBalance}
            className={ALGO_BTN}
          >
            {submitting ? <Loader2 className="size-5 animate-spin" /> : <Cpu className="size-4" />}
            {submitting ? ALGO.deploying : validAmount ? ALGO.deployAmount(fmtCurrency(amountNum)) : ALGO.enterAmount}
          </button>
        </div>
      ) : null}
    </AlgoPageShell>
  );
}

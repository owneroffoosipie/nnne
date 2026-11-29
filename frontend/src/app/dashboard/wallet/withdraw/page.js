"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { readCachedUser } from "@/lib/cachedUser";
import { useAppSettings, useAppType } from "@/context/AppSettingsContext";
import { BTN_PRIMARY, INPUT_CLASS, fmt } from "@/lib/walletUi";
import { unlockWalletSuccessAudio } from "@/lib/walletSuccessSound";
import AmountKeypad from "@/components/wallet/AmountKeypad";
import WalletFlowShell from "@/components/wallet/WalletFlowShell";
import WalletSuccessScreen from "@/components/wallet/WalletSuccessScreen";

const API_BASE = "";

export default function WalletWithdrawPage() {
  const router = useRouter();
  const appType = useAppType();
  const {
    min_withdraw_amount,
    withdraw_timing_enabled,
    withdraw_allowed_start,
    withdraw_allowed_end,
  } = useAppSettings();
  const minWithdraw = Math.max(0, Number(min_withdraw_amount) || 0);
  const withdrawWindowOn = String(withdraw_timing_enabled) === "1" || withdraw_timing_enabled === true;
  const withdrawWindowLabel =
    withdrawWindowOn && withdraw_allowed_start && withdraw_allowed_end
      ? `${withdraw_allowed_start} – ${withdraw_allowed_end} IST`
      : null;
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";

  const [user, setUser] = useState(() => readCachedUser());
  const [loading, setLoading] = useState(() => !readCachedUser());
  const [step, setStep] = useState(1);
  const [amount, setAmount] = useState("");
  const [upi, setUpi] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(null);

  const isPaper = appType === "paper" || user?.paper_mode;
  const canWithdraw = user?.enableWithdrawals !== 0 && user?.enableWithdrawals !== false;

  const marginUsed = Number(user?.margin_used ?? user?.used_margin) || 0;
  const unrealizedPnl = Number(user?.unrealized_pnl) || 0;
  const equity = user?.equity != null
    ? Number(user.equity)
    : Number(user?.main_wallet_balance || 0) + unrealizedPnl;
  const freeMargin = user?.free_margin != null
    ? Number(user.free_margin)
    : user?.margin_available != null
      ? Number(user.margin_available)
      : Math.max(0, equity - marginUsed);

  const load = useCallback(() => {
    if (!token) return Promise.resolve();
    return fetch(`${API_BASE}/api/user/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => safeJson(r, { user: null }))
      .then((me) => {
        if (me.user) setUser(me.user);
      });
  }, [token]);

  useEffect(() => {
    if (!token) {
      router.replace("/login");
      return;
    }
    const hasCache = !!readCachedUser();
    if (!hasCache) setLoading(true);
    load()
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [token, load, router]);

  useEffect(() => {
    if (!loading && (isPaper || (user && !canWithdraw))) {
      router.replace("/dashboard/wallet");
    }
  }, [loading, isPaper, user, canWithdraw, router]);

  const validateAmount = () => {
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError("Enter a valid amount");
      return false;
    }
    if (minWithdraw > 0 && amt < minWithdraw) {
      setError(`Minimum withdrawal is ₹${minWithdraw.toLocaleString("en-IN")}`);
      return false;
    }
    if (amt > freeMargin) {
      setError("Insufficient available balance (funds may be used in open positions)");
      return false;
    }
    setError("");
    return true;
  };

  const handleContinueFromAmount = () => {
    unlockWalletSuccessAudio();
    if (!validateAmount()) return;
    setStep(2);
  };

  const handleWithdraw = async () => {
    const amt = Number(amount);
    const upiId = String(upi || "").trim();
    const accountName = String(name || "").trim();
    if (!token || !validateAmount()) return;
    if (!upiId) {
      setError("UPI ID is required");
      return;
    }
    if (!accountName) {
      setError("Account name is required");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/user/withdrawal-request`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ amount: amt, upiId, accountName }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        setError(data.error || "Failed to create withdrawal request");
        return;
      }
      setSuccess(data.withdrawalRequest);
    } catch {
      setError("Network error");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center bg-[var(--dash-bg)] dark:bg-background">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  if (success) {
    return (
      <div className="min-h-full bg-[var(--dash-bg)] dark:bg-background">
        <WalletSuccessScreen
          kind="withdraw"
          title="Withdrawal submitted!"
          subtitle={`Reference: ${success.reference}`}
          detail="Amount will be sent to your UPI after approval. Track status on the wallet page."
        />
      </div>
    );
  }

  const minHint = [
    minWithdraw > 0 ? `Minimum: ₹${minWithdraw.toLocaleString("en-IN")}` : null,
    `Free margin: ₹${fmt(freeMargin)}`,
    withdrawWindowLabel ? `Window: ${withdrawWindowLabel}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const footer =
    step === 1 ? (
      <button
        type="button"
        onClick={handleContinueFromAmount}
        disabled={!amount || Number(amount) <= 0}
        className={BTN_PRIMARY}
      >
        Continue
      </button>
    ) : (
      <button
        type="button"
        onClick={handleWithdraw}
        disabled={submitting || !upi.trim() || !name.trim()}
        className={`${BTN_PRIMARY} flex items-center justify-center gap-2`}
      >
        {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
        {submitting ? "Submitting…" : "Submit request"}
      </button>
    );

  return (
    <WalletFlowShell title="Withdraw" step={step} totalSteps={2} footer={footer} compact={step === 1}>
      {step === 1 ? (
        <>
          <p className="mb-2 text-xs text-zinc-500 sm:mb-4 [@media(max-height:720px)]:mb-1.5">
            Withdraw from main wallet to your UPI.
          </p>
          <AmountKeypad
            value={amount}
            onChange={(v) => {
              setAmount(v);
              setError("");
            }}
            label="Withdrawal amount"
            minHint={minHint}
          />
          {error ? <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600 sm:mt-4">{error}</p> : null}
        </>
      ) : null}

      {step === 2 ? (
        <>
          <div className="mb-4 flex items-center justify-between">
            <button type="button" onClick={() => setStep(1)} className="text-sm font-medium text-primary">
              ← Change amount
            </button>
            <p className="text-lg font-bold tabular-nums">₹{fmt(amount)}</p>
          </div>
          <div className="mb-4">
            <label className="mb-1 block text-xs font-medium text-zinc-600">
              UPI ID <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              placeholder="yourname@upi"
              value={upi}
              onChange={(e) => {
                setUpi(e.target.value);
                setError("");
              }}
              className={INPUT_CLASS}
              autoComplete="off"
            />
          </div>
          <div className="mb-2">
            <label className="mb-1 block text-xs font-medium text-zinc-600">
              Account name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              placeholder="Name as per UPI / bank"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError("");
              }}
              className={INPUT_CLASS}
              autoComplete="name"
            />
          </div>
          {error ? <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p> : null}
        </>
      ) : null}
    </WalletFlowShell>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, Upload } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { readCachedUser } from "@/lib/cachedUser";
import { useAppSettings, useAppType } from "@/context/AppSettingsContext";
import { getImageUrl } from "@/lib/imageUrl";
import {
  BTN_PRIMARY,
  INPUT_CLASS,
  fmt,
  fmtUsdt,
  resolveDepositMethods,
} from "@/lib/walletUi";
import { unlockWalletSuccessAudio } from "@/lib/walletSuccessSound";
import AmountKeypad from "@/components/wallet/AmountKeypad";
import WalletFlowShell from "@/components/wallet/WalletFlowShell";
import WalletSuccessScreen from "@/components/wallet/WalletSuccessScreen";

const API_BASE = "";

export default function WalletDepositPage() {
  const router = useRouter();
  const appType = useAppType();
  const { min_deposit_amount } = useAppSettings();
  const minDeposit = Math.max(0, Number(min_deposit_amount) || 0);
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";

  const [user, setUser] = useState(() => readCachedUser());
  const [paymentDetails, setPaymentDetails] = useState(null);
  // Skip full-page spinner when we already have a cached user (feels instant).
  const [loading, setLoading] = useState(() => !readCachedUser());
  const [step, setStep] = useState(1);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(null);

  const [paymentMethod, setPaymentMethod] = useState("upi");
  const [selectedUpiId, setSelectedUpiId] = useState("");
  const [selectedBankId, setSelectedBankId] = useState("");
  const [paymentRef, setPaymentRef] = useState("");
  const [screenshotUrl, setScreenshotUrl] = useState("");
  const [screenshotUploading, setScreenshotUploading] = useState(false);
  const [copiedField, setCopiedField] = useState(null);

  const isPaper = appType === "paper" || user?.paper_mode;
  const canDeposit = user?.enableDeposits !== 0 && user?.enableDeposits !== false;
  const totalSteps = isPaper ? 1 : 3;

  const depositMethods = useMemo(() => resolveDepositMethods(paymentDetails), [paymentDetails]);
  const { upiAccounts, bankAccounts, usdt: usdtConfig } = depositMethods;
  const selectedUpi = upiAccounts.find((a) => a.id === selectedUpiId) || upiAccounts[0] || null;
  const selectedBank = bankAccounts.find((a) => a.id === selectedBankId) || bankAccounts[0] || null;
  const inrAmountNum = Number(amount);
  const usdtRequired =
    paymentMethod === "usdt" && usdtConfig?.exchangeRate > 0 && inrAmountNum > 0
      ? inrAmountNum / Number(usdtConfig.exchangeRate)
      : null;

  const load = useCallback(() => {
    if (!token) return Promise.resolve();
    return Promise.all([
      fetch(`${API_BASE}/api/user/me`, { headers: { Authorization: `Bearer ${token}` } }).then((r) =>
        safeJson(r, { user: null })
      ),
      fetch(`${API_BASE}/api/user/payment-details`, { headers: { Authorization: `Bearer ${token}` } }).then((r) =>
        safeJson(r, {})
      ),
    ]).then(([me, pd]) => {
      if (me.user) setUser(me.user);
      setPaymentDetails(pd);
      const methods = resolveDepositMethods(pd);
      const defaultMethod = methods.upiAccounts.length
        ? "upi"
        : methods.bankAccounts.length
          ? "bank"
          : methods.usdt
            ? "usdt"
            : "upi";
      setPaymentMethod(defaultMethod);
      setSelectedUpiId(methods.upiAccounts[0]?.id || "");
      setSelectedBankId(methods.bankAccounts[0]?.id || "");
    });
  }, [token]);

  useEffect(() => {
    if (!token) {
      router.replace("/login");
      return;
    }
    if (!readCachedUser()) setLoading(true);
    load()
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [token, load, router]);

  useEffect(() => {
    if (!loading && user && !isPaper && !canDeposit) {
      router.replace("/dashboard/wallet");
    }
  }, [loading, user, isPaper, canDeposit, router]);

  const copyToClipboard = async (text, field) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      /* ignore */
    }
  };

  const validateAmount = () => {
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError("Enter a valid amount");
      return false;
    }
    if (minDeposit > 0 && amt < minDeposit) {
      setError(`Minimum deposit is ₹${minDeposit.toLocaleString("en-IN")}`);
      return false;
    }
    setError("");
    return true;
  };

  const handleContinueFromAmount = async () => {
    unlockWalletSuccessAudio();
    if (!validateAmount()) return;
    if (isPaper) {
      await submitDeposit();
      return;
    }
    setStep(2);
  };

  const submitDeposit = async () => {
    const amt = Number(amount);
    if (!token || !validateAmount()) return;
    setSubmitting(true);
    setError("");
    try {
      if (isPaper) {
        const res = await fetch(`${API_BASE}/api/user/paper/add-balance`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ amount: amt }),
        });
        const data = await safeJson(res, {});
        if (!res.ok) {
          setError(data.error || "Failed to add balance");
          return;
        }
        setSuccess({
          instant: true,
          amount: amt,
          main_wallet_balance: data.main_wallet_balance,
        });
        return;
      }
      if (!paymentRef?.trim()) {
        setError(paymentMethod === "usdt" ? "Transaction hash / TxID is required" : "UTI / Transaction ID is required");
        return;
      }
      const res = await fetch(`${API_BASE}/api/user/deposit-request`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          amount: amt,
          paymentReference: paymentRef.trim(),
          screenshotUrl: screenshotUrl || undefined,
          paymentMethod,
          paymentAccountId:
            paymentMethod === "upi"
              ? selectedUpi?.id
              : paymentMethod === "bank"
                ? selectedBank?.id
                : "usdt",
        }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        setError(data.error || "Failed to create deposit request");
        return;
      }
      setSuccess(data.depositRequest);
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
          kind="deposit"
          title={success.instant ? "Balance added!" : "Deposit submitted!"}
          subtitle={
            success.instant
              ? `+₹${fmt(success.amount)} credited instantly`
              : `Reference: ${success.reference}`
          }
          detail={
            success.instant
              ? `New balance: ₹${fmt(success.main_wallet_balance ?? user?.main_wallet_balance)}`
              : "Your request will be verified shortly. Amount will be credited after approval."
          }
        />
      </div>
    );
  }

  const minHint =
    minDeposit > 0 ? `Minimum deposit: ₹${minDeposit.toLocaleString("en-IN")}` : "Tap digits to enter amount";

  const footer =
    step === 1 ? (
      <button
        type="button"
        onClick={handleContinueFromAmount}
        disabled={submitting || !amount || Number(amount) <= 0}
        className={`${BTN_PRIMARY} flex items-center justify-center gap-2`}
      >
        {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
        {isPaper ? (submitting ? "Adding…" : "Add balance instantly") : "Continue"}
      </button>
    ) : step === 2 ? (
      <button
        type="button"
        onClick={() => {
          if (paymentMethod === "upi" && !selectedUpi) {
            setError("Select a UPI account");
            return;
          }
          if (paymentMethod === "bank" && !selectedBank) {
            setError("Select a bank account");
            return;
          }
          setError("");
          setStep(3);
        }}
        className={BTN_PRIMARY}
      >
        I have paid — continue
      </button>
    ) : (
      <button
        type="button"
        onClick={submitDeposit}
        disabled={submitting || !paymentRef?.trim()}
        className={`${BTN_PRIMARY} flex items-center justify-center gap-2`}
      >
        {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
        {submitting ? "Submitting…" : "Submit request"}
      </button>
    );

  return (
    <WalletFlowShell
      title={isPaper ? "Add balance" : "Add money"}
      step={step}
      totalSteps={totalSteps}
      footer={footer}
      compact={step === 1}
    >
      {step === 1 ? (
        <>
          {isPaper ? (
            <p className="mb-2 rounded-xl border border-amber-100 bg-amber-50 px-3 py-2 text-xs text-amber-800 sm:mb-4 [@media(max-height:720px)]:mb-1.5 [@media(max-height:720px)]:py-1.5">
              Virtual balance only — credited instantly, no payment required.
            </p>
          ) : null}
          <AmountKeypad
            value={amount}
            onChange={(v) => {
              setAmount(v);
              setError("");
            }}
            label="Deposit amount"
            minHint={minHint}
          />
          {error ? <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p> : null}
        </>
      ) : null}

      {step === 2 ? (
        <>
          <div className="mb-4 flex items-center justify-between">
            <button type="button" onClick={() => setStep(1)} className="text-sm font-medium text-primary">
              ← Change amount
            </button>
            <p className="text-lg font-bold tabular-nums text-zinc-900">₹{fmt(amount)}</p>
          </div>

          {upiAccounts.length === 0 && bankAccounts.length === 0 && !usdtConfig ? (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Payment details are not configured. Contact support to add money.
            </p>
          ) : (
            <>
              {paymentDetails?.paymentSource === "distributor" && paymentDetails?.brokerQr?.name ? (
                <p className="mb-3 rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-2 text-xs text-indigo-800">
                  Paying via your broker&apos;s authorized QR
                  {paymentDetails.brokerQr.label ? ` (${paymentDetails.brokerQr.label})` : ""}.
                </p>
              ) : null}
              {[upiAccounts.length > 0, bankAccounts.length > 0, !!usdtConfig].filter(Boolean).length > 1 ? (
                <div className="mb-3 flex rounded-xl border border-zinc-200 bg-zinc-50 p-1">
                  {upiAccounts.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setPaymentMethod("upi")}
                      className={`flex-1 rounded-lg py-2 text-sm font-medium ${
                        paymentMethod === "upi" ? "bg-white text-primary shadow-sm" : "text-zinc-600"
                      }`}
                    >
                      UPI
                    </button>
                  ) : null}
                  {bankAccounts.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setPaymentMethod("bank")}
                      className={`flex-1 rounded-lg py-2 text-sm font-medium ${
                        paymentMethod === "bank" ? "bg-white text-primary shadow-sm" : "text-zinc-600"
                      }`}
                    >
                      Bank
                    </button>
                  ) : null}
                  {usdtConfig ? (
                    <button
                      type="button"
                      onClick={() => setPaymentMethod("usdt")}
                      className={`flex-1 rounded-lg py-2 text-sm font-medium ${
                        paymentMethod === "usdt" ? "bg-white text-primary shadow-sm" : "text-zinc-600"
                      }`}
                    >
                      USDT
                    </button>
                  ) : null}
                </div>
              ) : null}

              <div className="space-y-3 rounded-xl bg-[var(--dash-bg)] p-3 dark:bg-zinc-800/50">
                {paymentMethod === "upi" && selectedUpi ? (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[10px] text-zinc-500">UPI ID</p>
                        <p className="font-mono text-sm font-semibold">{selectedUpi.upiId}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(selectedUpi.upiId, "upi")}
                        className="flex size-9 items-center justify-center rounded-xl bg-white ring-1 ring-zinc-200"
                      >
                        {copiedField === "upi" ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}
                      </button>
                    </div>
                    {selectedUpi.qrUrl ? (
                      <div className="flex flex-col items-center gap-2 pt-2">
                        <img
                          src={getImageUrl(selectedUpi.qrUrl)}
                          alt="UPI QR"
                          className="size-48 rounded-xl border border-zinc-200 bg-white object-contain p-2"
                        />
                        <span className="text-xs text-zinc-500">Scan to pay ₹{fmt(amount)}</span>
                      </div>
                    ) : null}
                  </>
                ) : null}

                {paymentMethod === "bank" && selectedBank ? (
                  <div className="space-y-2 text-xs">
                    {selectedBank.accountName ? <p><span className="text-zinc-500">Name:</span> {selectedBank.accountName}</p> : null}
                    {selectedBank.accountNumber ? (
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-mono font-semibold">{selectedBank.accountNumber}</p>
                        <button type="button" onClick={() => copyToClipboard(selectedBank.accountNumber, "bank")} className="flex size-9 items-center justify-center rounded-xl bg-white ring-1 ring-zinc-200">
                          {copiedField === "bank" ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}
                        </button>
                      </div>
                    ) : null}
                    {selectedBank.ifsc ? <p><span className="text-zinc-500">IFSC:</span> {selectedBank.ifsc}</p> : null}
                    <p className="text-amber-700">Transfer exactly ₹{fmt(amount)}</p>
                  </div>
                ) : null}

                {paymentMethod === "usdt" && usdtConfig ? (
                  <div className="space-y-2 text-xs">
                    <p className="font-semibold">{usdtConfig.label} ({usdtConfig.network})</p>
                    <p className="break-all font-mono">{usdtConfig.walletAddress}</p>
                    {usdtRequired != null ? (
                      <p className="rounded-lg bg-emerald-50 px-3 py-2 font-semibold text-emerald-800">
                        Send {fmtUsdt(usdtRequired)} USDT
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </>
          )}
          {error ? <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p> : null}
        </>
      ) : null}

      {step === 3 ? (
        <>
          <div className="mb-4 flex items-center justify-between">
            <button type="button" onClick={() => setStep(2)} className="text-sm font-medium text-primary">
              ← Back
            </button>
            <p className="text-lg font-bold tabular-nums">₹{fmt(amount)}</p>
          </div>
          <p className="mb-4 text-sm text-zinc-600">
            {paymentMethod === "usdt"
              ? "Enter transaction hash and upload payment proof."
              : "Enter UTI / transaction ID and upload payment screenshot."}
          </p>
          <div className="mb-4">
            <label className="mb-1 block text-xs font-medium text-zinc-600">
              {paymentMethod === "usdt" ? "Transaction hash / TxID" : "UTI / Transaction ID"}{" "}
              <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={paymentRef}
              onChange={(e) => {
                setPaymentRef(e.target.value);
                setError("");
              }}
              className={INPUT_CLASS}
              placeholder={paymentMethod === "usdt" ? "On-chain hash" : "Payment reference"}
            />
          </div>
          <div className="mb-2">
            <label className="mb-1 block text-xs font-medium text-zinc-600">Payment screenshot</label>
            <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50 p-4">
              <input
                type="file"
                accept="image/*"
                className="hidden"
                id="deposit-screenshot"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file || !token) return;
                  setScreenshotUploading(true);
                  try {
                    const fd = new FormData();
                    fd.append("file", file);
                    const res = await fetch(`${API_BASE}/api/user/upload/deposit-screenshot`, {
                      method: "POST",
                      headers: { Authorization: `Bearer ${token}` },
                      body: fd,
                    });
                    const data = await safeJson(res, {});
                    if (res.ok && data.url) setScreenshotUrl(data.url);
                  } catch {
                    /* ignore */
                  }
                  setScreenshotUploading(false);
                  e.target.value = "";
                }}
              />
              <label htmlFor="deposit-screenshot" className="flex cursor-pointer flex-col items-center gap-2 text-center">
                {screenshotUrl ? (
                  <>
                    <img src={screenshotUrl} alt="Screenshot" className="max-h-24 rounded-lg border object-cover" />
                    <span className="text-xs font-medium text-emerald-600">Photo uploaded</span>
                  </>
                ) : (
                  <>
                    <Upload className="size-8 text-zinc-400" />
                    <span className="text-xs text-zinc-600">
                      {screenshotUploading ? "Uploading…" : "Tap to upload screenshot"}
                    </span>
                  </>
                )}
              </label>
            </div>
          </div>
          {error ? <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p> : null}
        </>
      ) : null}
    </WalletFlowShell>
  );
}

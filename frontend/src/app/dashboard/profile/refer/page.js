"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { ArrowRightLeft, Check, Copy, Gift, IndianRupee, Loader2, Share2, Users } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { useAppSettings } from "@/context/AppSettingsContext";
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  FeatureAlert,
  FeatureCard,
  FeatureHeroCard,
  FeatureListCard,
  FeatureListRow,
  FeatureLoader,
  FeaturePageBody,
  FeaturePageShell,
  FeatureSectionTitle,
  FeatureStatCard,
  INPUT_CLASS,
  TradePageHeader,
} from "@/components/FeaturePageUi";

const API_BASE = "";

function fmt(n) {
  const num = Number(n);
  return Number.isFinite(num)
    ? num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : "0.00";
}

export default function ReferEarnPage() {
  const settings = useAppSettings();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [transferAmount, setTransferAmount] = useState("");
  const [transferring, setTransferring] = useState(false);
  const [transferMsg, setTransferMsg] = useState("");

  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";

  const load = useCallback(() => {
    if (!token) return;
    setLoading(true);
    fetch(`${API_BASE}/api/user/referral`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => safeJson(r, {}))
      .then((d) => {
        if (d.error) {
          setError(d.error);
          return;
        }
        setData(d);
        setError("");
      })
      .catch(() => setError("Failed to load referral data"))
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const ownCode = data?.ownReferCode || "";
  const shareUrl =
    typeof window !== "undefined" && ownCode
      ? `${window.location.origin}/signup?ref=${encodeURIComponent(ownCode)}`
      : "";

  const commissionPercent = data?.commissionPercent ?? (Number(settings?.refer_commission_percent) || 0);
  const commissionCap = data?.commissionCap ?? (Number(settings?.refer_commission_cap) || 0);

  const markCopied = () => {
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const copyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      markCopied();
    } catch {
      setError("Could not copy link");
    }
  };

  const copyCode = async () => {
    if (!ownCode) return;
    try {
      await navigator.clipboard.writeText(ownCode);
      markCopied();
    } catch {
      setError("Could not copy code");
    }
  };

  const handleTransfer = async () => {
    const amt = Number(transferAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setTransferMsg("Enter a valid amount");
      return;
    }
    setTransferring(true);
    setTransferMsg("");
    try {
      const res = await fetch(`${API_BASE}/api/user/referral-transfer`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ amount: amt }),
      });
      const d = await safeJson(res, {});
      if (!res.ok) throw new Error(d.error || "Transfer failed");
      setTransferAmount("");
      setTransferMsg(
        d.transfer?.status === "pending"
          ? `Request ${d.transfer.reference} submitted — awaiting admin approval.`
          : `₹${fmt(amt)} moved to main wallet.`
      );
      load();
    } catch (err) {
      setTransferMsg(err.message || "Transfer failed");
    } finally {
      setTransferring(false);
    }
  };

  return (
    <FeaturePageShell>
      <TradePageHeader
        title="Refer & Earn"
        subtitle="Invite friends and earn on their first deposit"
        backHref="/dashboard/profile"
      />
      <FeaturePageBody>
        {loading ? (
          <FeatureLoader label="Loading referral data…" />
        ) : null}

        {error && !loading ? <FeatureAlert>{error}</FeatureAlert> : null}

        {!loading && data ? (
          <>
            <FeatureHeroCard>
              <div className="flex items-start gap-3">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
                  <Gift className="size-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold">How it works</p>
                  <p className="mt-1 text-xs leading-relaxed text-white/80">
                    Share your code. When a friend signs up and their first deposit is approved, you earn{" "}
                    <strong className="text-white">{commissionPercent}%</strong>
                    {commissionCap > 0 ? ` (up to ₹${fmt(commissionCap)})` : ""} in your referral wallet.
                    {data.requiresApproval
                      ? " Transfers to main wallet require admin approval."
                      : " Move earnings to main wallet anytime."}
                  </p>
                </div>
              </div>
            </FeatureHeroCard>

            <FeatureCard>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#8E95A1]">Your referral code</p>
              <div className="mt-2 flex items-center gap-2">
                <code className="flex-1 rounded-xl bg-zinc-50 px-3 py-3 text-center text-lg font-bold tracking-[0.2em] text-zinc-900 dark:bg-zinc-800 dark:text-zinc-50">
                  {ownCode || "—"}
                </code>
                <button
                  type="button"
                  onClick={copyCode}
                  className="flex size-11 items-center justify-center rounded-xl border border-zinc-200 text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                  aria-label="Copy code"
                >
                  {copied ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}
                </button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" onClick={copyLink} disabled={!shareUrl} className={BTN_PRIMARY}>
                  <Share2 className="size-4" />
                  {copied ? "Copied!" : "Copy link"}
                </button>
                <button type="button" onClick={copyCode} disabled={!ownCode} className={BTN_SECONDARY}>
                  Copy code
                </button>
              </div>
            </FeatureCard>

            <div className="grid grid-cols-2 gap-3">
              <FeatureStatCard label="Referrals" value={data.referralCount ?? 0} icon={Users} />
              <FeatureStatCard
                label="Total earned"
                value={`₹${fmt(data.totalEarnings)}`}
                icon={IndianRupee}
                tone="emerald"
              />
            </div>

            <FeatureCard className="bg-primary/[0.03] ring-primary/15">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-primary">Referral wallet</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
                    ₹{fmt(data.referralWalletBalance)}
                  </p>
                  {Number(data.pendingTransferAmount) > 0 ? (
                    <p className="mt-0.5 text-[11px] font-medium text-amber-700">
                      ₹{fmt(data.pendingTransferAmount)} pending approval
                    </p>
                  ) : null}
                </div>
                <ArrowRightLeft className="size-5 text-primary" />
              </div>
              <div className="mt-3 flex gap-2">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Amount"
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(e.target.value)}
                  className={`${INPUT_CLASS} flex-1`}
                />
                <button
                  type="button"
                  onClick={handleTransfer}
                  disabled={transferring || !(Number(data.referralWalletBalance) > 0)}
                  className={`${BTN_PRIMARY} w-auto shrink-0 px-4`}
                >
                  {transferring ? <Loader2 className="size-4 animate-spin" /> : null}
                  {data.requiresApproval ? "Request" : "Transfer"}
                </button>
              </div>
              {transferMsg ? <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-300">{transferMsg}</p> : null}
            </FeatureCard>

            {data.transfers?.length > 0 ? (
              <FeatureListCard title="Transfer requests">
                {data.transfers.map((t) => (
                  <FeatureListRow key={t.id}>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-50">
                        {t.reference} · ₹{fmt(t.amount)}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {t.createdAt ? new Date(t.createdAt).toLocaleString("en-IN") : ""}
                        {t.rejectionNote ? ` · ${t.rejectionNote}` : ""}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        t.status === "completed"
                          ? "bg-emerald-500/10 text-emerald-700"
                          : t.status === "rejected"
                            ? "bg-red-500/10 text-red-600"
                            : "bg-amber-500/10 text-amber-700"
                      }`}
                    >
                      {t.status}
                    </span>
                  </FeatureListRow>
                ))}
              </FeatureListCard>
            ) : null}

            {(data.referredByCode || data.distributorCode) && (
              <FeatureCard>
                {data.referredByCode ? (
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    You joined with code:{" "}
                    <strong className="text-zinc-900 dark:text-zinc-50">{data.referredByCode}</strong>
                  </p>
                ) : null}
                {data.distributorCode ? (
                  <p className={`text-sm text-zinc-600 dark:text-zinc-400 ${data.referredByCode ? "mt-1" : ""}`}>
                    Distributor code:{" "}
                    <strong className="text-zinc-900 dark:text-zinc-50">{data.distributorCode}</strong>
                  </p>
                ) : null}
              </FeatureCard>
            )}

            {data.earnings?.length > 0 ? (
              <div className="space-y-2">
                <FeatureSectionTitle>Earnings history</FeatureSectionTitle>
                <FeatureListCard>
                  {data.earnings.map((e) => (
                    <FeatureListRow key={e.id}>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-zinc-800 dark:text-zinc-100">
                          {e.referredUserName || "User"}
                        </p>
                        <p className="text-xs text-zinc-500">
                          Deposit ₹{fmt(e.depositAmount)} · {e.commissionPercent}%
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-bold text-emerald-600">+₹{fmt(e.commissionAmount)}</p>
                    </FeatureListRow>
                  ))}
                </FeatureListCard>
              </div>
            ) : null}

            {data.referredUsers?.length > 0 ? (
              <div className="space-y-2">
                <FeatureSectionTitle>People you referred</FeatureSectionTitle>
                <FeatureListCard>
                  {data.referredUsers.map((u) => (
                    <FeatureListRow key={u.id}>
                      <span className="text-sm text-zinc-800 dark:text-zinc-100">{u.name}</span>
                      <span className="text-xs text-zinc-400">
                        {u.createdAt ? new Date(u.createdAt).toLocaleDateString("en-IN") : ""}
                      </span>
                    </FeatureListRow>
                  ))}
                </FeatureListCard>
              </div>
            ) : null}
          </>
        ) : null}
      </FeaturePageBody>
    </FeaturePageShell>
  );
}

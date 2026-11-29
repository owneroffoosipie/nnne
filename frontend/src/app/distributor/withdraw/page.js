"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Wallet } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getDistributorToken } from "@/lib/panelSession";

const API_BASE = "";

function fmt(n) {
  const num = Number(n);
  return Number.isFinite(num)
    ? num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : "0.00";
}

function typeLabel(type) {
  if (type === "loss_share") return "Loss share";
  if (type === "brokerage_share" || type === "brokerage") return "Brokerage share";
  return type;
}

export default function DistributorWithdrawPage() {
  const token = () => getDistributorToken();
  const [walletBalance, setWalletBalance] = useState(0);
  const [lockedBrokerage, setLockedBrokerage] = useState(0);
  const [stats, setStats] = useState({});
  const [earningModel, setEarningModel] = useState("none");
  const [requests, setRequests] = useState([]);
  const [brokerageEarnings, setBrokerageEarnings] = useState([]);
  const [lossEarnings, setLossEarnings] = useState([]);
  const [tab, setTab] = useState("brokerage");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [amount, setAmount] = useState("");
  const [upiId, setUpiId] = useState("");
  const [accountName, setAccountName] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const headers = { Authorization: `Bearer ${token()}` };
      const [meRes, wrRes, brokRes, lossRes] = await Promise.all([
        fetch(`${API_BASE}/api/distributor/me`, { headers }),
        fetch(`${API_BASE}/api/distributor/withdrawal-requests`, { headers }),
        fetch(`${API_BASE}/api/distributor/earnings?category=brokerage&limit=50`, { headers }),
        fetch(`${API_BASE}/api/distributor/earnings?category=loss&limit=50`, { headers }),
      ]);
      const me = await safeJson(meRes, {});
      const wr = await safeJson(wrRes, {});
      const brok = await safeJson(brokRes, {});
      const loss = await safeJson(lossRes, {});
      if (!meRes.ok) throw new Error(me.error || "Failed to load");
      setWalletBalance(Number(me.distributor?.walletBalance ?? me.stats?.walletBalance) || 0);
      setLockedBrokerage(Number(me.distributor?.lockedBrokerageBalance ?? me.stats?.lockedBrokerageBalance) || 0);
      setStats(me.stats || {});
      setEarningModel(me.distributor?.brokerageMode || "none");
      setRequests(wr.withdrawalRequests || []);
      setBrokerageEarnings(brok.earnings || []);
      setLossEarnings(loss.earnings || []);
      if (me.distributor?.brokerageMode === "loss_share") setTab("loss");
    } catch (err) {
      setError(err.message || "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    setSuccess("");
    try {
      const res = await fetch(`${API_BASE}/api/distributor/withdrawal-request`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token()}`,
        },
        body: JSON.stringify({ amount: Number(amount), upiId, accountName }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Request failed");
      setSuccess(`Request ${data.withdrawalRequest?.reference} submitted. Awaiting admin approval.`);
      setAmount("");
      setUpiId("");
      setAccountName("");
      load();
    } catch (err) {
      setError(err.message || "Failed");
    } finally {
      setSubmitting(false);
    }
  };

  const activeEarnings = tab === "loss" ? lossEarnings : brokerageEarnings;

  return (
    <div>
      <div className="mb-6 flex items-center gap-3">
        <Link href="/distributor" className="flex size-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-50">
          <ArrowLeft className="size-4" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-zinc-900">Wallet</h1>
          <p className="text-sm text-zinc-500">Balance, earnings history, and withdrawals</p>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-zinc-200 bg-card p-5 flex items-center gap-4">
              <div className="flex size-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Wallet className="size-5" />
              </div>
              <div>
                <p className="text-xs font-medium uppercase text-zinc-400">Available balance</p>
                <p className="text-2xl font-bold text-zinc-900">₹{fmt(walletBalance)}</p>
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-card p-4 text-sm">
              <p className="text-xs font-semibold uppercase text-zinc-400">Locked brokerage</p>
              <p className="text-lg font-bold text-amber-700 mt-1">₹{fmt(lockedBrokerage)}</p>
              <p className="text-xs text-zinc-500">Accrued from trades; released by admin</p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-card p-4 text-sm">
              <p className="text-xs font-semibold uppercase text-zinc-400">Brokerage share released</p>
              <p className="text-lg font-bold text-zinc-900 mt-1">₹{fmt(stats.brokerageEarned)}</p>
              <p className="text-xs text-zinc-500">Lifetime credited to wallet</p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-card p-4 text-sm">
              <p className="text-xs font-semibold uppercase text-zinc-400">Loss share released</p>
              <p className="text-lg font-bold text-zinc-900 mt-1">₹{fmt(stats.lossShareEarned)}</p>
              <p className="text-xs text-zinc-500">Lifetime credited to wallet</p>
            </div>
          </div>

          {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
          {success && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{success}</div>}

          <form onSubmit={handleSubmit} className="mb-8 max-w-md space-y-3 rounded-xl border border-zinc-200 bg-card p-5">
            <p className="text-sm font-semibold text-zinc-900">Withdraw to UPI</p>
            <label className="block text-xs font-semibold uppercase text-zinc-500">
              Amount (₹)
              <input type="number" min="1" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-primary" />
            </label>
            <label className="block text-xs font-semibold uppercase text-zinc-500">
              UPI ID
              <input type="text" required value={upiId} onChange={(e) => setUpiId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-primary" />
            </label>
            <label className="block text-xs font-semibold uppercase text-zinc-500">
              Account name
              <input type="text" required value={accountName} onChange={(e) => setAccountName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-primary" />
            </label>
            <button type="submit" disabled={submitting || walletBalance <= 0}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary py-2.5 text-sm font-semibold text-white disabled:opacity-50">
              {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
              Submit withdrawal request
            </button>
            <p className="text-[11px] text-zinc-400">Amount is held from your wallet until admin approves or rejects.</p>
          </form>

          <div className="mb-8 rounded-xl border border-zinc-200 bg-card overflow-hidden">
            <div className="border-b border-zinc-100 px-4 py-3">
              <p className="text-sm font-semibold text-zinc-900 mb-2">Earnings history</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setTab("brokerage")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    tab === "brokerage" ? "bg-primary/10 text-primary" : "text-zinc-500 hover:bg-zinc-50"
                  }`}
                >
                  Brokerage share
                </button>
                <button
                  type="button"
                  onClick={() => setTab("loss")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    tab === "loss" ? "bg-primary/10 text-primary" : "text-zinc-500 hover:bg-zinc-50"
                  }`}
                >
                  Loss share
                </button>
              </div>
              {earningModel !== "none" && (
                <p className="text-[11px] text-zinc-400 mt-2">
                  Your active model: {earningModel === "loss_share" ? "Loss share" : earningModel === "share" ? "Brokerage share" : "Disabled"}
                </p>
              )}
            </div>
            {activeEarnings.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-zinc-500">
                No {tab === "loss" ? "loss share" : "brokerage share"} releases yet
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="border-b border-zinc-100 bg-zinc-50/80 text-zinc-600">
                      <th className="text-left px-4 py-2 font-semibold">Type</th>
                      <th className="text-right px-4 py-2 font-semibold">Amount</th>
                      <th className="text-left px-4 py-2 font-semibold">Note</th>
                      <th className="text-left px-4 py-2 font-semibold">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeEarnings.map((row) => (
                      <tr key={row.id} className="border-b border-zinc-50">
                        <td className="px-4 py-2.5">{typeLabel(row.type)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-medium text-emerald-700">+₹{fmt(row.amount)}</td>
                        <td className="px-4 py-2.5 text-xs text-zinc-500 max-w-[220px] truncate">{row.note || "—"}</td>
                        <td className="px-4 py-2.5 text-xs text-zinc-500">
                          {row.createdAt ? new Date(row.createdAt).toLocaleString("en-IN") : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-zinc-200 bg-card overflow-hidden">
            <p className="border-b border-zinc-100 px-4 py-3 text-sm font-semibold">Recent withdrawal requests</p>
            {requests.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-zinc-500">No withdrawal requests yet</p>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {requests.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="text-sm font-medium">{r.reference} · ₹{fmt(r.amount)}</p>
                      <p className="text-[11px] text-zinc-500">
                        {r.upiId} · {r.createdAt ? new Date(r.createdAt).toLocaleString("en-IN") : ""}
                      </p>
                    </div>
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      r.status === "completed" ? "bg-emerald-50 text-emerald-700"
                        : r.status === "rejected" ? "bg-red-50 text-red-600"
                        : "bg-amber-50 text-amber-700"
                    }`}>
                      {r.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}

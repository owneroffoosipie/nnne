"use client";

import { useEffect, useMemo, useState } from "react";
import { X, Loader2, Calculator, Send, CheckSquare, Square, ChevronDown, ChevronRight } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import ClientIdBadge from "@/components/ClientIdBadge";

const API_BASE = "";

function fmt(n) {
  const num = Number(n);
  return Number.isFinite(num)
    ? num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : "0.00";
}

function toLocalInputValue(value) {
  if (!value) return "";
  const d = new Date(String(value).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) {
    const s = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 16).replace(" ", "T");
    return "";
  }
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInputValue(value) {
  if (!value) return "";
  // datetime-local → MySQL-ish "YYYY-MM-DD HH:mm:00"
  return `${value.replace("T", " ")}:00`.slice(0, 19);
}

function nowLocalInput() {
  return toLocalInputValue(new Date());
}

export default function DistributeEarningsModal({
  onClose,
  token,
  onReleased,
  initialPayoutType = "loss_share",
  preselectedIds = null,
}) {
  const [payoutType, setPayoutType] = useState(initialPayoutType);
  const [periodMode, setPeriodMode] = useState("since_last"); // since_last | custom
  const [from, setFrom] = useState("");
  const [to, setTo] = useState(nowLocalInput());
  const [loading, setLoading] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(null);
  const [lines, setLines] = useState([]);
  const [expanded, setExpanded] = useState({});

  const isBrokerage = payoutType === "brokerage_share";

  useEffect(() => {
    setPayoutType(initialPayoutType);
    setPreview(null);
    setLines([]);
    setError("");
    setPeriodMode("since_last");
    setTo(nowLocalInput());
    setFrom("");
  }, [initialPayoutType]);

  const switchType = (type) => {
    setPayoutType(type);
    setPreview(null);
    setLines([]);
    setError("");
  };

  const calculate = async () => {
    setLoading(true);
    setError("");
    try {
      const body = {
        payoutType,
        distributorIds: Array.isArray(preselectedIds) && preselectedIds.length ? preselectedIds : undefined,
      };
      if (!isBrokerage) {
        if (periodMode === "custom") {
          if (!from || !to) throw new Error("Set both From and To datetime");
          body.from = fromLocalInputValue(from);
          body.to = fromLocalInputValue(to);
        }
        // since_last → omit from/to so backend uses each distributor's last_loss_share_at → now
      }
      const res = await fetch(`${API_BASE}/api/admin/distributors/payouts/calculate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Calculate failed");
      setPreview(data);
      setLines(
        (data.lines || []).map((l) => ({
          ...l,
          selected: !!l.selected,
          adjustedAmount: l.finalAmount,
          ratePercent: l.ratePercent,
          adminNote: "",
        }))
      );
      // Prefill editable period from first line / preview
      if (!isBrokerage && data.lines?.[0]) {
        const first = data.lines[0];
        if (first.periodFrom) setFrom(toLocalInputValue(first.periodFrom));
        if (first.periodTo) setTo(toLocalInputValue(first.periodTo));
      }
    } catch (err) {
      setError(err.message || "Calculate failed");
      setPreview(null);
      setLines([]);
    } finally {
      setLoading(false);
    }
  };

  const recalculateLineAmount = (line) => {
    if (line.earningModel !== "loss_share") return line.calculatedAmount;
    const loss = Number(line.totalUserLoss) || 0;
    const rate = Number(line.ratePercent) || 0;
    return Math.round((loss * rate) / 100 * 100) / 100;
  };

  const toggleAll = (checked) => {
    setLines((prev) =>
      prev.map((l) => ({
        ...l,
        selected: checked && (l.calculatedAmount > 0 || l.totalUserLoss > 0 || l.earningModel === "share"),
      }))
    );
  };

  const toggleLine = (id) => {
    setLines((prev) => prev.map((l) => (l.distributorId === id ? { ...l, selected: !l.selected } : l)));
  };

  const updateAmount = (id, val) => {
    setLines((prev) =>
      prev.map((l) => (l.distributorId === id ? { ...l, adjustedAmount: val === "" ? "" : Number(val) } : l))
    );
  };

  const updateRate = (id, val) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.distributorId !== id) return l;
        const ratePercent = val === "" ? 0 : Number(val);
        const next = { ...l, ratePercent };
        const calc = recalculateLineAmount(next);
        return { ...next, calculatedAmount: calc, adjustedAmount: calc };
      })
    );
  };

  const release = async () => {
    if (!preview) return;
    const payload = {
      payoutType,
      distributorIds: Array.isArray(preselectedIds) && preselectedIds.length ? preselectedIds : undefined,
      lines: lines.map((l) => ({
        distributorId: l.distributorId,
        selected: l.selected,
        ratePercent: Number(l.ratePercent),
        adjustedAmount:
          l.adjustedAmount === "" || l.adjustedAmount == null ? l.calculatedAmount : Number(l.adjustedAmount),
        adminNote: l.adminNote || undefined,
      })),
    };
    if (!isBrokerage) {
      if (periodMode === "custom" || from) {
        payload.from = fromLocalInputValue(from);
        payload.to = fromLocalInputValue(to || nowLocalInput());
      }
    }
    setReleasing(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/admin/distributors/payouts/release`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Release failed");
      onReleased?.(data);
      onClose();
    } catch (err) {
      setError(err.message || "Release failed");
    } finally {
      setReleasing(false);
    }
  };

  const selectedTotal = lines
    .filter((l) => l.selected)
    .reduce((s, l) => s + Number(l.adjustedAmount === "" ? l.calculatedAmount : l.adjustedAmount || 0), 0);

  const summary = preview?.summary;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2 sm:p-4 bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-5xl max-h-[94vh] overflow-hidden rounded-2xl bg-white shadow-2xl flex flex-col">
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4 shrink-0">
          <div>
            <h2 className="text-base font-bold text-zinc-900">Distribute distributor money</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              {isBrokerage
                ? "Release locked brokerage share → wallet"
                : "Loss share: align monthly PnL with deposits, withdrawals & current balance"}
            </p>
          </div>
          <button onClick={onClose} className="flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100">
            <X className="size-5" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 px-5 py-4 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => switchType("brokerage_share")}
              className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                isBrokerage ? "bg-primary/10 text-primary" : "text-zinc-500 hover:bg-zinc-50"
              }`}
            >
              Brokerage share
            </button>
            <button
              type="button"
              onClick={() => switchType("loss_share")}
              className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                !isBrokerage ? "bg-primary/10 text-primary" : "text-zinc-500 hover:bg-zinc-50"
              }`}
            >
              Loss share
            </button>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 space-y-3">
            {isBrokerage ? (
              <p className="text-sm text-zinc-600">
                Each trade accrues share % into a <strong>locked</strong> balance. Release moves it to the withdrawable wallet.
              </p>
            ) : (
              <>
                <p className="text-xs font-bold uppercase tracking-wide text-zinc-600">Settlement period</p>
                <p className="text-xs text-zinc-500">
                  Formula: <code className="rounded bg-white px-1">aligned = balance − opening − deposits + withdrawals</code>.
                  Payout only if overall net PnL of all users is negative.
                </p>
                <div className="flex flex-wrap gap-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="period"
                      checked={periodMode === "since_last"}
                      onChange={() => setPeriodMode("since_last")}
                    />
                    Since last distribution → now
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="period"
                      checked={periodMode === "custom"}
                      onChange={() => setPeriodMode("custom")}
                    />
                    Custom range
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block text-xs font-semibold text-zinc-600">
                    From
                    <input
                      type="datetime-local"
                      value={from}
                      onChange={(e) => {
                        setFrom(e.target.value);
                        setPeriodMode("custom");
                      }}
                      className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-zinc-600">
                    To
                    <input
                      type="datetime-local"
                      value={to}
                      onChange={(e) => {
                        setTo(e.target.value);
                        setPeriodMode("custom");
                      }}
                      className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm"
                    />
                  </label>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={calculate}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-60"
            >
              {loading ? <Loader2 className="size-4 animate-spin" /> : <Calculator className="size-4" />}
              Calculate report
            </button>
          </div>

          {preview && (
            <>
              <div className="flex flex-wrap gap-3 text-xs">
                <span className="rounded-full bg-zinc-100 px-2.5 py-1 font-medium text-zinc-700">
                  {summary?.distributorCount ?? 0} distributors
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700">
                  {summary?.payableCount ?? 0} payable
                </span>
                {!isBrokerage && (
                  <>
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-800">
                      Net PnL ₹{fmt(summary?.totalNetPnl)}
                    </span>
                    <span className="rounded-full bg-red-50 px-2.5 py-1 font-medium text-red-700">
                      Loss base ₹{fmt(summary?.totalUserLoss)}
                    </span>
                  </>
                )}
              </div>

              <div className="rounded-xl border border-zinc-200 overflow-hidden">
                <div className="flex items-center justify-between border-b border-zinc-100 bg-zinc-50 px-3 py-2">
                  <button
                    type="button"
                    onClick={() => toggleAll(true)}
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    Select all payable
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleAll(false)}
                    className="text-xs font-medium text-zinc-500 hover:underline"
                  >
                    Clear
                  </button>
                </div>

                <div className="divide-y divide-zinc-100">
                  {lines.map((l) => {
                    const open = !!expanded[l.distributorId];
                    const netPositive = !isBrokerage && Number(l.totalNetPnl) >= 0;
                    return (
                      <div key={l.distributorId} className="px-3 py-3">
                        <div className="flex flex-wrap items-start gap-3">
                          <button
                            type="button"
                            onClick={() => toggleLine(l.distributorId)}
                            className="mt-0.5 text-zinc-500"
                            title="Select"
                          >
                            {l.selected ? (
                              <CheckSquare className="size-4 text-primary" />
                            ) : (
                              <Square className="size-4" />
                            )}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-semibold text-zinc-900">{l.distributor?.name}</p>
                              <span className="font-mono text-[10px] text-primary">{l.distributor?.code}</span>
                              {netPositive && (
                                <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                  Users net +ve — no payout
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-zinc-500 mt-0.5">
                              {l.userCount} users
                              {!isBrokerage && (
                                <>
                                  {" · "}Last release: {l.lastLossShareAt ? String(l.lastLossShareAt) : "never"}
                                  {" · "}Period: {l.periodFrom} → {l.periodTo}
                                </>
                              )}
                            </p>
                            {!isBrokerage && (
                              <p className="text-[11px] text-zinc-600 mt-1">
                                Net PnL <strong className={Number(l.totalNetPnl) < 0 ? "text-red-600" : "text-emerald-600"}>
                                  ₹{fmt(l.totalNetPnl)}
                                </strong>
                                {" · "}Deposits ₹{fmt(l.totalDeposits)}
                                {" · "}Withdrawals ₹{fmt(l.totalWithdrawals)}
                                {" · "}Tracked exits ₹{fmt(l.totalTrackedPnl)}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-end gap-2">
                            {!isBrokerage && (
                              <label className="text-[10px] font-semibold text-zinc-500">
                                Rate %
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.01"
                                  value={l.ratePercent}
                                  onChange={(e) => updateRate(l.distributorId, e.target.value)}
                                  className="mt-0.5 block w-20 rounded border border-zinc-200 px-2 py-1 text-sm"
                                />
                              </label>
                            )}
                            <label className="text-[10px] font-semibold text-zinc-500">
                              Amount ₹
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={l.adjustedAmount}
                                onChange={(e) => updateAmount(l.distributorId, e.target.value)}
                                className="mt-0.5 block w-28 rounded border border-zinc-200 px-2 py-1 text-sm"
                              />
                            </label>
                            {!isBrokerage && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpanded((p) => ({ ...p, [l.distributorId]: !p[l.distributorId] }))
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2 py-1.5 text-[11px] font-medium text-zinc-600 hover:bg-zinc-50"
                              >
                                {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                                Users
                              </button>
                            )}
                          </div>
                        </div>

                        {open && !isBrokerage && (
                          <div className="mt-3 overflow-x-auto rounded-lg border border-zinc-100">
                            <table className="min-w-full text-[11px]">
                              <thead className="bg-zinc-50 text-zinc-500">
                                <tr>
                                  <th className="px-2 py-1.5 text-left font-semibold">User</th>
                                  <th className="px-2 py-1.5 text-right font-semibold">Opening</th>
                                  <th className="px-2 py-1.5 text-right font-semibold">Deposit</th>
                                  <th className="px-2 py-1.5 text-right font-semibold">Withdraw</th>
                                  <th className="px-2 py-1.5 text-right font-semibold">Balance</th>
                                  <th className="px-2 py-1.5 text-right font-semibold">Tracked</th>
                                  <th className="px-2 py-1.5 text-right font-semibold">Aligned PnL</th>
                                </tr>
                              </thead>
                              <tbody>
                                {(l.users || []).map((u) => (
                                  <tr key={u.userId} className="border-t border-zinc-50">
                                    <td className="px-2 py-1.5">
                                      <p className="font-medium text-zinc-800">{u.name}</p>
                                      {u.clientId ? (
                                        <ClientIdBadge clientId={u.clientId} textClassName="font-mono text-[10px] font-semibold text-primary" />
                                      ) : (
                                        <p className="text-zinc-400">{u.email}</p>
                                      )}
                                    </td>
                                    <td className="px-2 py-1.5 text-right tabular-nums">₹{fmt(u.openingBalance)}</td>
                                    <td className="px-2 py-1.5 text-right tabular-nums">₹{fmt(u.deposits)}</td>
                                    <td className="px-2 py-1.5 text-right tabular-nums">₹{fmt(u.withdrawals)}</td>
                                    <td className="px-2 py-1.5 text-right tabular-nums">₹{fmt(u.currentBalance)}</td>
                                    <td className="px-2 py-1.5 text-right tabular-nums">₹{fmt(u.trackedPnl ?? u.trackedMonthlyPnl)}</td>
                                    <td className={`px-2 py-1.5 text-right tabular-nums font-semibold ${Number(u.alignedPnl) < 0 ? "text-red-600" : "text-emerald-600"}`}>
                                      ₹{fmt(u.alignedPnl)}
                                    </td>
                                  </tr>
                                ))}
                                {!l.users?.length && (
                                  <tr>
                                    <td colSpan={7} className="px-2 py-3 text-center text-zinc-400">
                                      No linked users
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {!lines.length && (
                    <p className="px-4 py-8 text-center text-sm text-zinc-500">No distributors for this model</p>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 px-5 py-4 shrink-0">
          <p className="text-sm font-semibold text-zinc-800">
            Selected total: <span className="text-primary">₹{fmt(selectedTotal)}</span>
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-semibold text-zinc-600 hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={release}
              disabled={!preview || releasing || selectedTotal <= 0}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {releasing ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              Release to wallets
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

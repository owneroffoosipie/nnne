"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, BellOff, Volume2, X } from "lucide-react";
import {
  ADMIN_ALERTS_CHANGED,
  ALERT_INTERVALS,
  ALERT_SOUNDS,
  formatAlertAmount,
  getAlertIntervalMs,
  getAlertSoundGapMs,
  playAlertSound,
  readAdminAlertPrefs,
  unlockAdminAlertAudio,
  writeAdminAlertPrefs,
} from "@/lib/adminAlerts";

/**
 * Polls nav-counts at the chosen alert interval and shows toast + sound
 * when a newer deposit/withdrawal request appears (any admin page).
 */
export function useAdminRequestAlerts(enabled, onCounts) {
  const prefsRef = useRef(readAdminAlertPrefs());
  const [prefs, setPrefs] = useState(() => readAdminAlertPrefs());
  const baselineRef = useRef(null);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    const sync = (next) => {
      const p = next?.detail || readAdminAlertPrefs();
      prefsRef.current = p;
      setPrefs(p);
    };
    window.addEventListener(ADMIN_ALERTS_CHANGED, sync);
    const onStorage = (e) => {
      if (e.key === "admin_request_alerts_v1") sync();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(ADMIN_ALERTS_CHANGED, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  // Unlock audio after first user gesture (browser autoplay policy)
  useEffect(() => {
    if (!enabled) return undefined;
    const unlock = () => unlockAdminAlertAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [enabled]);

  const clearToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(clearToast, 8000);
    return () => clearTimeout(t);
  }, [toast, clearToast]);

  const handlePayload = useCallback((data) => {
    if (!data || typeof data !== "object") return;
    onCounts?.(data);

    const p = prefsRef.current;
    if (!p.enabled) {
      baselineRef.current = {
        depositId: Number(data.latestDepositRequest?.id) || 0,
        withdrawalId: Number(data.latestWithdrawalRequest?.id) || 0,
      };
      return;
    }

    const depId = Number(data.latestDepositRequest?.id) || 0;
    const wdrId = Number(data.latestWithdrawalRequest?.id) || 0;

    if (!baselineRef.current) {
      baselineRef.current = { depositId: depId, withdrawalId: wdrId };
      return;
    }

    const alerts = [];
    if (depId > baselineRef.current.depositId) {
      const row = data.latestDepositRequest;
      alerts.push({
        kind: "deposit",
        href: "/admin/deposit-requests",
        text: `New deposit ${formatAlertAmount(row?.amount)} from ${row?.userName || "user"}${row?.clientId ? ` (${row.clientId})` : ""}${row?.ipFlagged ? " · FLAGGED" : ""}`,
      });
      baselineRef.current.depositId = depId;
    }
    if (wdrId > baselineRef.current.withdrawalId) {
      const row = data.latestWithdrawalRequest;
      alerts.push({
        kind: "withdrawal",
        href: "/admin/withdrawal-requests",
        text: `New withdrawal ${formatAlertAmount(row?.amount)} from ${row?.userName || "user"}${row?.clientId ? ` (${row.clientId})` : ""}${row?.ipFlagged ? " · FLAGGED" : ""}`,
      });
      baselineRef.current.withdrawalId = wdrId;
    }

    if (!alerts.length) return;

    if (p.sound) {
      unlockAdminAlertAudio();
      let delay = 0;
      const gap = getAlertSoundGapMs(p.soundStyle);
      for (const a of alerts) {
        const kind = a.kind;
        setTimeout(() => playAlertSound(kind, p.soundStyle), delay);
        delay += gap;
      }
    }

    // Show the last alert if both arrived in one poll
    const last = alerts[alerts.length - 1];
    setToast({
      type: last.kind === "deposit" ? "deposit" : "withdrawal",
      text: alerts.length > 1 ? `${alerts[0].text} · ${alerts[1].text}` : last.text,
      href: last.href,
    });
  }, [onCounts]);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    let timer = null;

    const poll = async () => {
      const token = localStorage.getItem("token");
      if (!token || cancelled) return;
      try {
        const res = await fetch("/api/admin/nav-counts", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) handlePayload(data);
      } catch {
        /* ignore */
      }
    };

    const schedule = () => {
      const ms = prefs.enabled ? getAlertIntervalMs(prefs) : 45000;
      timer = setTimeout(async () => {
        await poll();
        if (!cancelled) schedule();
      }, ms);
    };

    poll();
    schedule();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [enabled, prefs.enabled, prefs.interval, handlePayload]);

  return { prefs, toast, clearToast };
}

export function AdminAlertToast({ toast, onClear }) {
  if (!toast?.text) return null;
  const isDeposit = toast.type === "deposit";
  return (
    <div
      role="status"
      className={`fixed bottom-6 right-6 z-[220] flex max-w-sm items-start gap-2.5 rounded-xl px-4 py-3 text-sm font-medium shadow-xl ring-1 ${
        isDeposit
          ? "bg-emerald-700 text-white ring-emerald-500/40"
          : "bg-amber-700 text-white ring-amber-500/40"
      }`}
    >
      <Bell className="size-4 shrink-0 mt-0.5" />
      <div className="flex-1 leading-snug space-y-1.5">
        <p>{toast.text}</p>
        {toast.href && (
          <Link
            href={toast.href}
            onClick={onClear}
            className="inline-flex text-xs font-semibold underline underline-offset-2 opacity-95 hover:opacity-100"
          >
            Open requests
          </Link>
        )}
      </div>
      <button
        type="button"
        onClick={onClear}
        className="shrink-0 rounded p-0.5 opacity-80 hover:opacity-100"
        aria-label="Dismiss"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

export function AdminAlertsBell() {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState(() => readAdminAlertPrefs());
  const panelRef = useRef(null);

  useEffect(() => {
    const sync = (e) => setPrefs(e?.detail || readAdminAlertPrefs());
    window.addEventListener(ADMIN_ALERTS_CHANGED, sync);
    return () => window.removeEventListener(ADMIN_ALERTS_CHANGED, sync);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const update = (partial) => {
    unlockAdminAlertAudio();
    setPrefs(writeAdminAlertPrefs(partial));
  };

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => {
          unlockAdminAlertAudio();
          setOpen((v) => !v);
        }}
        className={`relative flex size-9 items-center justify-center rounded-lg transition-colors ${
          prefs.enabled
            ? "text-primary hover:bg-primary/10"
            : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        }`}
        title="Request alerts"
        aria-label="Request alerts"
      >
        {prefs.enabled ? <Bell className="size-[18px]" /> : <BellOff className="size-[18px]" />}
        {prefs.enabled && (
          <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-emerald-500" />
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-72 rounded-xl border border-zinc-200 dark:border-border bg-card p-3 shadow-xl z-50">
          <p className="text-xs font-bold uppercase tracking-wide text-zinc-500 mb-2">
            Deposit / Withdraw alerts
          </p>
          <p className="text-[11px] text-zinc-500 mb-3 leading-relaxed">
            While the admin panel is open, new requests trigger a toast
            {prefs.sound ? " and sound" : ""}. No refresh needed.
          </p>

          <label className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 dark:border-border px-3 py-2 mb-2 cursor-pointer">
            <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">Enable alerts</span>
            <input
              type="checkbox"
              checked={prefs.enabled}
              onChange={(e) => update({ enabled: e.target.checked })}
              className="size-4 rounded text-primary"
            />
          </label>

          <label className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 dark:border-border px-3 py-2 mb-2 cursor-pointer">
            <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
              <Volume2 className="size-3.5" /> Sound
            </span>
            <input
              type="checkbox"
              checked={prefs.sound}
              disabled={!prefs.enabled}
              onChange={(e) => update({ sound: e.target.checked })}
              className="size-4 rounded text-primary disabled:opacity-40"
            />
          </label>

          <p className="text-[11px] font-semibold text-zinc-500 mb-1.5">Sound style</p>
          <div className="grid grid-cols-2 gap-1.5 mb-3">
            {ALERT_SOUNDS.map((opt) => {
              const active = prefs.soundStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!prefs.enabled || !prefs.sound}
                  onClick={() => update({ soundStyle: opt.id })}
                  className={`rounded-lg border px-2 py-2 text-left disabled:opacity-40 ${
                    active
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-zinc-200 dark:border-border text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                  }`}
                >
                  <span className="block text-xs font-bold">{opt.label}</span>
                  <span className="block text-[10px] opacity-70 mt-0.5">{opt.hint}</span>
                </button>
              );
            })}
          </div>

          <p className="text-[11px] font-semibold text-zinc-500 mb-1.5">Check interval</p>
          <div className="grid grid-cols-3 gap-1.5 mb-3">
            {ALERT_INTERVALS.map((opt) => {
              const active = prefs.interval === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!prefs.enabled}
                  onClick={() => update({ interval: opt.id })}
                  className={`rounded-lg border px-2 py-2 text-center disabled:opacity-40 ${
                    active
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-zinc-200 dark:border-border text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                  }`}
                >
                  <span className="block text-xs font-bold">{opt.label}</span>
                  <span className="block text-[10px] opacity-70 mt-0.5">{opt.hint.replace("Every ", "")}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              unlockAdminAlertAudio();
              playAlertSound("deposit", prefs.soundStyle);
              setTimeout(
                () => playAlertSound("withdrawal", prefs.soundStyle),
                getAlertSoundGapMs(prefs.soundStyle)
              );
            }}
            disabled={!prefs.sound}
            className="w-full rounded-lg border border-zinc-200 dark:border-border py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 disabled:opacity-40"
          >
            Test {prefs.soundStyle === "alarm" ? "alarm" : "chime"}
          </button>
        </div>
      )}
    </div>
  );
}

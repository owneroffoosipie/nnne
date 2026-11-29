"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Wallet, ChevronDown, X, Loader2 } from "lucide-react";
import { useWalletSummary } from "@/hooks/useWalletSummary";
import MarginEquityGrid, { fmt } from "@/components/MarginEquityGrid";
import { readCachedUser } from "@/lib/cachedUser";
import { HEADER_OVERLAY_CLASS } from "@/lib/mobileLayout";

function formatHeaderBalance(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return "—";
  if (num >= 10000000) return `₹${(num / 10000000).toFixed(2)}Cr`;
  if (num >= 100000) return `₹${(num / 100000).toFixed(1)}L`;
  if (num >= 10000) return `₹${(num / 1000).toFixed(1)}K`;
  return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

function WalletPanel({ summary, loading, onClose }) {
  return (
    <div
      className="rounded-xl border border-zinc-200 bg-card p-3 shadow-lg dark:border-border sm:p-4 sm:shadow-xl"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold text-zinc-900 dark:text-foreground">Margin &amp; Equity</p>
          {summary && (
            <p className="text-[10px] text-zinc-500 dark:text-muted-foreground">
              Wallet ₹{fmt(summary.mainWalletBalance)}
              {!summary.paperMode && (
                <> · Bonus ₹{fmt(summary.bonusWalletBalance)}</>
              )}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex size-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          aria-label="Close"
        >
          <X className="size-4" />
        </button>
      </div>

      {loading && !summary ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      ) : (
        <MarginEquityGrid summary={summary} compact showHoldingBlock={false} />
      )}

      <Link
        href="/dashboard/wallet"
        onClick={onClose}
        className="mt-3 flex w-full items-center justify-center rounded-lg border border-zinc-200 py-2.5 text-xs font-semibold text-primary hover:bg-zinc-50 dark:border-border dark:hover:bg-zinc-800"
      >
        View wallet
      </Link>
    </div>
  );
}

export default function WalletDropdown({ user: layoutUser }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [token, setToken] = useState("");
  const [panelPos, setPanelPos] = useState({ top: 0, left: 10, width: 320, isMobile: false });
  const triggerRef = useRef(null);
  const { summary, loading } = useWalletSummary(token);

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    setToken(localStorage.getItem("token") || "");
  }, []);

  useEffect(() => {
    close();
  }, [pathname, close]);

  useEffect(() => {
    const onNavigate = () => close();
    window.addEventListener("dashboard:navigate", onNavigate);
    return () => window.removeEventListener("dashboard:navigate", onNavigate);
  }, [close]);

  const updatePanelPos = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const margin = 10;
    const isMobile = window.innerWidth < 640;
    const width = isMobile
      ? window.innerWidth - margin * 2
      : Math.min(320, window.innerWidth - margin * 2);

    let left;
    if (isMobile) {
      left = margin;
    } else {
      left = rect.right - width;
      left = Math.max(margin, Math.min(left, window.innerWidth - width - margin));
    }

    const maxHeight = Math.min(window.innerHeight * 0.72, 448);
    let top = rect.bottom + 8;
    if (top + maxHeight > window.innerHeight - margin) {
      top = Math.max(margin, window.innerHeight - maxHeight - margin);
    }

    setPanelPos({ top, left, width, isMobile });
  }, []);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePanelPos();
    const raf = requestAnimationFrame(updatePanelPos);
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    const onLayout = () => updatePanelPos();
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onLayout);
    window.addEventListener("scroll", onLayout, true);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onLayout);
      window.removeEventListener("scroll", onLayout, true);
    };
  }, [open, close, updatePanelPos]);

  const cachedUser = readCachedUser();
  const fallbackBalance =
    layoutUser?.main_wallet_balance != null
      ? Number(layoutUser.main_wallet_balance)
      : cachedUser?.main_wallet_balance != null
        ? Number(cachedUser.main_wallet_balance)
        : null;
  const displayBalance =
    summary?.mainWalletBalance != null ? summary.mainWalletBalance : fallbackBalance;

  const headerLabel =
    loading && displayBalance == null
      ? "…"
      : displayBalance != null
        ? formatHeaderBalance(displayBalance)
        : "—";

  const overlay =
    mounted
      ? createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                key="wallet-overlay"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className={HEADER_OVERLAY_CLASS}
                onClick={close}
                aria-hidden={false}
              >
                <motion.div
                  initial={{ opacity: 0, y: -8, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.97 }}
                  transition={{ type: "tween", duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
                  className="fixed max-h-[min(72dvh,28rem)] overflow-y-auto overscroll-contain"
                  style={{
                    top: panelPos.top,
                    left: panelPos.left,
                    width: panelPos.width,
                    maxWidth: `calc(100vw - 20px)`,
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="relative">
                    {!panelPos.isMobile && (
                      <span
                        aria-hidden
                        className="absolute -top-1.5 right-4 size-3 rotate-45 border-l border-t border-zinc-200 bg-card dark:border-border"
                      />
                    )}
                    <WalletPanel summary={summary} loading={loading} onClose={close} />
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (!open) updatePanelPos();
          setOpen((v) => !v);
        }}
        className={`flex max-w-[7.5rem] items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors sm:max-w-[8.5rem] ${
          open
            ? "border-primary/40 bg-primary/10 text-primary"
            : "border-zinc-200 bg-card text-zinc-700 hover:bg-zinc-50 dark:border-border dark:text-foreground dark:hover:bg-zinc-800"
        }`}
        aria-expanded={open}
        aria-label="Wallet balance"
      >
        <Wallet className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate tabular-nums">{headerLabel}</span>
        <ChevronDown className={`size-3 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {overlay}
    </div>
  );
}

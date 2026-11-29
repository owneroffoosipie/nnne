"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Copy, Check, AlertTriangle, Key, ArrowLeft } from "lucide-react";

function KiteCallbackContent() {
  const searchParams = useSearchParams();
  const [copied, setCopied] = useState(false);

  const success = searchParams.get("success") === "1";
  const token = searchParams.get("token") || "";
  const error = searchParams.get("error") || "";

  useEffect(() => {
    if (success && token) {
      document.title = "Kite token ready";
    }
  }, [success, token]);

  const copyToken = async () => {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {}
  };

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-4 py-12">
      {error ? (
        <div className="w-full rounded-2xl border border-red-200 bg-red-50 p-6 text-center dark:border-red-900/50 dark:bg-red-950/30">
          <AlertTriangle className="mx-auto size-12 text-red-500" />
          <h1 className="mt-4 text-lg font-bold text-red-800 dark:text-red-200">Token generation failed</h1>
          <p className="mt-2 text-sm text-red-700 dark:text-red-300">{decodeURIComponent(error)}</p>
          <Link
            href="/admin"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white"
          >
            <ArrowLeft className="size-4" />
            Back to dashboard
          </Link>
        </div>
      ) : success && token ? (
        <div className="w-full rounded-2xl border border-emerald-200 bg-white p-6 shadow-lg dark:border-emerald-900/40 dark:bg-card">
          <CheckCircle2 className="mx-auto size-14 text-emerald-500" />
          <h1 className="mt-4 text-center text-xl font-bold text-zinc-900 dark:text-foreground">Access token ready</h1>
          <p className="mt-1 text-center text-sm text-zinc-500">
            Token saved automatically. Copy below if needed — it expires at 6:00 AM IST.
          </p>

          <div className="mt-5 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-border dark:bg-zinc-900/50">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">Access token</p>
            <p className="mt-1 break-all font-mono text-xs text-zinc-800 dark:text-zinc-200">{token}</p>
          </div>

          <button
            type="button"
            onClick={copyToken}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            {copied ? "Copied!" : "Copy token"}
          </button>

          <Link
            href="/admin"
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 py-3 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-border dark:text-zinc-200"
          >
            <Key className="size-4" />
            Go to dashboard
          </Link>
        </div>
      ) : (
        <div className="text-center text-zinc-500">
          <p>Waiting for Kite redirect…</p>
          <Link href="/admin" className="mt-4 inline-block text-sm font-semibold text-primary hover:underline">
            Back to dashboard
          </Link>
        </div>
      )}
    </div>
  );
}

export default function KiteCallbackPage() {
  return (
    <Suspense fallback={<div className="flex min-h-[40vh] items-center justify-center">Loading…</div>}>
      <KiteCallbackContent />
    </Suspense>
  );
}

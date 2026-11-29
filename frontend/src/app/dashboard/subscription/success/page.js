"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { getClientApiBase } from "@/lib/apiBase";
import { safeJson } from "@/lib/safeJson";
import { useSubscription } from "@/context/SubscriptionContext";
import {
  BTN_PRIMARY,
  FeatureCard,
  FeatureLoader,
  FeaturePageBody,
  FeaturePageShell,
} from "@/components/FeaturePageUi";

function SuccessContent() {
  const router = useRouter();
  const params = useSearchParams();
  const orderId = params.get("order_id");
  const { refresh } = useSubscription();
  const [status, setStatus] = useState("confirming");
  const [message, setMessage] = useState("Verifying your payment…");

  useEffect(() => {
    if (!orderId) {
      setStatus("error");
      setMessage("Missing order reference. Please contact support.");
      return;
    }

    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 12;

    const confirm = async () => {
      const token = localStorage.getItem("token");
      if (!token) {
        setStatus("error");
        setMessage("Please log in again to activate your subscription.");
        return;
      }

      try {
        const res = await fetch(`${getClientApiBase()}/api/user/subscription/confirm`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ order_id: orderId }),
        });
        const data = await safeJson(res, {});

        if (res.ok) {
          if (!cancelled) {
            localStorage.removeItem("pending_subscription_order_id");
            setStatus("success");
            setMessage("Premium activated! You can now trade and view charts.");
            await refresh();
            setTimeout(() => router.replace("/dashboard/watchlist"), 2500);
          }
          return;
        }

        if (res.status === 402 && attempts < maxAttempts) {
          attempts += 1;
          setMessage(`Waiting for payment confirmation… (${attempts}/${maxAttempts})`);
          setTimeout(confirm, 3000);
          return;
        }

        if (!cancelled) {
          setStatus("error");
          setMessage(data.error || "Payment could not be confirmed. Try again from your profile.");
        }
      } catch {
        if (!cancelled) {
          setStatus("error");
          setMessage("Network error while confirming payment.");
        }
      }
    };

    confirm();
    return () => {
      cancelled = true;
    };
  }, [orderId, refresh, router]);

  return (
    <FeaturePageShell>
      <FeaturePageBody className="flex min-h-[60vh] flex-col items-center justify-center">
        <FeatureCard className="w-full max-w-md text-center">
          {status === "confirming" ? (
            <>
              <Loader2 className="mx-auto size-12 animate-spin text-primary" />
              <p className="mt-4 text-sm font-medium text-zinc-700 dark:text-zinc-300">{message}</p>
            </>
          ) : null}
          {status === "success" ? (
            <>
              <CheckCircle2 className="mx-auto size-12 text-emerald-500" />
              <p className="mt-4 text-sm font-semibold text-zinc-800 dark:text-zinc-100">{message}</p>
              <p className="mt-1 text-xs text-zinc-500">Redirecting to dashboard…</p>
            </>
          ) : null}
          {status === "error" ? (
            <>
              <XCircle className="mx-auto size-12 text-red-500" />
              <p className="mt-4 max-w-sm text-sm font-medium text-zinc-700 dark:text-zinc-300">{message}</p>
              <button type="button" onClick={() => router.replace("/dashboard/watchlist")} className={`${BTN_PRIMARY} mt-6 w-full`}>
                Go to dashboard
              </button>
            </>
          ) : null}
        </FeatureCard>
      </FeaturePageBody>
    </FeaturePageShell>
  );
}

export default function SubscriptionSuccessPage() {
  return (
    <Suspense fallback={<FeaturePageShell><FeatureLoader label="Loading…" /></FeaturePageShell>}>
      <SuccessContent />
    </Suspense>
  );
}

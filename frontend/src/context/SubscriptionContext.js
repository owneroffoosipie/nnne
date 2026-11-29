"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getClientApiBase } from "@/lib/apiBase";
import { safeJson } from "@/lib/safeJson";
import { useAppType } from "@/context/AppSettingsContext";

const SubscriptionContext = createContext(null);

export function SubscriptionProvider({ children }) {
  const appType = useAppType();
  const paperMode = appType === "paper";
  const [subscription, setSubscription] = useState(null);
  const [currentUser, setCurrentUser] = useState(() => {
    if (typeof window === "undefined") return null;
    try {
      return JSON.parse(localStorage.getItem("user") || "null");
    } catch {
      return null;
    }
  });
  const [premiumRequired, setPremiumRequired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [pendingOrderId, setPendingOrderId] = useState(null);

  const refresh = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) {
      setSubscription(null);
      setCurrentUser(null);
      setPremiumRequired(false);
      setLoading(false);
      return;
    }
    try {
      const apiBase = getClientApiBase();
      const [meRes, subRes] = await Promise.all([
        fetch(`${apiBase}/api/user/me`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${apiBase}/api/user/subscription`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const data = await safeJson(meRes, {});
      const subData = await safeJson(subRes, {});
      const user = data?.user;
      if (user) {
        setCurrentUser(user);
        setSubscription(user.subscription || subData.subscription || null);
        setPremiumRequired(Boolean(user.premium_required ?? subData.premium_required));
        const pending =
          subData.pending_order?.order_id ||
          user.subscription?.order_id ||
          localStorage.getItem("pending_subscription_order_id");
        if (pending && !user.subscription?.active && !subData.subscription?.active) {
          setPendingOrderId(pending);
          localStorage.setItem("pending_subscription_order_id", pending);
        } else if (user.subscription?.active || subData.subscription?.active) {
          setPendingOrderId(null);
          localStorage.removeItem("pending_subscription_order_id");
        }
        localStorage.setItem("user", JSON.stringify(user));
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timerId = setTimeout(refresh, 2500);
    const onFocus = () => refresh();
    const onWalletRefresh = () => refresh();
    window.addEventListener("focus", onFocus);
    window.addEventListener("wallet:refresh", onWalletRefresh);
    const interval = setInterval(refresh, 30000);
    return () => {
      clearTimeout(timerId);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("wallet:refresh", onWalletRefresh);
      clearInterval(interval);
    };
  }, [refresh, appType]);

  const canTrade = !paperMode || Boolean(subscription?.active);
  const limitGttEnabled = currentUser
    ? ![false, 0, "0"].includes(currentUser.enableLimitGtt)
    : false;

  const openUpgrade = useCallback(() => setUpgradeOpen(true), []);
  const closeUpgrade = useCallback(() => setUpgradeOpen(false), []);

  const requirePremium = useCallback(
    (action) => {
      if (canTrade) {
        if (typeof action === "function") action();
        return true;
      }
      setUpgradeOpen(true);
      return false;
    },
    [canTrade]
  );

  const startPayment = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) return;
    setPaying(true);
    try {
      const res = await fetch(`${getClientApiBase()}/api/user/subscription/start`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        alert(data.error || "Could not start payment");
        return;
      }
      if (data.order_id) {
        localStorage.setItem("pending_subscription_order_id", data.order_id);
        setPendingOrderId(data.order_id);
      }
      if (data.payment_url) {
        window.location.href = data.payment_url;
      }
    } catch {
      alert("Could not connect to payment gateway");
    } finally {
      setPaying(false);
    }
  }, []);

  const checkPaymentStatus = useCallback(async (orderId) => {
    const token = localStorage.getItem("token");
    if (!token) return { ok: false, message: "Please log in again." };
    const resolvedOrderId =
      orderId || pendingOrderId || localStorage.getItem("pending_subscription_order_id");
    if (!resolvedOrderId) {
      return { ok: false, message: "No pending payment found. Start a new upgrade." };
    }
    setCheckingPayment(true);
    try {
      const res = await fetch(`${getClientApiBase()}/api/user/subscription/confirm`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ order_id: resolvedOrderId }),
      });
      const data = await safeJson(res, {});
      if (res.ok) {
        localStorage.removeItem("pending_subscription_order_id");
        setPendingOrderId(null);
        await refresh();
        return { ok: true, message: data.message || "Premium activated!" };
      }
      if (res.status === 402) {
        return {
          ok: false,
          pending: true,
          message: "Payment not completed yet. Finish payment on Razorpay or try again shortly.",
        };
      }
      return { ok: false, message: data.error || "Could not verify payment." };
    } catch {
      return { ok: false, message: "Network error while checking payment." };
    } finally {
      setCheckingPayment(false);
    }
  }, [pendingOrderId, refresh]);

  const value = useMemo(
    () => ({
      paperMode,
      currentUser,
      limitGttEnabled,
      subscription,
      premiumRequired,
      canTrade,
      loading,
      upgradeOpen,
      paying,
      checkingPayment,
      pendingOrderId,
      refresh,
      openUpgrade,
      closeUpgrade,
      requirePremium,
      startPayment,
      checkPaymentStatus,
    }),
    [
      paperMode,
      currentUser,
      limitGttEnabled,
      subscription,
      premiumRequired,
      canTrade,
      loading,
      upgradeOpen,
      paying,
      checkingPayment,
      pendingOrderId,
      refresh,
      openUpgrade,
      closeUpgrade,
      requirePremium,
      startPayment,
      checkPaymentStatus,
    ]
  );

  return (
    <SubscriptionContext.Provider value={value}>
      {children}
    </SubscriptionContext.Provider>
  );
}

export function useSubscription() {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) {
    throw new Error("useSubscription must be used within SubscriptionProvider");
  }
  return ctx;
}

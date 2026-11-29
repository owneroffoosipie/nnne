"use client";

import { useCallback, useRef, useState } from "react";
import { AppBrand } from "@/components/AppLogo";
import PinPad from "@/components/mpin/PinPad";
import { getClientApiBase } from "@/lib/apiBase";
import { setMpinUnlocked } from "@/lib/mpinSession";
import { logoutServerSession } from "@/lib/panelSession";

export default function MpinLockScreen({ onUnlocked }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const onUnlockedRef = useRef(onUnlocked);
  onUnlockedRef.current = onUnlocked;

  const clearPin = useCallback(() => {
    setPin("");
  }, []);

  const handleComplete = useCallback(async (code) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const token = localStorage.getItem("token");
      if (!token) {
        setError("Session expired. Please log in again.");
        clearPin();
        return;
      }
      const res = await fetch(`${getClientApiBase()}/api/user/mpin/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mpin: code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Incorrect MPIN");
        clearPin();
        return;
      }
      setMpinUnlocked(true);
      onUnlockedRef.current?.();
    } catch {
      setError("Network error. Try again.");
      clearPin();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [clearPin]);

  const logout = () => {
    logoutServerSession().finally(() => {
      window.location.href = "/login";
    });
  };

  return (
    <div className="fixed inset-0 z-[200] flex flex-col bg-background">
      <div className="flex flex-1 flex-col items-center justify-center px-6 pb-8 pt-[max(2rem,env(safe-area-inset-top))]">
        <div className="mb-10">
          <AppBrand size="md" />
        </div>
        <PinPad
          key={error ? `err-${error}` : "lock"}
          value={pin}
          onChange={setPin}
          onComplete={handleComplete}
          disabled={busy}
          error={error}
          title="Enter MPIN"
          subtitle="Enter your 4-digit app lock PIN"
        />
        <button
          type="button"
          onClick={logout}
          className="mt-8 text-sm font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-foreground"
        >
          Logout
        </button>
      </div>
    </div>
  );
}

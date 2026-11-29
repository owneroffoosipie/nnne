"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Lock, ShieldCheck, Trash2 } from "lucide-react";
import PinPad from "@/components/mpin/PinPad";
import { getClientApiBase } from "@/lib/apiBase";
import { setHasMpinCache, setMpinUnlocked } from "@/lib/mpinSession";
import { checkSessionRevokedResponse, handleSessionRevoked } from "@/lib/panelSession";
import {
  BTN_PRIMARY,
  FeatureAlert,
  FeatureCard,
  FeatureLoader,
  FeaturePageBody,
  FeaturePageShell,
  INPUT_CLASS,
  LABEL_CLASS,
  TradePageHeader,
} from "@/components/FeaturePageUi";

const API = () => getClientApiBase();

/** idle | current | new | confirm | remove */
export default function AppCodePage() {
  const [hasMpin, setHasMpin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState("idle");
  const [pin, setPin] = useState("");
  const [firstPin, setFirstPin] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [okMsg, setOkMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const changingRef = useRef(false);

  const authHeaders = useCallback(() => {
    const token = localStorage.getItem("token");
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    };
  }, []);

  const refresh = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) return;
    try {
      const res = await fetch(`${API()}/api/user/me`, { headers: { Authorization: `Bearer ${token}` } });
      if (await checkSessionRevokedResponse(res)) {
        handleSessionRevoked("/login");
        return;
      }
      const data = await res.json().catch(() => ({}));
      const flag = Boolean(Number(data?.user?.hasMpin));
      setHasMpin(flag);
      setHasMpinCache(flag);
      if (data?.user) {
        localStorage.setItem("user", JSON.stringify({ ...data.user }));
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const resetFlow = useCallback(() => {
    setStep("idle");
    setPin("");
    setFirstPin("");
    setCurrentPin("");
    setPassword("");
    setError("");
    changingRef.current = false;
  }, []);

  const startSet = () => {
    setOkMsg("");
    setError("");
    setPin("");
    setFirstPin("");
    changingRef.current = false;
    setStep("new");
  };

  const startChange = () => {
    setOkMsg("");
    setError("");
    setPin("");
    setCurrentPin("");
    changingRef.current = true;
    setStep("current");
  };

  const saveMpin = async (code) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const body = { mpin: code };
      if (changingRef.current && currentPin) body.currentMpin = currentPin;
      const res = await fetch(`${API()}/api/user/mpin/set`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not save MPIN");
        setPin("");
        setFirstPin("");
        setStep(changingRef.current ? "current" : "new");
        return;
      }
      setHasMpin(true);
      setHasMpinCache(true);
      setMpinUnlocked(true);
      try {
        const raw = localStorage.getItem("user");
        const prev = raw ? JSON.parse(raw) : {};
        localStorage.setItem("user", JSON.stringify({ ...prev, hasMpin: true }));
      } catch {
        /* ignore */
      }
      setOkMsg(changingRef.current ? "MPIN updated successfully" : "MPIN set successfully");
      resetFlow();
      refresh();
    } catch {
      setError("Network error");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handlePinComplete = (code) => {
    if (busyRef.current) return;

    if (step === "current") {
      setCurrentPin(code);
      setPin("");
      setError("");
      setStep("new");
      return;
    }

    if (step === "new") {
      setFirstPin(code);
      setPin("");
      setError("");
      setStep("confirm");
      return;
    }

    if (step === "confirm") {
      if (code !== firstPin) {
        setError("PINs do not match. Try again.");
        setPin("");
        setFirstPin("");
        setStep("new");
        return;
      }
      saveMpin(code);
    }
  };

  const removeMpin = async () => {
    if (busyRef.current) return;
    const mpin = currentPin.replace(/\D/g, "");
    if (!/^\d{4}$/.test(mpin)) {
      setError("Enter your current 4-digit MPIN");
      return;
    }
    if (!password.trim()) {
      setError("Enter your login password to remove MPIN");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`${API()}/api/user/mpin/remove`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ mpin, password: password.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not remove MPIN");
        return;
      }
      setHasMpin(false);
      setHasMpinCache(false);
      setMpinUnlocked(true);
      setOkMsg("MPIN removed");
      resetFlow();
      refresh();
    } catch {
      setError("Network error");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const padKey = `${step}-${error || "ok"}`;

  return (
    <FeaturePageShell>
      <div className="bg-white/95 px-4 py-3 backdrop-blur-md dark:bg-card/95 lg:px-8">
        <TradePageHeader title="App Lock (MPIN)" subtitle="Secure your app with a 4-digit PIN" backHref="/dashboard/profile" />
      </div>

      <FeaturePageBody>
        {loading ? (
          <FeatureLoader label="Loading MPIN settings…" />
        ) : (
          <>
            {okMsg ? <FeatureAlert type="success">{okMsg}</FeatureAlert> : null}

            {step === "idle" ? (
              <FeatureCard>
                <div className="mb-5 flex items-start gap-3">
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Lock className="size-5" />
                  </div>
                  <div>
                    <p className="font-semibold text-zinc-900 dark:text-foreground">
                      {hasMpin ? "MPIN is on" : "Set a 4-digit MPIN"}
                    </p>
                    <p className="mt-1 text-sm text-zinc-500 dark:text-muted-foreground">
                      When you close and reopen the app, you will need this PIN. Numbers are entered on screen — not the keyboard.
                    </p>
                  </div>
                </div>

                {!hasMpin ? (
                  <button type="button" onClick={startSet} className={`${BTN_PRIMARY} flex w-full items-center justify-center gap-2`}>
                    <ShieldCheck className="size-4" />
                    Set MPIN
                  </button>
                ) : (
                  <div className="space-y-2">
                    <button type="button" onClick={startChange} className={`${BTN_PRIMARY} flex w-full items-center justify-center gap-2`}>
                      Change MPIN
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOkMsg("");
                        setError("");
                        setPin("");
                        setCurrentPin("");
                        setPassword("");
                        setStep("remove");
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-3 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 dark:border-red-900/40 dark:bg-zinc-900 dark:hover:bg-red-950/20"
                    >
                      <Trash2 className="size-4" />
                      Remove MPIN
                    </button>
                  </div>
                )}
              </FeatureCard>
            ) : null}

            {(step === "current" || step === "new" || step === "confirm") && (
              <FeatureCard className="px-4 py-6">
                <PinPad
                  key={padKey}
                  value={pin}
                  onChange={setPin}
                  onComplete={handlePinComplete}
                  disabled={busy}
                  error={error}
                  title={
                    step === "current"
                      ? "Current MPIN"
                      : step === "confirm"
                        ? "Confirm MPIN"
                        : changingRef.current
                          ? "New MPIN"
                          : "Create MPIN"
                  }
                  subtitle={
                    step === "current"
                      ? "Enter your existing 4-digit PIN"
                      : step === "confirm"
                        ? "Enter the same PIN again"
                        : "Choose a 4-digit PIN"
                  }
                />
                <button
                  type="button"
                  onClick={resetFlow}
                  disabled={busy}
                  className="mt-6 w-full text-center text-sm font-medium text-zinc-500 disabled:opacity-50"
                >
                  Cancel
                </button>
              </FeatureCard>
            )}

            {step === "remove" ? (
              <FeatureCard className="px-4 py-6">
                <PinPad
                  key={padKey}
                  value={pin}
                  onChange={(v) => {
                    setPin(v);
                    setCurrentPin(v);
                  }}
                  disabled={busy}
                  error={error}
                  title="Remove MPIN"
                  subtitle="Enter current MPIN, then your login password below"
                />
                <label className={`mt-4 block ${LABEL_CLASS}`}>
                  Login password
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={`mt-1.5 ${INPUT_CLASS}`}
                    placeholder="Your account password"
                  />
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={removeMpin}
                  className="mt-4 flex w-full items-center justify-center rounded-xl bg-red-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Remove MPIN
                </button>
                <button type="button" onClick={resetFlow} disabled={busy} className="mt-3 w-full text-center text-sm font-medium text-zinc-500">
                  Cancel
                </button>
              </FeatureCard>
            ) : null}
          </>
        )}
      </FeaturePageBody>
    </FeaturePageShell>
  );
}

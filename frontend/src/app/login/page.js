"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence } from "framer-motion";
import { Eye, EyeOff, Lock, Mail, Phone } from "lucide-react";
import {
  AuthShell,
  AuthField,
  AuthError,
  AuthSubmitButton,
  AuthFooterLink,
  AuthSegment,
} from "@/components/auth/AuthShell";
import AuthSuccessScreen from "@/components/auth/AuthSuccessScreen";
import { getClientApiBase } from "@/lib/apiBase";
import { getClientPublicIp } from "@/lib/clientPublicIp";
import { getDeviceFingerprint } from "@/lib/deviceFingerprint";
import { getHomePathForRole, validateStoredSession } from "@/lib/authSession";
import { unlockAfterPasswordLogin } from "@/lib/mpinSession";

const LOGIN_MODES = [
  { id: "id", label: "Client ID / Email" },
  { id: "phone", label: "Phone Number" },
];

export default function LoginPage() {
  const router = useRouter();
  const [loginMode, setLoginMode] = useState("id");
  const [emailOrPhone, setEmailOrPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [error, setError] = useState("");
  const [showSuccess, setShowSuccess] = useState(false);
  const [redirectPath, setRedirectPath] = useState("/dashboard/watchlist");
  const [loginOtpStep, setLoginOtpStep] = useState(false);
  const [loginOtp, setLoginOtp] = useState("");
  const [loginChallengeId, setLoginChallengeId] = useState(null);
  const [loginPhone, setLoginPhone] = useState("");

  const canSubmit = useMemo(() => {
    if (!password) return false;
    if (loginMode === "phone") {
      const digits = emailOrPhone.replace(/\D/g, "");
      return digits.length >= 10;
    }
    return emailOrPhone.trim().length > 0;
  }, [emailOrPhone, password, loginMode]);

  useEffect(() => {
    try {
      const reason = sessionStorage.getItem("logout_reason");
      if (reason) {
        setError(reason);
        sessionStorage.removeItem("logout_reason");
      }
    } catch {
      /* ignore */
    }
    let cancelled = false;
    validateStoredSession().then((session) => {
      if (cancelled) return;
      if (session?.user?.role) {
        router.replace(getHomePathForRole(session.user.role));
        return;
      }
      setCheckingSession(false);
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    const identifier = emailOrPhone.trim();
    if (loginMode === "phone") {
      const digits = identifier.replace(/\D/g, "");
      const phoneNorm = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
      if (phoneNorm.length !== 10) {
        setError("Enter a valid 10-digit mobile number");
        return;
      }
    } else if (!identifier) {
      setError("Email or client ID is required");
      return;
    }
    if (!password) {
      setError("Password is required");
      return;
    }
    const payloadId =
      loginMode === "phone"
        ? (() => {
            const digits = identifier.replace(/\D/g, "");
            const phoneNorm = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
            return phoneNorm;
          })()
        : identifier;

    setIsSubmitting(true);
    let shouldStayStuck = false;
    try {
      const internetIp = await getClientPublicIp();
      const deviceFp = getDeviceFingerprint();
      const res = await fetch(`${getClientApiBase()}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          emailOrPhone: payloadId,
          password,
          ...(internetIp ? { internetIp } : {}),
          ...(deviceFp ? { deviceFp } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.stuck) {
        shouldStayStuck = true;
        return;
      }
      if (!res.ok) {
        setError(data.error || "Login failed. Please try again.");
        return;
      }
      if (data.requiresOtp) {
        setLoginOtpStep(true);
        setLoginChallengeId(data.challengeId);
        setLoginPhone(data.phone || (loginMode === "phone" ? payloadId : ""));
        if (data.devOtp) setLoginOtp(String(data.devOtp));
        setError("");
        return;
      }
      if (data.token) {
        if (typeof window !== "undefined") {
          localStorage.setItem("token", data.token);
          localStorage.setItem("user", JSON.stringify(data.user));
          unlockAfterPasswordLogin(data.user);
          if (data.user?.role === "distributor") {
            localStorage.setItem("distributor_token", data.token);
            localStorage.setItem(
              "distributor_user",
              JSON.stringify({
                id: data.user.id,
                name: data.user.name,
                email: data.user.email,
                phone: data.user.phone,
                role: "distributor",
                code: data.user.code || data.user.ownReferCode || null,
              })
            );
          }
        }
        const role = data.user?.role;
        let path = "/dashboard/watchlist";
        if (role === "admin" || role === "super_admin") path = "/admin";
        else if (role === "sales") path = "/sales-panel";
        else if (role === "rm") path = "/rm-panel";
        else if (role === "distributor") path = "/distributor";
        setRedirectPath(path);
        setShowSuccess(true);
      }
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      if (!shouldStayStuck) {
        setIsSubmitting(false);
      }
    }
  };

  const finishLoginWithOtp = async (e) => {
    e.preventDefault();
    setError("");
    if (!loginOtp.trim()) {
      setError("Enter the verification code from SMS.");
      return;
    }
    const identifier = emailOrPhone.trim();
    const payloadId =
      loginMode === "phone"
        ? (() => {
            const digits = identifier.replace(/\D/g, "");
            return digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
          })()
        : identifier;

    setIsSubmitting(true);
    try {
      const internetIp = await getClientPublicIp();
      const deviceFp = getDeviceFingerprint();
      const res = await fetch(`${getClientApiBase()}/api/auth/login/verify-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          emailOrPhone: payloadId,
          password,
          phone: loginPhone || payloadId,
          otp: loginOtp.trim(),
          challengeId: loginChallengeId,
          ...(internetIp ? { internetIp } : {}),
          ...(deviceFp ? { deviceFp } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Invalid verification code.");
        return;
      }
      if (data.token) {
        localStorage.setItem("token", data.token);
        localStorage.setItem("user", JSON.stringify(data.user));
        unlockAfterPasswordLogin(data.user);
        const role = data.user?.role;
        let path = "/dashboard/watchlist";
        if (role === "admin" || role === "super_admin") path = "/admin";
        else if (role === "sales") path = "/sales-panel";
        else if (role === "rm") path = "/rm-panel";
        else if (role === "distributor") path = "/distributor";
        setRedirectPath(path);
        setShowSuccess(true);
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <AnimatePresence mode="wait">
      {showSuccess ? (
        <AuthSuccessScreen
          key="success"
          title="Welcome back!"
          message="You're signed in. Redirecting to your dashboard…"
          autoRedirectMs={2200}
          onComplete={() => router.replace(redirectPath)}
        />
      ) : (
        <AuthShell
          key="form"
          title="Welcome Back"
          subtitle={
            loginOtpStep
              ? `Enter the code sent to +91 ${String(loginPhone || "").replace(/\D/g, "").slice(-10)}`
              : "Sign in to your account to continue"
          }
          footer={
            <>
              Don&apos;t have an account?{" "}
              <AuthFooterLink href="/signup">Sign Up</AuthFooterLink>
            </>
          }
        >
          <AuthError message={error} />

          {!loginOtpStep ? (
            <AuthSegment
              options={LOGIN_MODES}
              value={loginMode}
              onChange={(id) => {
                setLoginMode(id);
                setEmailOrPhone("");
                setError("");
              }}
            />
          ) : null}

          <form onSubmit={loginOtpStep ? finishLoginWithOtp : handleSubmit}>
            {loginOtpStep ? (
              <>
                <AuthField
                  id="loginOtp"
                  hideLabel
                  required
                  type="text"
                  inputMode="numeric"
                  value={loginOtp}
                  onChange={(e) => setLoginOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="Verification code"
                  autoComplete="one-time-code"
                />
                <button
                  type="button"
                  className="mb-3 w-full text-center text-xs font-medium text-muted-foreground hover:text-primary"
                  onClick={() => {
                    setLoginOtpStep(false);
                    setLoginOtp("");
                    setError("");
                  }}
                >
                  Back to sign in
                </button>
                <AuthSubmitButton loading={isSubmitting} loadingText="Verifying…" disabled={!loginOtp.trim()}>
                  Verify &amp; Sign In
                </AuthSubmitButton>
              </>
            ) : (
            <>
            {loginMode === "phone" ? (
              <AuthField
                id="phone"
                hideLabel
                required
                type="tel"
                value={emailOrPhone}
                onChange={(e) => setEmailOrPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="Phone number"
                autoComplete="tel-national"
                leading={<Phone className="size-[18px]" strokeWidth={2} />}
              />
            ) : (
              <AuthField
                id="userId"
                hideLabel
                required
                type="text"
                value={emailOrPhone}
                onChange={(e) => setEmailOrPhone(e.target.value)}
                placeholder="Email or Client ID"
                autoComplete="username"
                leading={<Mail className="size-[18px]" strokeWidth={2} />}
              />
            )}

            <AuthField
              id="password"
              hideLabel
              required
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoComplete="current-password"
              leading={<Lock className="size-[18px]" strokeWidth={2} />}
              trailing={
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  className="text-muted-foreground hover:text-primary"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
                </button>
              }
            />

            <div className="auth-row-between">
              <Link href="#" className="auth-forgot">
                Forgot Password?
              </Link>
            </div>

            <AuthSubmitButton loading={isSubmitting} loadingText="Signing in…" disabled={!canSubmit}>
              Sign In
            </AuthSubmitButton>
            </>
            )}
          </form>
        </AuthShell>
      )}
    </AnimatePresence>
  );
}
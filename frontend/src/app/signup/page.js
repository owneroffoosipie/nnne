"use client";

import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence } from "framer-motion";
import { Eye, EyeOff, Lock, Mail, User } from "lucide-react";
import {
  AuthShell,
  AuthField,
  AuthError,
  AuthSubmitButton,
  AuthFooterLink,
} from "@/components/auth/AuthShell";
import AuthSuccessScreen from "@/components/auth/AuthSuccessScreen";
import { getClientApiBase } from "@/lib/apiBase";
import { getClientPublicIp } from "@/lib/clientPublicIp";
import { getDeviceFingerprint } from "@/lib/deviceFingerprint";

export default function SignupPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      }
    >
      <SignupPageInner />
    </Suspense>
  );
}

function SignupPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [autoLogin, setAutoLogin] = useState(false);
  const [error, setError] = useState("");
  const [signupOtpRequired, setSignupOtpRequired] = useState(false);
  const [otpLength, setOtpLength] = useState(4);
  const [step, setStep] = useState("form");
  const [otpCode, setOtpCode] = useState("");
  const [challengeId, setChallengeId] = useState(null);
  const [resendSec, setResendSec] = useState(0);

  useEffect(() => {
    fetch(`${getClientApiBase()}/api/auth/otp/config`)
      .then((r) => r.json())
      .then((d) => {
        setSignupOtpRequired(!!d.signupOtp);
        setOtpLength(Number(d.otpLength) || 4);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (resendSec <= 0) return;
    const id = setInterval(() => setResendSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [resendSec]);

  useEffect(() => {
    const code =
      searchParams.get("ref") ||
      searchParams.get("dist") ||
      searchParams.get("code");
    if (code) setReferralCode(String(code).trim().toUpperCase());
  }, [searchParams]);

  const validateDetails = () => {
    if (!firstName.trim()) {
      setError("First name is required");
      return null;
    }
    if (!lastName.trim()) {
      setError("Last name is required");
      return null;
    }
    if (!email.trim()) {
      setError("Email is required");
      return null;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email address");
      return null;
    }
    const digits = phone.replace(/\D/g, "");
    const phoneNorm = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
    if (phoneNorm.length !== 10) {
      setError("Enter a valid 10-digit mobile number");
      return null;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return null;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters");
      return null;
    }
    return phoneNorm;
  };

  const sendSignupOtp = async (phoneNorm) => {
    const internetIp = await getClientPublicIp();
    const res = await fetch(`${getClientApiBase()}/api/auth/otp/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        purpose: "signup",
        phone: phoneNorm,
        ...(internetIp ? { internetIp } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Could not send verification code.");
      if (data.retryAfterSec) setResendSec(Number(data.retryAfterSec) || 0);
      return false;
    }
    setChallengeId(data.challengeId);
    setResendSec(Number(data.cooldownSec) || 60);
    if (data.devOtp) setOtpCode(String(data.devOtp));
    setError("");
    return true;
  };

  const completeSignup = async (phoneNorm, otpVerificationToken = null) => {
    const name = `${firstName.trim()} ${lastName.trim()}`.trim();
    setIsSubmitting(true);
    const internetIp = await getClientPublicIp();
    const deviceFp = getDeviceFingerprint();
    const payload = {
      name,
      email: email.trim().toLowerCase(),
      phone: String(phoneNorm),
      password,
    };
    if (internetIp) payload.internetIp = internetIp;
    if (deviceFp) payload.deviceFp = deviceFp;
    if (referralCode.trim()) payload.inviteCode = referralCode.trim().toUpperCase();
    if (otpVerificationToken) payload.otpVerificationToken = otpVerificationToken;

    let shouldStayStuck = false;
    try {
      const res = await fetch(`${getClientApiBase()}/api/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (data.stuck) {
        shouldStayStuck = true;
        return;
      }
      if (!res.ok) {
        setError(data.error || "Could not create account. Please try again.");
        return;
      }
      if (data.token && typeof window !== "undefined") {
        localStorage.setItem("token", data.token);
        localStorage.setItem("user", JSON.stringify(data.user));
        setAutoLogin(true);
        setShowSuccess(true);
        return;
      }
      setAutoLogin(false);
      setShowSuccess(true);
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      if (!shouldStayStuck) {
        setIsSubmitting(false);
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    const phoneNorm = validateDetails();
    if (!phoneNorm) return;

    if (signupOtpRequired && step === "form") {
      setIsSubmitting(true);
      const ok = await sendSignupOtp(phoneNorm);
      setIsSubmitting(false);
      if (ok) setStep("otp");
      return;
    }

    if (signupOtpRequired && step === "otp") {
      if (!otpCode.trim() || otpCode.replace(/\D/g, "").length < otpLength) {
        setError(`Enter the ${otpLength}-digit code from SMS.`);
        return;
      }
      setIsSubmitting(true);
      try {
        const res = await fetch(`${getClientApiBase()}/api/auth/otp/verify`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            purpose: "signup",
            phone: phoneNorm,
            otp: otpCode.trim(),
            challengeId,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error || "Invalid verification code.");
          setIsSubmitting(false);
          return;
        }
        await completeSignup(phoneNorm, data.verificationToken);
      } catch {
        setError("Network error. Please try again.");
        setIsSubmitting(false);
      }
      return;
    }

    await completeSignup(phoneNorm);
  };

  const successMessage = autoLogin
    ? "Your account is ready. Redirecting to your dashboard…"
    : "Your account is pending admin approval. You can sign in after an admin approves it.";

  return (
    <AnimatePresence mode="wait">
      {showSuccess ? (
        <AuthSuccessScreen
          key="success"
          title={autoLogin ? "Account created!" : "You're all set!"}
          message={successMessage}
          primaryHref={autoLogin ? undefined : "/login"}
          primaryLabel="Sign in"
          secondaryHref={autoLogin ? undefined : "/"}
          secondaryLabel="Back to home"
          autoRedirectMs={autoLogin ? 2400 : undefined}
          onComplete={autoLogin ? () => router.replace("/dashboard/watchlist") : undefined}
        />
      ) : (
        <AuthShell
          key="form"
          title="Create Account"
          subtitle={
            step === "otp"
              ? `Enter the ${otpLength}-digit code sent to +91 ${phone.replace(/\D/g, "").slice(-10)}`
              : "Sign up to start trading across all markets"
          }
          footer={
            <>
              Already have an account?{" "}
              <AuthFooterLink href="/login">Sign In</AuthFooterLink>
            </>
          }
        >
          <AuthError message={error} />

          <form onSubmit={handleSubmit}>
            {step === "otp" ? (
              <>
                <AuthField
                  id="signupOtp"
                  hideLabel
                  required
                  type="text"
                  inputMode="numeric"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, otpLength))}
                  placeholder={`${otpLength}-digit code`}
                  autoComplete="one-time-code"
                />
                <p className="mb-3 text-center text-xs text-muted-foreground">
                  {resendSec > 0 ? (
                    <>Resend available in {resendSec}s</>
                  ) : (
                    <button
                      type="button"
                      className="font-semibold text-primary"
                      onClick={async () => {
                        const phoneNorm = validateDetails();
                        if (!phoneNorm) return;
                        setIsSubmitting(true);
                        await sendSignupOtp(phoneNorm);
                        setIsSubmitting(false);
                      }}
                    >
                      Resend code
                    </button>
                  )}
                </p>
                <button
                  type="button"
                  className="mb-3 w-full text-center text-xs font-medium text-muted-foreground hover:text-primary"
                  onClick={() => {
                    setStep("form");
                    setOtpCode("");
                    setError("");
                  }}
                >
                  Edit details
                </button>
                <AuthSubmitButton loading={isSubmitting} loadingText="Creating account…">
                  Verify &amp; Sign Up
                </AuthSubmitButton>
              </>
            ) : (
            <>
            <div className="auth-field-row">
              <AuthField
                id="firstName"
                hideLabel
                required
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="First name"
                autoComplete="given-name"
                leading={<User className="size-[18px]" strokeWidth={2} />}
              />
              <AuthField
                id="lastName"
                hideLabel
                required
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Last name"
                autoComplete="family-name"
                leading={<User className="size-[18px]" strokeWidth={2} />}
              />
            </div>

            <AuthField
              id="email"
              hideLabel
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              autoComplete="email"
              leading={<Mail className="size-[18px]" strokeWidth={2} />}
            />

            <AuthField
              id="phone"
              hideLabel
              required
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
              placeholder="10-digit phone"
              prefix="+91"
              autoComplete="tel-national"
              maxLength={10}
            />

            <AuthField
              id="password"
              hideLabel
              required
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoComplete="new-password"
              minLength={6}
              leading={<Lock className="size-[18px]" strokeWidth={2} />}
              trailing={
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  className="text-muted-foreground hover:text-primary"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
                </button>
              }
            />

            <AuthField
              id="confirmPassword"
              hideLabel
              required
              type={showConfirmPassword ? "text" : "password"}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm password"
              autoComplete="new-password"
              minLength={6}
              leading={<Lock className="size-[18px]" strokeWidth={2} />}
              trailing={
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((p) => !p)}
                  className="text-muted-foreground hover:text-primary"
                  aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                >
                  {showConfirmPassword ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
                </button>
              }
            />

            <AuthField
              id="referralCode"
              hideLabel
              type="text"
              value={referralCode}
              onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
              placeholder="Referral code (optional)"
              autoComplete="off"
            />

            <AuthSubmitButton loading={isSubmitting} loadingText={signupOtpRequired ? "Sending code…" : "Creating account…"}>
              {signupOtpRequired ? "Continue" : "Sign Up"}
            </AuthSubmitButton>
            </>
            )}
          </form>
        </AuthShell>
      )}
    </AnimatePresence>
  );
}

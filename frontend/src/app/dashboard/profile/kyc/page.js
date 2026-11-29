"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAppType } from "@/context/AppSettingsContext";
import { IdCard, Loader2, CheckCircle2, Upload, X } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import {
  BTN_PRIMARY,
  FeatureAlert,
  FeatureCard,
  FeaturePageBody,
  FeaturePageShell,
  INPUT_CLASS,
  LABEL_CLASS,
  TradePageHeader,
} from "@/components/FeaturePageUi";

const API_BASE = "";

const FileInput = ({ label, value, onChange, error }) => (
  <div>
    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[#8E95A1]">{label}</label>
    <label className="flex min-h-[100px] w-full cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-200 bg-zinc-50/50 transition-colors hover:bg-zinc-100/50 dark:border-zinc-700 dark:bg-zinc-900/40">
      <input type="file" accept="image/*" className="hidden" onChange={(e) => onChange(e.target.files?.[0])} />
      {value ? (
        <div className="relative p-2">
          <img src={URL.createObjectURL(value)} alt="Preview" className="max-h-24 rounded object-contain" />
          <button
            type="button"
            onClick={(e) => { e.preventDefault(); onChange(null); }}
            className="absolute -top-1 -right-1 size-5 rounded-full bg-red-500 text-white flex items-center justify-center"
          >
            <X className="size-3" />
          </button>
        </div>
      ) : (
        <div className="flex flex-col items-center py-4 text-zinc-500">
          <Upload className="size-8 mb-2" />
          <span className="text-xs font-medium">Tap to upload image</span>
        </div>
      )}
    </label>
    {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
  </div>
);

export default function KycPage() {
  const router = useRouter();
  const appType = useAppType();
  const [kycStatus, setKycStatus] = useState(null);
  const [fullName, setFullName] = useState("");
  const [aadhaarFront, setAadhaarFront] = useState(null);
  const [aadhaarBack, setAadhaarBack] = useState(null);
  const [pan, setPan] = useState(null);
  const [selfie, setSelfie] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [error, setError] = useState("");
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";

  useEffect(() => {
    if (appType === "paper") router.replace("/dashboard/profile");
  }, [appType, router]);

  useEffect(() => {
    if (!token) return;
    fetch(`${API_BASE}/api/user/kyc-status`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => safeJson(r, {}))
      .then((d) => setKycStatus(d.status || "none"));
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const name = String(fullName || "").trim();
    if (!name) {
      setError("Full name is required");
      return;
    }
    if (!aadhaarFront) {
      setError("Aadhaar front image is required");
      return;
    }
    if (!aadhaarBack) {
      setError("Aadhaar back image is required");
      return;
    }
    if (!pan) {
      setError("PAN image is required");
      return;
    }
    if (!selfie) {
      setError("Selfie image is required");
      return;
    }
    setSubmitting(true);
    setError("");
    setSubmitSuccess(false);
    try {
      const formData = new FormData();
      formData.append("name", name);
      formData.append("aadhaarFront", aadhaarFront);
      formData.append("aadhaarBack", aadhaarBack);
      formData.append("pan", pan);
      formData.append("selfie", selfie);
      const res = await fetch(`${API_BASE}/api/user/kyc-submit`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        setError(data.error || "Failed to submit KYC");
        return;
      }
      setSubmitSuccess(true);
      setKycStatus("pending");
      setFullName("");
      setAadhaarFront(null);
      setAadhaarBack(null);
      setPan(null);
      setSelfie(null);
    } catch {
      setError("Network error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FeaturePageShell>
      <TradePageHeader title="KYC Verification" subtitle="Required for withdrawals" backHref="/dashboard/profile" />
      <FeaturePageBody>
        {kycStatus === "verified" ? (
          <FeatureCard className="text-center">
            <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-full bg-emerald-500/10">
              <CheckCircle2 className="size-8 text-emerald-600" />
            </div>
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">KYC Verified</h2>
            <p className="mt-2 text-sm text-zinc-500">Your identity has been verified. You can withdraw funds.</p>
          </FeatureCard>
        ) : submitSuccess ? (
          <FeatureCard className="text-center">
            <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-full bg-amber-500/10">
              <IdCard className="size-8 text-amber-600" />
            </div>
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">Under approval</h2>
            <p className="mt-2 text-sm text-zinc-500">Your KYC has been submitted. We will verify and notify you.</p>
            <Link href="/dashboard/profile" className={`${BTN_PRIMARY} mt-6`}>
              Back to Profile
            </Link>
          </FeatureCard>
        ) : kycStatus === "pending" ? (
          <FeatureCard className="text-center">
            <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-full bg-amber-500/10">
              <IdCard className="size-8 text-amber-600" />
            </div>
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">Under approval</h2>
            <p className="mt-2 text-sm text-zinc-500">Your KYC is pending verification.</p>
          </FeatureCard>
        ) : (
          <FeatureCard>
            <div className="mb-6 flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <IdCard className="size-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">Complete KYC</h2>
                <p className="text-sm text-zinc-500">Submit documents for verification.</p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className={LABEL_CLASS}>
                  Full name (as per Aadhaar) <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className={INPUT_CLASS}
                />
              </div>

              <FileInput label="Aadhaar front *" value={aadhaarFront} onChange={setAadhaarFront} />
              <FileInput label="Aadhaar back *" value={aadhaarBack} onChange={setAadhaarBack} />
              <FileInput label="PAN card *" value={pan} onChange={setPan} />
              <FileInput label="Selfie *" value={selfie} onChange={setSelfie} />

              {error ? <FeatureAlert>{error}</FeatureAlert> : null}

              <button type="submit" disabled={submitting} className={BTN_PRIMARY}>
                {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
                {submitting ? "Submitting…" : "Submit KYC"}
              </button>
            </form>
          </FeatureCard>
        )}
      </FeaturePageBody>
    </FeaturePageShell>
  );
}

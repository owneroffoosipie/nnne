"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, Loader2, QrCode, Save, Upload } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getDistributorToken } from "@/lib/panelSession";
import { getImageUrl } from "@/lib/imageUrl";

const API_BASE = "";
const token = () => getDistributorToken();

export default function DistributorPaymentQrPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [referralLink, setReferralLink] = useState("");
  const [permissionEnabled, setPermissionEnabled] = useState(false);
  const [forceAdmin, setForceAdmin] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [upiId, setUpiId] = useState("");
  const [label, setLabel] = useState("");
  const [qrUrl, setQrUrl] = useState("");
  const [code, setCode] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/distributor/payment-qr`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Failed to load payment QR");
      const pq = data.paymentQr || {};
      setPermissionEnabled(!!pq.permissionEnabled);
      setForceAdmin(!!pq.forceAdmin);
      setEnabled(!!pq.enabled);
      setUpiId(pq.upiId || "");
      setLabel(pq.label || "");
      setQrUrl(pq.qrUrl || "");
      setCode(data.distributor?.code || "");
      const path = data.referralLink || (data.distributor?.code ? `/signup?ref=${data.distributor.code}` : "");
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      setReferralLink(path ? `${origin}${path}` : "");
    } catch (err) {
      setError(err.message || "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const copyLink = async () => {
    if (!referralLink) return;
    try {
      await navigator.clipboard.writeText(referralLink);
      setSuccess("Referral link copied");
    } catch {
      setError("Could not copy link");
    }
  };

  const uploadQr = async (file) => {
    if (!file) return;
    setUploading(true);
    setError("");
    setSuccess("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`${API_BASE}/api/distributor/upload/payment-qr`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token()}` },
        body: fd,
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Upload failed");
      setQrUrl(data.url || data.paymentQr?.qrUrl || "");
      setSuccess("QR uploaded");
    } catch (err) {
      setError(err.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const res = await fetch(`${API_BASE}/api/distributor/payment-qr`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token()}`,
        },
        body: JSON.stringify({
          upiId: upiId.trim(),
          label: label.trim(),
          qrUrl: qrUrl.trim(),
          enabled,
        }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Save failed");
      const pq = data.paymentQr || {};
      setForceAdmin(!!pq.forceAdmin);
      setEnabled(!!pq.enabled);
      setUpiId(pq.upiId || "");
      setLabel(pq.label || "");
      setQrUrl(pq.qrUrl || "");
      setSuccess("Payment QR saved");
    } catch (err) {
      setError(err.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-zinc-900 dark:text-foreground">Payment QR</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Users who join with your referral code will see this QR when depositing (if Admin allows it).
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
          {success}
        </div>
      )}

      <div className="rounded-xl border border-zinc-200 bg-card p-5 dark:border-border space-y-3">
        <p className="text-xs font-bold uppercase tracking-wide text-zinc-500">Your referral link</p>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <code className="flex-1 break-all rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs dark:border-border dark:bg-zinc-900">
            {referralLink || "—"}
          </code>
          <button
            type="button"
            onClick={copyLink}
            disabled={!referralLink}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-sm font-semibold hover:bg-zinc-50 disabled:opacity-50 dark:border-border"
          >
            <Copy className="size-4" /> Copy
          </button>
        </div>
        {code ? (
          <p className="text-xs text-zinc-500">
            Code: <span className="font-mono font-semibold text-primary">{code}</span>
          </p>
        ) : null}
      </div>

      {!permissionEnabled ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="flex items-start gap-3">
            <QrCode className="mt-0.5 size-5 shrink-0" />
            <div>
              <p className="font-semibold">QR permission disabled</p>
              <p className="mt-1 text-amber-700/90 dark:text-amber-300/80">
                Ask Admin to enable “Allow custom payment QR” for your distributor account. Until then,
                your referred users see the Admin default QR.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={save} className="rounded-xl border border-zinc-200 bg-card p-5 dark:border-border space-y-4">
          {forceAdmin ? (
            <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-sm text-sky-800 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-200">
              Admin is forcing the default Admin QR for your referred users. You can still update your
              QR on file, but it will not show until Admin turns off the override.
            </div>
          ) : null}
          <label className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">Show my QR to referred users</p>
              <p className="text-xs text-zinc-500">When off, Admin default payment methods are used.</p>
            </div>
            <input
              type="checkbox"
              checked={enabled}
              disabled={forceAdmin}
              onChange={(e) => setEnabled(e.target.checked)}
              className="size-4 rounded accent-primary disabled:opacity-40"
            />
          </label>

          <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
            Display label
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Broker UPI"
              className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-900"
            />
          </label>

          <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
            UPI ID
            <input
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="name@upi"
              required
              className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-900"
            />
          </label>

          <div>
            <p className="mb-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-300">QR image</p>
            <div className="flex flex-wrap items-center gap-4">
              {qrUrl ? (
                <img
                  src={getImageUrl(qrUrl)}
                  alt="Payment QR"
                  className="size-28 rounded-xl border border-zinc-200 bg-white object-contain p-2 dark:border-border"
                />
              ) : (
                <div className="flex size-28 items-center justify-center rounded-xl border border-dashed border-zinc-300 text-xs text-zinc-400">
                  No QR
                </div>
              )}
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-sm font-semibold hover:bg-zinc-50 dark:border-border">
                {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
                {uploading ? "Uploading…" : qrUrl ? "Change QR" : "Upload QR"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => uploadQr(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            {saving ? "Saving…" : "Save payment QR"}
          </button>
        </form>
      )}
    </div>
  );
}

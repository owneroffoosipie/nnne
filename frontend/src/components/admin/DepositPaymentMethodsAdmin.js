"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getImageUrl } from "@/lib/imageUrl";

const API_URL = "";

function newId() {
  return `dp_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function parseUpiFromSettings(s) {
  try {
    const arr = JSON.parse(s.deposit_upi_accounts || "[]");
    if (Array.isArray(arr) && arr.length) {
      return arr.map((row, i) => ({
        id: row.id || newId(),
        label: row.label || `UPI ${i + 1}`,
        upiId: row.upiId || row.upi_id || "",
        qrUrl: row.qrUrl || row.qr_url || "",
        enabled: row.enabled !== false && row.enabled !== "0",
      }));
    }
  } catch {}
  if (s.upi_id?.trim()) {
    return [{
      id: newId(),
      label: "UPI",
      upiId: s.upi_id || "",
      qrUrl: s.payment_qr_url || "",
      enabled: true,
    }];
  }
  return [];
}

function parseBankFromSettings(s) {
  try {
    const arr = JSON.parse(s.deposit_bank_accounts || "[]");
    if (Array.isArray(arr) && arr.length) {
      return arr.map((row, i) => ({
        id: row.id || newId(),
        label: row.label || `Bank ${i + 1}`,
        accountName: row.accountName || row.account_name || "",
        accountNumber: row.accountNumber || row.account_number || "",
        ifsc: row.ifsc || "",
        bankName: row.bankName || row.bank_name || "",
        branch: row.branch || "",
        enabled: row.enabled !== false && row.enabled !== "0",
      }));
    }
  } catch {}
  if (s.bank_account_number?.trim() || s.bank_ifsc?.trim()) {
    return [{
      id: newId(),
      label: "Bank account",
      accountName: s.bank_account_name || "",
      accountNumber: s.bank_account_number || "",
      ifsc: s.bank_ifsc || "",
      bankName: s.bank_name || "",
      branch: s.bank_branch || "",
      enabled: true,
    }];
  }
  return [];
}

function parseUsdtFromSettings(s) {
  try {
    const raw = JSON.parse(s.deposit_usdt_config || "{}");
    const rate = Number(raw.exchangeRate ?? raw.exchange_rate ?? 0);
    return {
      enabled: raw.enabled === true || raw.enabled === "1" || raw.enabled === 1,
      walletAddress: raw.walletAddress || raw.wallet_address || "",
      network: raw.network || "TRC20",
      exchangeRate: Number.isFinite(rate) ? String(rate) : "",
      label: raw.label || "USDT",
    };
  } catch {
    return { enabled: false, walletAddress: "", network: "TRC20", exchangeRate: "", label: "USDT" };
  }
}

function Field({ label, hint, children }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-semibold text-zinc-600">{label}</span>
      {hint && <p className="text-[11px] text-zinc-400">{hint}</p>}
      {children}
    </label>
  );
}

function Input(props) {
  return (
    <input
      {...props}
      className={`w-full rounded-lg border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900/80 px-3 py-2.5 text-sm text-zinc-900 dark:text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 disabled:bg-zinc-50 dark:disabled:bg-zinc-800 ${props.className || ""}`}
    />
  );
}

function QrUploader({ token, value, onChange }) {
  const [uploading, setUploading] = useState(false);
  const upload = async (file) => {
    if (!file || !token) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`${API_URL}/api/admin/upload/qr`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await safeJson(res, {});
      if (res.ok && data.url) onChange(data.url);
    } catch {}
    setUploading(false);
  };
  return (
    <div className="flex items-center gap-3">
      {value ? (
        <img src={getImageUrl(value)} alt="QR" className="size-16 rounded-lg border object-contain bg-white p-1" />
      ) : (
        <div className="flex size-16 items-center justify-center rounded-lg border border-dashed text-xs text-zinc-400">QR</div>
      )}
      <label className="cursor-pointer rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium hover:bg-zinc-50">
        {uploading ? "Uploading…" : value ? "Change QR" : "Upload QR"}
        <input type="file" accept="image/*" className="hidden" disabled={uploading} onChange={(e) => upload(e.target.files?.[0])} />
      </label>
      {value && (
        <button type="button" onClick={() => onChange("")} className="text-xs text-red-500 hover:underline">Remove</button>
      )}
    </div>
  );
}

export default function DepositPaymentMethodsAdmin({ token, showMsg, patchSettings, saving, setSaving }) {
  const [loading, setLoading] = useState(true);
  const [upiAccounts, setUpiAccounts] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [usdt, setUsdt] = useState({ enabled: false, walletAddress: "", network: "TRC20", exchangeRate: "", label: "USDT" });
  const [brokerQrMode, setBrokerQrMode] = useState("broker_preferred");

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    fetch(`${API_URL}/api/admin/settings`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => safeJson(r, {}))
      .then((d) => {
        const s = d.settings || {};
        setUpiAccounts(parseUpiFromSettings(s));
        setBankAccounts(parseBankFromSettings(s));
        setUsdt(parseUsdtFromSettings(s));
        setBrokerQrMode(
          String(s.broker_qr_resolution_mode || "broker_preferred").toLowerCase() === "admin_only"
            ? "admin_only"
            : "broker_preferred"
        );
      })
      .catch(() => showMsg("error", "Failed to load payment methods"))
      .finally(() => setLoading(false));
  }, [token, showMsg]);

  const patchUpi = (idx, key, val) => {
    setUpiAccounts((prev) => prev.map((row, i) => (i === idx ? { ...row, [key]: val } : row)));
  };
  const patchBank = (idx, key, val) => {
    setBankAccounts((prev) => prev.map((row, i) => (i === idx ? { ...row, [key]: val } : row)));
  };

  const save = async () => {
    const upiPayload = upiAccounts
      .filter((a) => String(a.upiId || "").trim())
      .map((a) => ({
        id: a.id || newId(),
        label: String(a.label || "UPI").trim() || "UPI",
        upiId: String(a.upiId).trim(),
        qrUrl: String(a.qrUrl || "").trim(),
        enabled: a.enabled !== false,
      }));
    const bankPayload = bankAccounts
      .filter((a) => String(a.accountNumber || "").trim() || String(a.ifsc || "").trim())
      .map((a) => ({
        id: a.id || newId(),
        label: String(a.label || "Bank account").trim() || "Bank account",
        accountName: String(a.accountName || "").trim(),
        accountNumber: String(a.accountNumber || "").trim(),
        ifsc: String(a.ifsc || "").trim(),
        bankName: String(a.bankName || "").trim(),
        branch: String(a.branch || "").trim(),
        enabled: a.enabled !== false,
      }));
    const rate = Number(usdt.exchangeRate);
    if (usdt.enabled) {
      if (!String(usdt.walletAddress || "").trim()) {
        showMsg("error", "USDT wallet address is required when USDT is enabled.");
        return;
      }
      if (!Number.isFinite(rate) || rate <= 0) {
        showMsg("error", "USDT exchange rate must be greater than 0.");
        return;
      }
    }
    const firstUpi = upiPayload.find((a) => a.enabled) || upiPayload[0];
    const firstBank = bankPayload.find((a) => a.enabled) || bankPayload[0];
    setSaving(true);
    try {
      const ok = await patchSettings({
        deposit_upi_accounts: JSON.stringify(upiPayload),
        deposit_bank_accounts: JSON.stringify(bankPayload),
        deposit_usdt_config: JSON.stringify({
          enabled: !!usdt.enabled,
          walletAddress: String(usdt.walletAddress || "").trim(),
          network: String(usdt.network || "TRC20").trim() || "TRC20",
          exchangeRate: rate > 0 ? rate : 0,
          label: String(usdt.label || "USDT").trim() || "USDT",
        }),
        broker_qr_resolution_mode: brokerQrMode,
        upi_id: firstUpi?.upiId || "",
        payment_qr_url: firstUpi?.qrUrl || "",
        bank_account_name: firstBank?.accountName || "",
        bank_account_number: firstBank?.accountNumber || "",
        bank_ifsc: firstBank?.ifsc || "",
        bank_branch: firstBank?.branch || "",
        bank_name: firstBank?.bankName || "",
      });
      if (ok) showMsg("success", "Payment methods saved.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-4">
        <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">Broker QR override</h2>
        <p className="text-sm text-zinc-500">
          Control whether linked broker/distributor QRs can replace Admin UPI for referred users.
          Per-broker permission is managed under Admin → Distributors.
        </p>
        <div className="space-y-2">
          <label className="flex items-start gap-3 rounded-lg border border-zinc-200 p-3 dark:border-border cursor-pointer">
            <input
              type="radio"
              name="broker-qr-mode"
              className="mt-1 accent-primary"
              checked={brokerQrMode === "broker_preferred"}
              onChange={() => setBrokerQrMode("broker_preferred")}
            />
            <span>
              <span className="block text-sm font-semibold text-zinc-800 dark:text-zinc-200">Prefer authorized broker QR</span>
              <span className="text-xs text-zinc-500">
                Users linked to a broker with Admin permission + active QR see that broker’s UPI/QR. Otherwise Admin default.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-3 rounded-lg border border-zinc-200 p-3 dark:border-border cursor-pointer">
            <input
              type="radio"
              name="broker-qr-mode"
              className="mt-1 accent-primary"
              checked={brokerQrMode === "admin_only"}
              onChange={() => setBrokerQrMode("admin_only")}
            />
            <span>
              <span className="block text-sm font-semibold text-zinc-800 dark:text-zinc-200">Force Admin default QR only</span>
              <span className="text-xs text-zinc-500">
                Override all broker QRs. Every user sees Admin-managed payment methods below.
              </span>
            </span>
          </label>
        </div>
      </section>

      <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">UPI accounts (Admin default)</h2>
            <p className="text-sm text-zinc-500">Users can pick any enabled UPI when depositing (when broker QR does not apply).</p>
          </div>
          <button
            type="button"
            onClick={() => setUpiAccounts((p) => [...p, { id: newId(), label: `UPI ${p.length + 1}`, upiId: "", qrUrl: "", enabled: true }])}
            className="flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold hover:bg-zinc-50"
          >
            <Plus className="size-3.5" /> Add UPI
          </button>
        </div>
        {upiAccounts.length === 0 && <p className="text-sm text-zinc-400">No UPI accounts yet.</p>}
        {upiAccounts.map((row, idx) => (
          <div key={row.id} className="rounded-lg border border-zinc-200 dark:border-border p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-primary">UPI #{idx + 1}</span>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs text-zinc-600">
                  <input type="checkbox" checked={row.enabled !== false} onChange={(e) => patchUpi(idx, "enabled", e.target.checked)} />
                  Enabled
                </label>
                <button type="button" onClick={() => setUpiAccounts((p) => p.filter((_, i) => i !== idx))} className="text-red-500 hover:text-red-700">
                  <Trash2 className="size-4" />
                </button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Label">
                <Input value={row.label} onChange={(e) => patchUpi(idx, "label", e.target.value)} placeholder="Primary UPI" />
              </Field>
              <Field label="UPI ID">
                <Input value={row.upiId} onChange={(e) => patchUpi(idx, "upiId", e.target.value)} placeholder="yourname@upi" />
              </Field>
            </div>
            <Field label="Payment QR code">
              <QrUploader token={token} value={row.qrUrl} onChange={(url) => patchUpi(idx, "qrUrl", url)} />
            </Field>
          </div>
        ))}
      </section>

      <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">Bank accounts</h2>
            <p className="text-sm text-zinc-500">Multiple bank transfer options for deposits.</p>
          </div>
          <button
            type="button"
            onClick={() => setBankAccounts((p) => [...p, { id: newId(), label: `Bank ${p.length + 1}`, accountName: "", accountNumber: "", ifsc: "", bankName: "", branch: "", enabled: true }])}
            className="flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold hover:bg-zinc-50"
          >
            <Plus className="size-3.5" /> Add bank
          </button>
        </div>
        {bankAccounts.length === 0 && <p className="text-sm text-zinc-400">No bank accounts yet.</p>}
        {bankAccounts.map((row, idx) => (
          <div key={row.id} className="rounded-lg border border-zinc-200 dark:border-border p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-primary">Bank #{idx + 1}</span>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs text-zinc-600">
                  <input type="checkbox" checked={row.enabled !== false} onChange={(e) => patchBank(idx, "enabled", e.target.checked)} />
                  Enabled
                </label>
                <button type="button" onClick={() => setBankAccounts((p) => p.filter((_, i) => i !== idx))} className="text-red-500 hover:text-red-700">
                  <Trash2 className="size-4" />
                </button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Label">
                <Input value={row.label} onChange={(e) => patchBank(idx, "label", e.target.value)} placeholder="SBI Main" />
              </Field>
              <Field label="Account holder name">
                <Input value={row.accountName} onChange={(e) => patchBank(idx, "accountName", e.target.value)} />
              </Field>
              <Field label="Account number">
                <Input value={row.accountNumber} onChange={(e) => patchBank(idx, "accountNumber", e.target.value)} />
              </Field>
              <Field label="IFSC">
                <Input value={row.ifsc} onChange={(e) => patchBank(idx, "ifsc", e.target.value)} />
              </Field>
              <Field label="Bank name">
                <Input value={row.bankName} onChange={(e) => patchBank(idx, "bankName", e.target.value)} />
              </Field>
              <Field label="Branch">
                <Input value={row.branch} onChange={(e) => patchBank(idx, "branch", e.target.value)} />
              </Field>
            </div>
          </div>
        ))}
      </section>

      <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">USDT deposits</h2>
          <p className="text-sm text-zinc-500">Crypto deposit option with INR conversion rate (₹ per 1 USDT).</p>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium text-zinc-700">
          <input type="checkbox" checked={!!usdt.enabled} onChange={(e) => setUsdt((p) => ({ ...p, enabled: e.target.checked }))} />
          Enable USDT deposits
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Display label">
            <Input value={usdt.label} onChange={(e) => setUsdt((p) => ({ ...p, label: e.target.value }))} placeholder="USDT" />
          </Field>
          <Field label="Network">
            <Input value={usdt.network} onChange={(e) => setUsdt((p) => ({ ...p, network: e.target.value }))} placeholder="TRC20" />
          </Field>
          <Field label="Wallet address">
            <Input value={usdt.walletAddress} onChange={(e) => setUsdt((p) => ({ ...p, walletAddress: e.target.value }))} placeholder="T..." className="font-mono" />
          </Field>
          <Field label="Exchange rate (₹ per 1 USDT)" hint="Deposit ₹ amount = USDT sent × this rate">
            <Input type="number" min="0" step="0.01" value={usdt.exchangeRate} onChange={(e) => setUsdt((p) => ({ ...p, exchangeRate: e.target.value }))} placeholder="92.50" />
          </Field>
        </div>
      </section>

      <button
        type="button"
        onClick={save}
        disabled={saving}
        className="flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
      >
        {saving ? <Loader2 className="size-4 animate-spin" /> : null}
        {saving ? "Saving…" : "Save payment methods"}
      </button>
    </div>
  );
}

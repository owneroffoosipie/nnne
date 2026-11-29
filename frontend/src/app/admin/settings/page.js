"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Save, Loader2, Clock, AlertCircle, RefreshCw,
  Upload, ImageIcon, X, ExternalLink, Eye, EyeOff, Key, Plus, Trash2, Coins, ArrowRight,
  Globe, LineChart, Landmark, Palette, Shield, Gauge, Receipt, Store,
  Wallet, Gift, Headphones, LayoutTemplate, Plug, Building2, Bell,
} from "lucide-react";
import LandingContentAdmin from "@/components/admin/LandingContentAdmin";
import HomepageBannersAdmin from "@/components/admin/HomepageBannersAdmin";
import DepositPaymentMethodsAdmin from "@/components/admin/DepositPaymentMethodsAdmin";
import { getImageUrl } from "@/lib/imageUrl";
import { safeJson } from "@/lib/safeJson";
import { APP_NAME } from "@/lib/branding";
import { Toast, useToast } from "@/components/Toast";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

const TABS = [
  { id: "branding", label: "Branding", desc: "App name, light/dark logos, UI & notices", icon: Palette, group: "App" },
  { id: "security", label: "Security", desc: "Passwords & device limits", icon: Shield, group: "App" },
  { id: "push", label: "Push / FCM", desc: "Firebase push notifications", icon: Bell, group: "App" },
  { id: "trading", label: "Trading & Risk", desc: "Leverage, margin & policy", icon: Gauge, group: "Trading" },
  { id: "fees", label: "Fees & Taxes", desc: "Brokerage and tax rows", icon: Receipt, group: "Trading" },
  { id: "markets", label: "Markets", desc: "Hours, holidays & enable", icon: Store, group: "Trading" },
  { id: "payments", label: "Payments", desc: "UPI, bank & limits", icon: Wallet, group: "Money" },
  { id: "referrals", label: "Referrals", desc: "Commission & transfers", icon: Gift, group: "Money" },
  { id: "support", label: "Support", desc: "Contact channels", icon: Headphones, group: "Content" },
  { id: "content", label: "Website", desc: "Landing page & FAQ", icon: LayoutTemplate, group: "Content" },
  { id: "dashboard-banners", label: "Dashboard Banners", desc: "Home carousel promos", icon: ImageIcon, group: "Content" },
  { id: "integrations", label: "Integrations", desc: "Kite, LSE & Binance APIs", icon: Plug, group: "Integrations" },
];

const TAB_ALIASES = {
  general: "branding",
  leverage: "trading",
  taxes: "fees",
  payment: "payments",
  referral: "referrals",
  landing: "content",
  banners: "dashboard-banners",
  "homepage-banners": "dashboard-banners",
  kite: "integrations",
  lse: "integrations",
  market: "markets",
  binance: "markets",
  option_spread: "trading",
  "option-spread": "trading",
};

const LSE_WS_DEFAULT = "wss://data-ws.londonstrategicedge.com";
/** LSE allows max 2 WebSockets per IP (1 per key) — only first 2 keys go live. */
const MAX_LSE_API_KEYS = 2;

function parseLseApiKeys(raw) {
  if (!raw) return [""];
  const normalized = String(raw).replace(/\\n/g, "\n").replace(/\\r/g, "");
  const keys = normalized.split(/[\n,]+/).map((k) => k.trim()).filter(Boolean);
  return keys.length > 0 ? keys.slice(0, MAX_LSE_API_KEYS) : [""];
}

const EMPTY_TAX = {
  code: "",
  name: "",
  ratePercent: "",
  basis: "turnover",
  side: "both",
  enabled: true,
};

/* ─── Reusable components ────────────────────────────────────── */
function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">{label}</span>
      {hint && <span className="ml-2 text-[10px] text-zinc-400 dark:text-zinc-500">{hint}</span>}
      <div className="mt-1">{children}</div>
    </label>
  );
}

function Input({ type, onWheel, ...props }) {
  return (
    <input
      type={type}
      {...props}
      onWheel={type === "number" ? (e) => e.target.blur() : onWheel}
      className="w-full rounded-lg border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900/80 px-3 py-2.5 text-sm text-zinc-900 dark:text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 disabled:bg-zinc-50 dark:disabled:bg-zinc-800 disabled:text-zinc-400"
    />
  );
}

function SaveBtn({ onClick, saving, label = "Save", className = "" }) {
  return (
    <button
      onClick={onClick}
      disabled={saving}
      className={`mt-5 flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity ${className}`}
    >
      {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
      {saving ? "Saving…" : label}
    </button>
  );
}

function optionSpreadPreview(ltp, percent, capRs) {
  const l = Number(ltp);
  const pct = Number(percent);
  const cap = Number(capRs);
  if (!Number.isFinite(l) || l <= 0 || !Number.isFinite(pct) || pct <= 0) return null;
  const half = cap > 0 ? Math.min(l * (pct / 100), cap) : l * (pct / 100);
  return { half, bid: Math.max(0, l - half), ask: l + half };
}

function OptionSpreadBlock({ title, subtitle, percentKey, capKey, ex50, ex500, form, set }) {
  return (
    <div className="rounded-lg border border-zinc-200 dark:border-border bg-white/80 dark:bg-zinc-900/40 p-4 space-y-4">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-wider text-primary">{title}</p>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{subtitle}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Spread percent (%)" hint="Half-width each side, e.g. 1 = 1% of LTP">
          <Input type="number" min="0" step="0.01" value={form[percentKey]} onChange={(e) => set(percentKey, e.target.value)} />
        </Field>
        <Field label="Max spread cap (₹)" hint="Maximum half-spread per side">
          <Input type="number" min="0" step="0.01" value={form[capKey]} onChange={(e) => set(capKey, e.target.value)} />
        </Field>
      </div>
      {(ex50 || ex500) && (
        <div className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-3 text-xs text-zinc-600 dark:border-border dark:bg-zinc-900/60 dark:text-zinc-400">
          <p className="font-semibold text-zinc-800 dark:text-foreground mb-1">Preview</p>
          {ex50 && <p>LTP ₹50 → bid ₹{ex50.bid.toFixed(2)}, ask ₹{ex50.ask.toFixed(2)} (±₹{ex50.half.toFixed(2)})</p>}
          {ex500 && <p className="mt-0.5">LTP ₹500 → bid ₹{ex500.bid.toFixed(2)}, ask ₹{ex500.ask.toFixed(2)} (±₹{ex500.half.toFixed(2)})</p>}
        </div>
      )}
    </div>
  );
}

function OptionSpreadSettingsCard({ form, set, saving, onSave }) {
  const nfo50 = optionSpreadPreview(50, form.option_spread_percent, form.option_spread_cap_rs);
  const nfo500 = optionSpreadPreview(500, form.option_spread_percent, form.option_spread_cap_rs);
  const mcx50 = optionSpreadPreview(50, form.mcx_option_spread_percent, form.mcx_option_spread_cap_rs);
  const mcx500 = optionSpreadPreview(500, form.mcx_option_spread_percent, form.mcx_option_spread_cap_rs);

  return (
    <section id="option-spread" className="rounded-xl border-2 border-primary/30 bg-primary/[0.04] p-6 shadow-sm space-y-4 scroll-mt-24">
      <div>
        <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">Option CE/PE spread (LTP mode)</h2>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
          NFO index and MCX option strikes use separate spread defaults. Futures use fixed ₹ spread on the instrument row.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <OptionSpreadBlock title="NFO index options · NSE / BSE" subtitle="Nifty, Bank Nifty, Sensex CE/PE" percentKey="option_spread_percent" capKey="option_spread_cap_rs" ex50={nfo50} ex500={nfo500} form={form} set={set} />
        <OptionSpreadBlock title="MCX options" subtitle="Gold, Silver, Crude CE/PE" percentKey="mcx_option_spread_percent" capKey="mcx_option_spread_cap_rs" ex50={mcx50} ex500={mcx500} form={form} set={set} />
      </div>
      <SaveBtn saving={saving} label="Save option spread (NFO + MCX)" className="mt-0" onClick={onSave} />
    </section>
  );
}

function SectionCard({ title, description, icon: Icon, tone = "default", children, className = "" }) {
  const toneClass =
    tone === "danger"
      ? "border-red-200 bg-red-50/40 dark:border-red-900 dark:bg-red-950/20"
      : tone === "accent"
        ? "border-primary/25 bg-primary/[0.03]"
        : "border-zinc-200 bg-card dark:border-border";
  return (
    <section className={`rounded-2xl border p-5 shadow-sm sm:p-6 space-y-4 ${toneClass} ${className}`}>
      {(title || description) && (
        <div className="flex items-start gap-3 border-b border-zinc-100 pb-4 dark:border-border">
          {Icon ? (
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
              <Icon className="size-4.5" />
            </div>
          ) : null}
          <div className="min-w-0">
            {title ? <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">{title}</h2> : null}
            {description ? <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">{description}</p> : null}
          </div>
        </div>
      )}
      {children}
    </section>
  );
}

function ToggleRow({ label, description, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <div className="min-w-0">
        <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{label}</span>
        {description ? <p className="mt-0.5 text-[11px] text-zinc-400">{description}</p> : null}
      </div>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
          checked ? "bg-primary" : "bg-zinc-200 dark:bg-zinc-700"
        }`}
      >
        <span
          className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow transition ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

function NettingToggle({ checked, onChange, label = "Auto-net opposite positions" }) {
  return (
    <label className="flex items-start gap-3 cursor-pointer mt-3 pt-3 border-t border-zinc-100 dark:border-border">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 rounded border-zinc-300 text-primary focus:ring-primary size-4"
      />
      <div>
        <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">{label}</span>
        <p className="text-xs text-zinc-400 mt-0.5">
          When enabled, a buy/sell on the same script first closes the opposite side (same qty nets to flat).
          When disabled, long and short are kept as separate positions.
        </p>
      </div>
    </label>
  );
}

/* ─── Image uploader ─────────────────────────────────────────── */
function ImageUploader({ endpoint, currentUrl, label, onUploaded, previewClassName = "" }) {
  const [preview, setPreview]   = useState(currentUrl || "");
  const [uploading, setUploading] = useState(false);
  const [error,    setError]    = useState("");
  const inputRef = useRef();
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";

  useEffect(() => { setPreview(currentUrl || ""); }, [currentUrl]);

  const handleFile = async (file) => {
    if (!file) return;
    setError(""); setUploading(true);
    const form = new FormData();
    form.append("file", file);
    try {
      const res  = await fetch(`${API_URL}${endpoint}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const data = await safeJson(res, {});
      if (!res.ok) { setError(data?.error || "Upload failed"); return; }
      setPreview(data.url);
      onUploaded?.(data.url);
    } catch { setError("Network error"); }
    finally { setUploading(false); }
  };

  return (
    <div className="flex flex-col gap-3">
      <div
        onClick={() => inputRef.current?.click()}
        className={`relative flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 p-5 hover:border-primary hover:bg-primary/5 transition-colors ${previewClassName || "bg-zinc-50"}`}
        style={{ minHeight: 120 }}
      >
        {preview ? (
          <>
            <img src={getImageUrl(preview)} alt={label} className="max-h-28 max-w-[200px] rounded-lg object-contain" />
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setPreview(""); onUploaded?.(""); }}
              className="absolute right-2 top-2 flex size-6 items-center justify-center rounded-full bg-white shadow text-zinc-400 hover:text-red-500"
            >
              <X className="size-3.5" />
            </button>
          </>
        ) : (
          <div className="flex flex-col items-center gap-2 text-zinc-400">
            {uploading ? <Loader2 className="size-7 animate-spin text-primary" /> : <ImageIcon className="size-7" />}
            <p className="text-sm font-medium">{uploading ? "Uploading…" : `Upload ${label}`}</p>
            <p className="text-xs">PNG, JPG, SVG up to 4 MB</p>
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </div>
      {!preview && !uploading && (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex items-center gap-2 self-start rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-50"
        >
          <Upload className="size-4" /> Choose file
        </button>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

/* ─── Main page ──────────────────────────────────────────────── */
export default function AdminSettingsPage() {
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState("branding");
  const [loading,  setLoading]   = useState(true);
  const [saving,   setSaving]    = useState(false);
  const { toast, showToast, clearToast } = useToast();
  const [marketStatus, setMarketStatus] = useState(null);
  const [mktLoading,   setMktLoading]   = useState(false);

  const [form, setForm] = useState({
    app_name: "", app_logo_url: "", app_logo_dark_url: "", app_type: "normal", brokerage_amount: "", brokerage_enabled: true,
    show_ltp_ui: true,
    trading_price_mode: "bid_ask",
    beta_popup_enabled: true,
    beta_popup_title: "Beta Version",
    beta_popup_message:
      "This is a beta version of the app. If you encounter any problem in trading or find any bug, please report it to customer support immediately.",
    beta_popup_version: "1",
    firebase_enabled: false,
    firebase_api_key: "", firebase_auth_domain: "", firebase_project_id: "",
    firebase_messaging_sender_id: "", firebase_app_id: "", firebase_vapid_key: "",
    firebase_client_email: "", firebase_private_key: "",
    push_debug_enabled: false,
    leverage_stocks_intraday: "1", leverage_stocks_carry: "1",
    leverage_options_intraday: "1", leverage_options_carry: "1",
    leverage_futures_intraday: "1", leverage_futures_carry: "1",
    leverage_nfo_index_intraday: "50", leverage_nfo_index_carry: "10",
    leverage_mcx_intraday: "1", leverage_mcx_carry: "1",
    leverage_crypto_intraday: "5", leverage_crypto_carry: "3",
    leverage_forex_intraday: "50", leverage_forex_carry: "20",
    leverage_comex_intraday: "10", leverage_comex_carry: "5",
    leverage_indices_intraday: "10", leverage_indices_carry: "5",
    leverage_us_stocks_intraday: "5", leverage_us_stocks_carry: "2",
    app_loss_limit_percent: "",
    margin_call_level_percent: "120",
    min_free_margin_to_trade: "0",
    bonus_wallet_usage_percent: "5",
    max_concurrent_sessions_default: "3",
    sms_renflair_api_key: "",
    sms_otp_app_label: "",
    otp_enabled: false,
    otp_signup_enabled: true,
    otp_login_enabled: false,
    otp_withdraw_enabled: false,
    otp_forgot_password_enabled: false,
    otp_length: "4",
    otp_ttl_minutes: "10",
    otp_resend_cooldown_seconds: "60",
    otp_max_verify_attempts: "5",
    otp_rate_limit_phone_per_hour: "5",
    otp_rate_limit_ip_per_hour: "25",
    signup_requires_admin_approval: "",
    disable_new_registration: false,
    disable_all_logins: false,
    carry_forward_check_time: "15:15",
    instrument_maintain_check_time: "23:50",
    option_sell_intraday_margin: "10000",
    option_sell_carry_margin: "20000",
    policy_profit_exit_hold_minutes: "0",
    policy_profit_sl_tp_hold_minutes: "0",
    option_spread_percent: "1",
    option_spread_cap_rs: "1",
    mcx_option_spread_percent: "1",
    mcx_option_spread_cap_rs: "1",
    market_start_1: "09:30", market_end_1: "15:30",
    market_start_2: "17:00", market_end_2: "23:30",
    market_new_trade_cutoff_1: "15:15",
    market_new_trade_cutoff_2: "23:15",
    weekend_holiday: true, today_holiday: false,
    equity_trading_halted: false,
    mcx_trading_halted: false,
    equity_today_holiday: false,
    mcx_today_holiday: false,
    upi_id: "", payment_qr_url: "",
    min_deposit_amount: "", min_withdraw_amount: "",
    withdraw_timing_enabled: false,
    withdraw_allowed_start: "09:00",
    withdraw_allowed_end: "18:00",
    bank_account_name: "", bank_account_number: "", bank_ifsc: "", bank_branch: "", bank_name: "",
    support_telegram: "", support_whatsapp: "", support_phone: "", support_email: "",
    kite_api_key: "", kite_api_secret: "", kite_access_token: "",
    kite_user_id: "", kite_password: "", kite_totp_secret: "",
    kite_password_set: false, kite_totp_secret_set: false,
    kite_auto_renew_enabled: false, kite_auto_renew_check_time: "06:05",
    kite_auto_renew_retry_minutes: "5", kite_auto_renew_max_attempts: "6",
    kite_auto_renew_last_status: "",
    binance_enabled: false,
    crypto_trading_halted: false,
    binance_rest_base_url: "https://api.binance.com",
    binance_ws_base_url: "wss://stream.binance.com:9443",
    binance_default_quote: "USDT",
    forex_enabled: false,
    forex_market_start: "05:30",
    forex_market_end: "02:30",
    forex_new_trade_cutoff: "",
    forex_trading_halted: false,
    forex_today_holiday: false,
    forex_weekend_holiday: true,
    comex_enabled: false,
    comex_market_start: "19:00",
    comex_market_end: "02:30",
    comex_new_trade_cutoff: "",
    comex_trading_halted: false,
    comex_today_holiday: false,
    indices_enabled: false,
    indices_market_start: "19:00",
    indices_market_end: "01:30",
    indices_new_trade_cutoff: "",
    indices_trading_halted: false,
    indices_today_holiday: false,
    us_stocks_enabled: false,
    us_stocks_market_start: "19:00",
    us_stocks_market_end: "01:30",
    us_stocks_new_trade_cutoff: "",
    us_stocks_trading_halted: false,
    us_stocks_today_holiday: false,
    us_stocks_weekend_holiday: true,
    position_netting_stocks: true,
    position_netting_us_stocks: true,
    position_netting_crypto: true,
    position_netting_forex: true,
    position_netting_comex: true,
    position_netting_indices: true,
    position_netting_options: true,
    position_netting_futures: true,
    position_netting_mcx: true,
    lse_enabled: false,
    lse_ws_url: LSE_WS_DEFAULT,
    refer_commission_percent: "5",
    refer_commission_cap: "500",
    referral_transfer_requires_approval: true,
  });
  const [lseApiKeys, setLseApiKeys] = useState([""]);
  const [showLseKeys, setShowLseKeys] = useState({});
  const [showSecret, setShowSecret] = useState(false);
  const [showToken,  setShowToken]  = useState(false);
  const [showKitePassword, setShowKitePassword] = useState(false);
  const [showTotpSecret, setShowTotpSecret] = useState(false);
  const [kiteTestRunning, setKiteTestRunning] = useState(false);
  const [kiteTestMsg, setKiteTestMsg] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword,     setNewPassword]     = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [destructiveConfigured, setDestructiveConfigured] = useState(false);
  const [destructiveStatusLoaded, setDestructiveStatusLoaded] = useState(false);
  const [destructiveCurrent, setDestructiveCurrent] = useState("");
  const [destructiveLoginPassword, setDestructiveLoginPassword] = useState("");
  const [destructiveNew, setDestructiveNew] = useState("");
  const [destructiveConfirm, setDestructiveConfirm] = useState("");
  const [taxes, setTaxes] = useState([]);
  const [taxesLoading, setTaxesLoading] = useState(false);

  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";
  let isSuperAdmin = false;
  if (typeof window !== "undefined") {
    try {
      isSuperAdmin = JSON.parse(localStorage.getItem("user") || "{}")?.role === "super_admin";
    } catch {}
  }

  const set = (key, val) => setForm((p) => ({ ...p, [key]: val }));

  const showMsg = (type, text) => showToast(type, text);

  useEffect(() => {
    const tab = searchParams.get("tab");
    const resolved = TAB_ALIASES[tab] || tab;
    if (resolved && TABS.some((t) => t.id === resolved)) setActiveTab(resolved);
  }, [searchParams]);

  useEffect(() => {
    if (activeTab !== "trading") return;
    const section = searchParams.get("section");
    const hash = typeof window !== "undefined" ? window.location.hash : "";
    if (section === "option-spread" || hash === "#option-spread") {
      requestAnimationFrame(() => {
        document.getElementById("option-spread")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }, [activeTab, searchParams, loading]);

  useEffect(() => {
    if (!token || !isSuperAdmin) return;
    fetch(`${API_URL}/api/admin/settings/destructive-password/status`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => ({ ok: res.ok, data: await safeJson(res, {}) }))
      .then(({ ok, data }) => {
        if (ok) setDestructiveConfigured(!!data.configured);
      })
      .finally(() => setDestructiveStatusLoaded(true));
  }, [token, isSuperAdmin]);

  /* Load */
  useEffect(() => {
    if (!token) { setLoading(false); showMsg("error", "Not logged in."); return; }
    fetch(`${API_URL}/api/admin/settings`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => ({ ok: r.ok, d: await safeJson(r, {}) }))
      .then(({ ok, d }) => {
        if (!ok) { showMsg("error", d?.error || "Failed to load settings"); return; }
        const s = d.settings || {};
        setForm({
          app_name: s.app_name ?? "",
          app_logo_url: s.app_logo_url ?? "",
          app_logo_dark_url: s.app_logo_dark_url ?? "",
          app_type: s.app_type === "paper" ? "paper" : "normal",
          brokerage_amount: s.brokerage_amount ?? "",
          brokerage_enabled: s.brokerage_enabled !== "0",
          show_ltp_ui: s.show_ltp_ui !== "0",
          trading_price_mode: s.trading_price_mode === "ltp" ? "ltp" : "bid_ask",
          beta_popup_enabled: s.beta_popup_enabled !== "0",
          beta_popup_title: s.beta_popup_title ?? "Beta Version",
          beta_popup_message:
            s.beta_popup_message ??
            "This is a beta version of the app. If you encounter any problem in trading or find any bug, please report it to customer support immediately.",
          beta_popup_version: s.beta_popup_version ?? "1",
          firebase_enabled: s.firebase_enabled === "1",
          firebase_api_key: s.firebase_api_key ?? "",
          firebase_auth_domain: s.firebase_auth_domain ?? "",
          firebase_project_id: s.firebase_project_id ?? "",
          firebase_messaging_sender_id: s.firebase_messaging_sender_id ?? "",
          firebase_app_id: s.firebase_app_id ?? "",
          firebase_vapid_key: s.firebase_vapid_key ?? "",
          firebase_client_email: s.firebase_client_email ?? "",
          firebase_private_key: s.firebase_private_key ?? "",
          push_debug_enabled: s.push_debug_enabled === "1",
          leverage_stocks_intraday: s.leverage_stocks_intraday ?? "1",
          leverage_stocks_carry: s.leverage_stocks_carry ?? "1",
          leverage_options_intraday: s.leverage_options_intraday ?? "1",
          leverage_options_carry: s.leverage_options_carry ?? "1",
          leverage_futures_intraday: s.leverage_futures_intraday ?? "1",
          leverage_futures_carry: s.leverage_futures_carry ?? "1",
          leverage_nfo_index_intraday: s.leverage_nfo_index_intraday ?? "50",
          leverage_nfo_index_carry: s.leverage_nfo_index_carry ?? "10",
          leverage_mcx_intraday: s.leverage_mcx_intraday ?? "1",
          leverage_mcx_carry: s.leverage_mcx_carry ?? "1",
          leverage_crypto_intraday: s.leverage_crypto_intraday ?? "5",
          leverage_crypto_carry: s.leverage_crypto_carry ?? "3",
          leverage_forex_intraday: s.leverage_forex_intraday ?? "50",
          leverage_forex_carry: s.leverage_forex_carry ?? "20",
          leverage_comex_intraday: s.leverage_comex_intraday ?? "10",
          leverage_comex_carry: s.leverage_comex_carry ?? "5",
          leverage_indices_intraday: s.leverage_indices_intraday ?? "10",
          leverage_indices_carry: s.leverage_indices_carry ?? "5",
          leverage_us_stocks_intraday: s.leverage_us_stocks_intraday ?? "5",
          leverage_us_stocks_carry: s.leverage_us_stocks_carry ?? "2",
          app_loss_limit_percent: s.app_loss_limit_percent != null && String(s.app_loss_limit_percent) !== ""
            ? String(s.app_loss_limit_percent)
            : "",
          margin_call_level_percent: s.margin_call_level_percent != null && String(s.margin_call_level_percent) !== ""
            ? String(s.margin_call_level_percent)
            : "120",
          min_free_margin_to_trade: s.min_free_margin_to_trade != null && String(s.min_free_margin_to_trade) !== ""
            ? String(s.min_free_margin_to_trade)
            : "0",
          bonus_wallet_usage_percent: s.bonus_wallet_usage_percent != null && String(s.bonus_wallet_usage_percent) !== ""
            ? String(s.bonus_wallet_usage_percent)
            : "5",
          max_concurrent_sessions_default: s.max_concurrent_sessions_default != null && String(s.max_concurrent_sessions_default) !== ""
            ? String(s.max_concurrent_sessions_default)
            : "3",
          sms_renflair_api_key: s.sms_renflair_api_key ?? "",
          sms_otp_app_label: s.sms_otp_app_label ?? "",
          otp_enabled: s.otp_enabled === "1",
          otp_signup_enabled: s.otp_signup_enabled !== "0",
          otp_login_enabled: s.otp_login_enabled === "1",
          otp_withdraw_enabled: s.otp_withdraw_enabled === "1",
          otp_forgot_password_enabled: s.otp_forgot_password_enabled === "1",
          otp_length: s.otp_length ?? "4",
          otp_ttl_minutes: s.otp_ttl_minutes ?? "10",
          otp_resend_cooldown_seconds: s.otp_resend_cooldown_seconds ?? "60",
          otp_max_verify_attempts: s.otp_max_verify_attempts ?? "5",
          otp_rate_limit_phone_per_hour: s.otp_rate_limit_phone_per_hour ?? "5",
          otp_rate_limit_ip_per_hour: s.otp_rate_limit_ip_per_hour ?? "25",
          signup_requires_admin_approval:
            s.signup_requires_admin_approval === "1" || s.signup_requires_admin_approval === "0"
              ? String(s.signup_requires_admin_approval)
              : "",
          disable_new_registration: s.disable_new_registration === "1",
          disable_all_logins: s.disable_all_logins === "1",
          carry_forward_check_time: s.carry_forward_check_time != null && String(s.carry_forward_check_time) !== ""
            ? String(s.carry_forward_check_time)
            : "15:15",
          instrument_maintain_check_time: s.instrument_maintain_check_time != null && String(s.instrument_maintain_check_time) !== ""
            ? String(s.instrument_maintain_check_time)
            : "23:50",
          option_sell_intraday_margin: s.option_sell_intraday_margin != null && String(s.option_sell_intraday_margin) !== ""
            ? String(s.option_sell_intraday_margin)
            : "10000",
          option_sell_carry_margin: s.option_sell_carry_margin != null && String(s.option_sell_carry_margin) !== ""
            ? String(s.option_sell_carry_margin)
            : "20000",
          policy_profit_exit_hold_minutes: s.policy_profit_exit_hold_minutes != null
            ? String(s.policy_profit_exit_hold_minutes)
            : "0",
          policy_profit_sl_tp_hold_minutes: s.policy_profit_sl_tp_hold_minutes != null
            ? String(s.policy_profit_sl_tp_hold_minutes)
            : "0",
          option_spread_percent: s.option_spread_percent != null ? String(s.option_spread_percent) : "1",
          option_spread_cap_rs: s.option_spread_cap_rs != null ? String(s.option_spread_cap_rs) : "1",
          mcx_option_spread_percent: s.mcx_option_spread_percent != null ? String(s.mcx_option_spread_percent) : (s.option_spread_percent != null ? String(s.option_spread_percent) : "1"),
          mcx_option_spread_cap_rs: s.mcx_option_spread_cap_rs != null ? String(s.mcx_option_spread_cap_rs) : (s.option_spread_cap_rs != null ? String(s.option_spread_cap_rs) : "1"),
          market_start_1: s.market_start_1 ?? "09:30",
          market_end_1: s.market_end_1 ?? "15:30",
          market_start_2: s.market_start_2 ?? "17:00",
          market_end_2: s.market_end_2 ?? "23:30",
          market_new_trade_cutoff_1: s.market_new_trade_cutoff_1 ?? "15:15",
          market_new_trade_cutoff_2: s.market_new_trade_cutoff_2 ?? "23:15",
          weekend_holiday: s.weekend_holiday === "1",
          today_holiday: s.today_holiday === "1",
          equity_trading_halted: s.equity_trading_halted === "1",
          mcx_trading_halted: s.mcx_trading_halted === "1",
          equity_today_holiday: s.equity_today_holiday === "1",
          mcx_today_holiday: s.mcx_today_holiday === "1",
          upi_id: s.upi_id ?? "",
          payment_qr_url: s.payment_qr_url ?? "",
          min_deposit_amount: s.min_deposit_amount ?? "",
          min_withdraw_amount: s.min_withdraw_amount ?? "",
          withdraw_timing_enabled: s.withdraw_timing_enabled === "1",
          withdraw_allowed_start: s.withdraw_allowed_start ?? "09:00",
          withdraw_allowed_end: s.withdraw_allowed_end ?? "18:00",
          bank_account_name: s.bank_account_name ?? "",
          bank_account_number: s.bank_account_number ?? "",
          bank_ifsc: s.bank_ifsc ?? "",
          bank_branch: s.bank_branch ?? "",
          bank_name: s.bank_name ?? "",
          support_telegram: s.support_telegram ?? "",
          support_whatsapp: s.support_whatsapp ?? "",
          support_phone: s.support_phone ?? "",
          support_email: s.support_email ?? "",
          kite_api_key: s.kite_api_key ?? "",
          kite_api_secret: s.kite_api_secret ?? "",
          kite_access_token: s.kite_access_token ?? "",
          kite_user_id: s.kite_user_id ?? "",
          kite_password: "",
          kite_totp_secret: "",
          kite_password_set: s.kite_password_set === "1",
          kite_totp_secret_set: s.kite_totp_secret_set === "1",
          kite_auto_renew_enabled: s.kite_auto_renew_enabled === "1",
          kite_auto_renew_check_time: s.kite_auto_renew_check_time || "06:05",
          kite_auto_renew_retry_minutes: s.kite_auto_renew_retry_minutes || "5",
          kite_auto_renew_max_attempts: s.kite_auto_renew_max_attempts || "6",
          kite_auto_renew_last_status: s.kite_auto_renew_last_status ?? "",
          binance_enabled: s.binance_enabled === "1",
          crypto_trading_halted: s.crypto_trading_halted === "1",
          binance_rest_base_url: s.binance_rest_base_url ?? "https://api.binance.com",
          binance_ws_base_url: s.binance_ws_base_url ?? "wss://stream.binance.com:9443",
          binance_default_quote: s.binance_default_quote ?? "USDT",
          forex_enabled: s.forex_enabled === "1",
          forex_market_start: s.forex_market_start ?? "05:30",
          forex_market_end: s.forex_market_end ?? "02:30",
          forex_new_trade_cutoff: s.forex_new_trade_cutoff ?? "",
          forex_trading_halted: s.forex_trading_halted === "1",
          forex_today_holiday: s.forex_today_holiday === "1",
          forex_weekend_holiday: s.forex_weekend_holiday !== "0",
          comex_enabled: s.comex_enabled === "1",
          comex_market_start: s.comex_market_start ?? "19:00",
          comex_market_end: s.comex_market_end ?? "02:30",
          comex_new_trade_cutoff: s.comex_new_trade_cutoff ?? "",
          comex_trading_halted: s.comex_trading_halted === "1",
          comex_today_holiday: s.comex_today_holiday === "1",
          indices_enabled: s.indices_enabled === "1",
          indices_market_start: s.indices_market_start ?? "19:00",
          indices_market_end: s.indices_market_end ?? "01:30",
          indices_new_trade_cutoff: s.indices_new_trade_cutoff ?? "",
          indices_trading_halted: s.indices_trading_halted === "1",
          indices_today_holiday: s.indices_today_holiday === "1",
          us_stocks_enabled: s.us_stocks_enabled === "1",
          us_stocks_market_start: s.us_stocks_market_start ?? "19:00",
          us_stocks_market_end: s.us_stocks_market_end ?? "01:30",
          us_stocks_new_trade_cutoff: s.us_stocks_new_trade_cutoff ?? "",
          us_stocks_trading_halted: s.us_stocks_trading_halted === "1",
          us_stocks_today_holiday: s.us_stocks_today_holiday === "1",
          us_stocks_weekend_holiday: s.us_stocks_weekend_holiday !== "0",
          position_netting_stocks: s.position_netting_stocks !== "0",
          position_netting_us_stocks: s.position_netting_us_stocks !== "0",
          position_netting_crypto: s.position_netting_crypto !== "0",
          position_netting_forex: s.position_netting_forex !== "0",
          position_netting_comex: s.position_netting_comex !== "0",
          position_netting_indices: s.position_netting_indices !== "0",
          position_netting_options: s.position_netting_options !== "0",
          position_netting_futures: s.position_netting_futures !== "0",
          position_netting_mcx: s.position_netting_mcx !== "0",
          lse_enabled: s.lse_enabled === "1",
          lse_ws_url: s.lse_ws_url ?? LSE_WS_DEFAULT,
          refer_commission_percent: s.refer_commission_percent ?? "5",
          refer_commission_cap: s.refer_commission_cap ?? "500",
          referral_transfer_requires_approval: s.referral_transfer_requires_approval !== "0",
        });
        setLseApiKeys(parseLseApiKeys(s.lse_api_keys));
      })
      .catch(() => showMsg("error", `Network error. Is the backend running at ${API_URL}?`))
      .finally(() => setLoading(false));
  }, [token]);

  const applySettings = (s) => {
    setForm((p) => ({
      ...p,
      app_name: s.app_name ?? p.app_name,
      app_logo_url: s.app_logo_url ?? p.app_logo_url,
      app_logo_dark_url: s.app_logo_dark_url ?? p.app_logo_dark_url,
      app_type: s.app_type === "paper" ? "paper" : s.app_type === "normal" ? "normal" : p.app_type,
      brokerage_amount: s.brokerage_amount ?? p.brokerage_amount,
      brokerage_enabled: s.brokerage_enabled !== undefined ? s.brokerage_enabled !== "0" : p.brokerage_enabled,
      show_ltp_ui: s.show_ltp_ui !== undefined ? s.show_ltp_ui !== "0" : p.show_ltp_ui,
      trading_price_mode: s.trading_price_mode === "ltp" ? "ltp" : (s.trading_price_mode === "bid_ask" ? "bid_ask" : p.trading_price_mode),
      beta_popup_enabled: s.beta_popup_enabled !== undefined ? s.beta_popup_enabled !== "0" : p.beta_popup_enabled,
      beta_popup_title: s.beta_popup_title ?? p.beta_popup_title,
      beta_popup_message: s.beta_popup_message ?? p.beta_popup_message,
      beta_popup_version: s.beta_popup_version ?? p.beta_popup_version,
      firebase_enabled: s.firebase_enabled !== undefined ? s.firebase_enabled === "1" : p.firebase_enabled,
      firebase_api_key: s.firebase_api_key ?? p.firebase_api_key,
      firebase_auth_domain: s.firebase_auth_domain ?? p.firebase_auth_domain,
      firebase_project_id: s.firebase_project_id ?? p.firebase_project_id,
      firebase_messaging_sender_id: s.firebase_messaging_sender_id ?? p.firebase_messaging_sender_id,
      firebase_app_id: s.firebase_app_id ?? p.firebase_app_id,
      firebase_vapid_key: s.firebase_vapid_key ?? p.firebase_vapid_key,
      firebase_client_email: s.firebase_client_email ?? p.firebase_client_email,
      firebase_private_key: s.firebase_private_key ?? p.firebase_private_key,
      push_debug_enabled: s.push_debug_enabled !== undefined ? s.push_debug_enabled === "1" : p.push_debug_enabled,
      leverage_stocks_intraday: s.leverage_stocks_intraday ?? p.leverage_stocks_intraday,
      leverage_stocks_carry: s.leverage_stocks_carry ?? p.leverage_stocks_carry,
      leverage_options_intraday: s.leverage_options_intraday ?? p.leverage_options_intraday,
      leverage_options_carry: s.leverage_options_carry ?? p.leverage_options_carry,
      leverage_futures_intraday: s.leverage_futures_intraday ?? p.leverage_futures_intraday,
      leverage_futures_carry: s.leverage_futures_carry ?? p.leverage_futures_carry,
      leverage_nfo_index_intraday: s.leverage_nfo_index_intraday ?? p.leverage_nfo_index_intraday,
      leverage_nfo_index_carry: s.leverage_nfo_index_carry ?? p.leverage_nfo_index_carry,
      leverage_mcx_intraday: s.leverage_mcx_intraday ?? p.leverage_mcx_intraday,
      leverage_mcx_carry: s.leverage_mcx_carry ?? p.leverage_mcx_carry,
      leverage_crypto_intraday: s.leverage_crypto_intraday ?? p.leverage_crypto_intraday,
      leverage_crypto_carry: s.leverage_crypto_carry ?? p.leverage_crypto_carry,
      leverage_forex_intraday: s.leverage_forex_intraday ?? p.leverage_forex_intraday,
      leverage_forex_carry: s.leverage_forex_carry ?? p.leverage_forex_carry,
      leverage_comex_intraday: s.leverage_comex_intraday ?? p.leverage_comex_intraday,
      leverage_comex_carry: s.leverage_comex_carry ?? p.leverage_comex_carry,
      leverage_indices_intraday: s.leverage_indices_intraday ?? p.leverage_indices_intraday,
      leverage_indices_carry: s.leverage_indices_carry ?? p.leverage_indices_carry,
      leverage_us_stocks_intraday: s.leverage_us_stocks_intraday ?? p.leverage_us_stocks_intraday,
      leverage_us_stocks_carry: s.leverage_us_stocks_carry ?? p.leverage_us_stocks_carry,
      app_loss_limit_percent: s.app_loss_limit_percent != null && String(s.app_loss_limit_percent) !== ""
        ? String(s.app_loss_limit_percent)
        : "",
          margin_call_level_percent: s.margin_call_level_percent != null && String(s.margin_call_level_percent) !== ""
            ? String(s.margin_call_level_percent)
            : p.margin_call_level_percent,
          min_free_margin_to_trade: s.min_free_margin_to_trade != null && String(s.min_free_margin_to_trade) !== ""
            ? String(s.min_free_margin_to_trade)
            : p.min_free_margin_to_trade,
          bonus_wallet_usage_percent: s.bonus_wallet_usage_percent != null && String(s.bonus_wallet_usage_percent) !== ""
            ? String(s.bonus_wallet_usage_percent)
            : p.bonus_wallet_usage_percent ?? "5",
      max_concurrent_sessions_default: s.max_concurrent_sessions_default != null && String(s.max_concurrent_sessions_default) !== ""
        ? String(s.max_concurrent_sessions_default)
        : p.max_concurrent_sessions_default,
      sms_renflair_api_key: s.sms_renflair_api_key ?? p.sms_renflair_api_key,
      sms_otp_app_label: s.sms_otp_app_label ?? p.sms_otp_app_label,
      otp_enabled: s.otp_enabled !== undefined ? s.otp_enabled === "1" : p.otp_enabled,
      otp_signup_enabled: s.otp_signup_enabled !== undefined ? s.otp_signup_enabled !== "0" : p.otp_signup_enabled,
      otp_login_enabled: s.otp_login_enabled !== undefined ? s.otp_login_enabled === "1" : p.otp_login_enabled,
      otp_withdraw_enabled: s.otp_withdraw_enabled !== undefined ? s.otp_withdraw_enabled === "1" : p.otp_withdraw_enabled,
      otp_forgot_password_enabled:
        s.otp_forgot_password_enabled !== undefined ? s.otp_forgot_password_enabled === "1" : p.otp_forgot_password_enabled,
      otp_length: s.otp_length ?? p.otp_length,
      otp_ttl_minutes: s.otp_ttl_minutes ?? p.otp_ttl_minutes,
      otp_resend_cooldown_seconds: s.otp_resend_cooldown_seconds ?? p.otp_resend_cooldown_seconds,
      otp_max_verify_attempts: s.otp_max_verify_attempts ?? p.otp_max_verify_attempts,
      otp_rate_limit_phone_per_hour: s.otp_rate_limit_phone_per_hour ?? p.otp_rate_limit_phone_per_hour,
      otp_rate_limit_ip_per_hour: s.otp_rate_limit_ip_per_hour ?? p.otp_rate_limit_ip_per_hour,
      signup_requires_admin_approval:
        s.signup_requires_admin_approval !== undefined
          ? s.signup_requires_admin_approval === "1" || s.signup_requires_admin_approval === "0"
            ? String(s.signup_requires_admin_approval)
            : ""
          : p.signup_requires_admin_approval,
      disable_new_registration: s.disable_new_registration !== undefined ? s.disable_new_registration === "1" : p.disable_new_registration,
      disable_all_logins: s.disable_all_logins !== undefined ? s.disable_all_logins === "1" : p.disable_all_logins,
      carry_forward_check_time: s.carry_forward_check_time != null && String(s.carry_forward_check_time) !== ""
        ? String(s.carry_forward_check_time)
        : p.carry_forward_check_time,
      instrument_maintain_check_time: s.instrument_maintain_check_time != null && String(s.instrument_maintain_check_time) !== ""
        ? String(s.instrument_maintain_check_time)
        : p.instrument_maintain_check_time,
      option_sell_intraday_margin: s.option_sell_intraday_margin != null && String(s.option_sell_intraday_margin) !== ""
        ? String(s.option_sell_intraday_margin)
        : p.option_sell_intraday_margin,
      option_sell_carry_margin: s.option_sell_carry_margin != null && String(s.option_sell_carry_margin) !== ""
        ? String(s.option_sell_carry_margin)
        : p.option_sell_carry_margin,
      policy_profit_exit_hold_minutes: s.policy_profit_exit_hold_minutes != null
        ? String(s.policy_profit_exit_hold_minutes)
        : p.policy_profit_exit_hold_minutes,
      policy_profit_sl_tp_hold_minutes: s.policy_profit_sl_tp_hold_minutes != null
        ? String(s.policy_profit_sl_tp_hold_minutes)
        : p.policy_profit_sl_tp_hold_minutes,
      market_start_1: s.market_start_1 ?? p.market_start_1,
      market_end_1: s.market_end_1 ?? p.market_end_1,
      market_start_2: s.market_start_2 ?? p.market_start_2,
      market_end_2: s.market_end_2 ?? p.market_end_2,
      market_new_trade_cutoff_1: s.market_new_trade_cutoff_1 ?? p.market_new_trade_cutoff_1,
      market_new_trade_cutoff_2: s.market_new_trade_cutoff_2 ?? p.market_new_trade_cutoff_2,
      weekend_holiday: s.weekend_holiday !== undefined ? s.weekend_holiday === "1" : p.weekend_holiday,
      today_holiday: s.today_holiday !== undefined ? s.today_holiday === "1" : p.today_holiday,
      equity_trading_halted: s.equity_trading_halted !== undefined ? s.equity_trading_halted === "1" : p.equity_trading_halted,
      mcx_trading_halted: s.mcx_trading_halted !== undefined ? s.mcx_trading_halted === "1" : p.mcx_trading_halted,
      equity_today_holiday: s.equity_today_holiday !== undefined ? s.equity_today_holiday === "1" : p.equity_today_holiday,
      mcx_today_holiday: s.mcx_today_holiday !== undefined ? s.mcx_today_holiday === "1" : p.mcx_today_holiday,
      upi_id: s.upi_id ?? p.upi_id,
      payment_qr_url: s.payment_qr_url ?? p.payment_qr_url,
      min_deposit_amount: s.min_deposit_amount ?? p.min_deposit_amount,
      min_withdraw_amount: s.min_withdraw_amount ?? p.min_withdraw_amount,
      withdraw_timing_enabled: s.withdraw_timing_enabled !== undefined ? s.withdraw_timing_enabled === "1" : p.withdraw_timing_enabled,
      withdraw_allowed_start: s.withdraw_allowed_start ?? p.withdraw_allowed_start,
      withdraw_allowed_end: s.withdraw_allowed_end ?? p.withdraw_allowed_end,
      bank_account_name: s.bank_account_name ?? p.bank_account_name,
      bank_account_number: s.bank_account_number ?? p.bank_account_number,
      bank_ifsc: s.bank_ifsc ?? p.bank_ifsc,
      bank_branch: s.bank_branch ?? p.bank_branch,
      bank_name: s.bank_name ?? p.bank_name,
      support_telegram: s.support_telegram ?? p.support_telegram,
      support_whatsapp: s.support_whatsapp ?? p.support_whatsapp,
      support_phone: s.support_phone ?? p.support_phone,
      support_email: s.support_email ?? p.support_email,
      kite_api_key: s.kite_api_key ?? p.kite_api_key,
      kite_api_secret: s.kite_api_secret ?? p.kite_api_secret,
      kite_user_id: s.kite_user_id ?? p.kite_user_id,
      kite_password_set: s.kite_password_set === "1",
      kite_totp_secret_set: s.kite_totp_secret_set === "1",
      kite_auto_renew_enabled: s.kite_auto_renew_enabled === "1",
      kite_auto_renew_check_time: s.kite_auto_renew_check_time || p.kite_auto_renew_check_time || "06:05",
      kite_auto_renew_retry_minutes: s.kite_auto_renew_retry_minutes || p.kite_auto_renew_retry_minutes || "5",
      kite_auto_renew_max_attempts: s.kite_auto_renew_max_attempts || p.kite_auto_renew_max_attempts || "6",
      kite_auto_renew_last_status: s.kite_auto_renew_last_status ?? p.kite_auto_renew_last_status,
      kite_access_token: s.kite_access_token ?? p.kite_access_token,
      binance_enabled: s.binance_enabled !== undefined ? s.binance_enabled === "1" : p.binance_enabled,
      crypto_trading_halted: s.crypto_trading_halted !== undefined ? s.crypto_trading_halted === "1" : p.crypto_trading_halted,
      binance_rest_base_url: s.binance_rest_base_url ?? p.binance_rest_base_url,
      binance_ws_base_url: s.binance_ws_base_url ?? p.binance_ws_base_url,
      binance_default_quote: s.binance_default_quote ?? p.binance_default_quote,
      forex_enabled: s.forex_enabled !== undefined ? s.forex_enabled === "1" : p.forex_enabled,
      forex_market_start: s.forex_market_start ?? p.forex_market_start,
      forex_market_end: s.forex_market_end ?? p.forex_market_end,
      forex_new_trade_cutoff: s.forex_new_trade_cutoff ?? p.forex_new_trade_cutoff,
      forex_trading_halted: s.forex_trading_halted !== undefined ? s.forex_trading_halted === "1" : p.forex_trading_halted,
      forex_today_holiday: s.forex_today_holiday !== undefined ? s.forex_today_holiday === "1" : p.forex_today_holiday,
      forex_weekend_holiday: s.forex_weekend_holiday !== undefined ? s.forex_weekend_holiday !== "0" : p.forex_weekend_holiday,
      comex_enabled: s.comex_enabled !== undefined ? s.comex_enabled === "1" : p.comex_enabled,
      comex_market_start: s.comex_market_start ?? p.comex_market_start,
      comex_market_end: s.comex_market_end ?? p.comex_market_end,
      comex_new_trade_cutoff: s.comex_new_trade_cutoff ?? p.comex_new_trade_cutoff,
      comex_trading_halted: s.comex_trading_halted !== undefined ? s.comex_trading_halted === "1" : p.comex_trading_halted,
      comex_today_holiday: s.comex_today_holiday !== undefined ? s.comex_today_holiday === "1" : p.comex_today_holiday,
      indices_enabled: s.indices_enabled !== undefined ? s.indices_enabled === "1" : p.indices_enabled,
      indices_market_start: s.indices_market_start ?? p.indices_market_start,
      indices_market_end: s.indices_market_end ?? p.indices_market_end,
      indices_new_trade_cutoff: s.indices_new_trade_cutoff ?? p.indices_new_trade_cutoff,
      indices_trading_halted: s.indices_trading_halted !== undefined ? s.indices_trading_halted === "1" : p.indices_trading_halted,
      indices_today_holiday: s.indices_today_holiday !== undefined ? s.indices_today_holiday === "1" : p.indices_today_holiday,
      us_stocks_enabled: s.us_stocks_enabled !== undefined ? s.us_stocks_enabled === "1" : p.us_stocks_enabled,
      us_stocks_market_start: s.us_stocks_market_start ?? p.us_stocks_market_start,
      us_stocks_market_end: s.us_stocks_market_end ?? p.us_stocks_market_end,
      us_stocks_new_trade_cutoff: s.us_stocks_new_trade_cutoff ?? p.us_stocks_new_trade_cutoff,
      us_stocks_trading_halted: s.us_stocks_trading_halted !== undefined ? s.us_stocks_trading_halted === "1" : p.us_stocks_trading_halted,
      us_stocks_today_holiday: s.us_stocks_today_holiday !== undefined ? s.us_stocks_today_holiday === "1" : p.us_stocks_today_holiday,
      us_stocks_weekend_holiday: s.us_stocks_weekend_holiday !== undefined ? s.us_stocks_weekend_holiday !== "0" : p.us_stocks_weekend_holiday,
      position_netting_stocks: s.position_netting_stocks !== undefined ? s.position_netting_stocks !== "0" : p.position_netting_stocks,
      position_netting_us_stocks: s.position_netting_us_stocks !== undefined ? s.position_netting_us_stocks !== "0" : p.position_netting_us_stocks,
      position_netting_crypto: s.position_netting_crypto !== undefined ? s.position_netting_crypto !== "0" : p.position_netting_crypto,
      position_netting_forex: s.position_netting_forex !== undefined ? s.position_netting_forex !== "0" : p.position_netting_forex,
      position_netting_comex: s.position_netting_comex !== undefined ? s.position_netting_comex !== "0" : p.position_netting_comex,
      position_netting_indices: s.position_netting_indices !== undefined ? s.position_netting_indices !== "0" : p.position_netting_indices,
      position_netting_options: s.position_netting_options !== undefined ? s.position_netting_options !== "0" : p.position_netting_options,
      position_netting_futures: s.position_netting_futures !== undefined ? s.position_netting_futures !== "0" : p.position_netting_futures,
      position_netting_mcx: s.position_netting_mcx !== undefined ? s.position_netting_mcx !== "0" : p.position_netting_mcx,
      lse_enabled: s.lse_enabled !== undefined ? s.lse_enabled === "1" : p.lse_enabled,
      lse_ws_url: s.lse_ws_url ?? p.lse_ws_url,
    }));
    if (s.lse_api_keys !== undefined) setLseApiKeys(parseLseApiKeys(s.lse_api_keys));
  };

  /* Generic patch helper */
  const patchSettings = async (payload) => {
    setSaving(true);
    try {
      const res  = await fetch(`${API_URL}/api/admin/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const data = await safeJson(res, {});
      if (!res.ok) { showMsg("error", data?.error || "Save failed"); return false; }
      if (data.settings) applySettings(data.settings);
      return true;
    } catch { showMsg("error", "Network error"); return false; }
    finally { setSaving(false); }
  };

  const changePassword = async () => {
    if (newPassword !== confirmPassword) { showMsg("error", "Passwords do not match."); return; }
    if (newPassword.length < 6) { showMsg("error", "Password must be at least 6 chars."); return; }
    setSaving(true);
    try {
      const res  = await fetch(`${API_URL}/api/admin/settings/change-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) { showMsg("error", data?.error || "Failed"); return; }
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
      showMsg("success", "Password updated.");
    } catch { showMsg("error", "Network error"); }
    finally { setSaving(false); }
  };

  const saveDestructivePassword = async () => {
    if (destructiveNew !== destructiveConfirm) {
      showMsg("error", "Destructive-action passwords do not match.");
      return;
    }
    if (destructiveNew.length < 8) {
      showMsg("error", "Destructive-action password must be at least 8 characters.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/settings/destructive-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          newPassword: destructiveNew,
          loginPassword: destructiveConfigured ? undefined : destructiveLoginPassword,
          currentDestructivePassword: destructiveConfigured ? destructiveCurrent : undefined,
        }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        showMsg("error", data?.error || "Failed to save destructive-action password");
        return;
      }
      setDestructiveConfigured(true);
      setDestructiveCurrent("");
      setDestructiveLoginPassword("");
      setDestructiveNew("");
      setDestructiveConfirm("");
      showMsg("success", data.message || "Destructive-action password saved.");
    } catch {
      showMsg("error", "Network error");
    } finally {
      setSaving(false);
    }
  };

  const loadTaxes = async () => {
    setTaxesLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/trading-taxes`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await safeJson(res, {});
      if (!res.ok) { showMsg("error", data?.error || "Failed to load taxes"); return; }
      setTaxes((data.taxes || []).map((t) => ({
        code: t.code || "",
        name: t.name || "",
        ratePercent: String(t.ratePercent ?? ""),
        basis: t.basis || "turnover",
        side: t.side || "both",
        enabled: t.enabled !== false,
      })));
    } catch { showMsg("error", "Network error loading taxes"); }
    finally { setTaxesLoading(false); }
  };

  useEffect(() => {
    if (activeTab === "fees" && token) loadTaxes();
  }, [activeTab, token]);

  const updateTax = (idx, key, val) => {
    setTaxes((prev) => prev.map((t, i) => (i === idx ? { ...t, [key]: val } : t)));
  };

  const addTax = () => setTaxes((prev) => [...prev, { ...EMPTY_TAX }]);

  const removeTax = (idx) => setTaxes((prev) => prev.filter((_, i) => i !== idx));

  const saveTaxes = async () => {
    const payload = taxes
      .filter((t) => String(t.name || "").trim())
      .map((t) => ({
        code: t.code,
        name: t.name,
        ratePercent: Number(t.ratePercent) || 0,
        basis: t.basis,
        side: t.side,
        enabled: t.enabled,
      }));
    setSaving(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/trading-taxes`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ taxes: payload }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) { showMsg("error", data?.error || "Save failed"); return; }
      setTaxes((data.taxes || []).map((t) => ({
        code: t.code || "",
        name: t.name || "",
        ratePercent: String(t.ratePercent ?? ""),
        basis: t.basis || "turnover",
        side: t.side || "both",
        enabled: t.enabled !== false,
      })));
      showMsg("success", "Taxes saved.");
    } catch { showMsg("error", "Network error"); }
    finally { setSaving(false); }
  };

  const checkMarket = async () => {
    setMktLoading(true); setMarketStatus(null);
    try {
      const res  = await fetch(`${API_URL}/api/admin/settings/market-status`, { headers: { Authorization: `Bearer ${token}` } });
      setMarketStatus(await safeJson(res, { error: "Failed to fetch" }));
    } catch { setMarketStatus({ error: "Failed to fetch" }); }
    setMktLoading(false);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden lg:flex-row lg:gap-5">
      <aside className="flex w-full shrink-0 flex-col min-h-0 lg:w-64 lg:overflow-hidden">
        <div className="mb-3 shrink-0 lg:mb-4">
          <h1 className="text-xl font-bold text-zinc-900 dark:text-foreground">Settings</h1>
          <p className="mt-1 text-sm text-zinc-500">Organised by category — pick a section on the left.</p>
        </div>

        {/* Mobile category pills */}
        <div className="mb-2 flex shrink-0 gap-1.5 overflow-x-auto pb-1 lg:hidden [scrollbar-width:thin]">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === id
                  ? "bg-primary text-white"
                  : "border border-zinc-200 bg-white text-zinc-600 dark:border-border dark:bg-zinc-900 dark:text-zinc-300"
              }`}
            >
              <Icon className="size-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Desktop sidebar — scrolls on its own */}
        <nav className="hidden min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain rounded-2xl border border-zinc-200 bg-card p-3 shadow-sm dark:border-border lg:block [scrollbar-width:thin]">
          {["App", "Trading", "Money", "Content", "Integrations"].map((group) => {
            const items = TABS.filter((t) => t.group === group);
            if (!items.length) return null;
            return (
              <div key={group}>
                <p className="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-zinc-400">{group}</p>
                <div className="space-y-0.5">
                  {items.map(({ id, label, desc, icon: Icon }) => {
                    const active = activeTab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setActiveTab(id)}
                        className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                          active
                            ? "bg-primary/10 text-primary"
                            : "text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800/60"
                        }`}
                      >
                        <Icon className={`mt-0.5 size-4 shrink-0 ${active ? "text-primary" : "text-zinc-400"}`} />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold leading-tight">{label}</span>
                          <span className={`mt-0.5 block text-[11px] leading-snug ${active ? "text-primary/80" : "text-zinc-400"}`}>
                            {desc}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="mb-3 shrink-0">
          <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">
            {TABS.find((t) => t.id === activeTab)?.label || "Settings"}
          </h2>
          <p className="text-sm text-zinc-500">
            {TABS.find((t) => t.id === activeTab)?.desc}
          </p>
        </div>

        <Toast msg={toast} onClear={clearToast} />

        {/* Content pane — scrolls separately from sidebar */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4 pr-0.5 [scrollbar-width:thin]">

      {/* ── BRANDING ─────────────────────────────────────── */}
      {activeTab === "branding" && (
        <div className="w-full max-w-2xl space-y-6">
          <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-zinc-900">App identity</h2>

            <Field label="App name">
              <Input value={form.app_name} onChange={(e) => set("app_name", e.target.value)} placeholder={APP_NAME} />
            </Field>

            <Field label="Light theme logo" hint="Shown on light UI · PNG / JPG / SVG · max 4 MB · also used for PWA / favicon">
              <ImageUploader
                endpoint="/api/admin/upload/logo?variant=light"
                currentUrl={form.app_logo_url}
                label="Light logo"
                onUploaded={(url) => set("app_logo_url", url)}
                previewClassName="bg-zinc-50"
              />
            </Field>

            <Field label="Dark theme logo" hint="Shown on dark UI (sidebar, headers, login, etc.) · falls back to light logo if empty">
              <ImageUploader
                endpoint="/api/admin/upload/logo?variant=dark"
                currentUrl={form.app_logo_dark_url}
                label="Dark logo"
                onUploaded={(url) => set("app_logo_dark_url", url)}
                previewClassName="bg-zinc-900 border-zinc-600"
              />
            </Field>

            <Field label="Trading price mode" hint="Controls quotes across watchlist, buy/sell, portfolio, history, and trade sheets.">
              <div className="mt-1 flex flex-wrap gap-2">
                {[
                  { id: "bid_ask", label: "Bid / Ask", desc: "Current style — Bid & Ask (optional LTP)" },
                  { id: "ltp", label: "LTP only", desc: "Show LTP everywhere — hide Bid/Ask" },
                ].map(({ id, label, desc }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => set("trading_price_mode", id)}
                    className={`flex min-w-[140px] flex-1 flex-col rounded-lg border px-3 py-2.5 text-left transition-colors ${
                      form.trading_price_mode === id
                        ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                        : "border-zinc-200 dark:border-border bg-card hover:border-zinc-300 dark:hover:border-zinc-600"
                    }`}
                  >
                    <span className="text-sm font-semibold text-zinc-900 dark:text-foreground">{label}</span>
                    <span className="text-[11px] text-zinc-500">{desc}</span>
                  </button>
                ))}
              </div>
            </Field>

            {form.trading_price_mode !== "ltp" && (
              <div className="flex items-center justify-between py-2 border-b border-zinc-100 pb-3">
                <div>
                  <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Show LTP with Bid/Ask</span>
                  <p className="text-[11px] text-zinc-400 mt-0.5">When off, Bid/Ask mode shows only Bid and Ask. Ignored in LTP-only mode.</p>
                </div>
                <button
                  type="button"
                  onClick={() => set("show_ltp_ui", !form.show_ltp_ui)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out outline-none ${
                    form.show_ltp_ui ? "bg-primary" : "bg-zinc-200"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      form.show_ltp_ui ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            )}

            <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-4 space-y-3 dark:border-amber-900/40 dark:bg-amber-950/20">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Beta notice popup</span>
                  <p className="text-[11px] text-zinc-400 mt-0.5">Shows once on the user dashboard until dismissed. Saving re-prompts users who already dismissed (new version).</p>
                </div>
                <button
                  type="button"
                  onClick={() => set("beta_popup_enabled", !form.beta_popup_enabled)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out outline-none ${
                    form.beta_popup_enabled ? "bg-primary" : "bg-zinc-200"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      form.beta_popup_enabled ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
              <Field label="Popup title">
                <Input
                  value={form.beta_popup_title}
                  onChange={(e) => set("beta_popup_title", e.target.value)}
                  placeholder="Beta Version"
                  disabled={!form.beta_popup_enabled}
                />
              </Field>
              <Field label="Popup message">
                <textarea
                  rows={4}
                  value={form.beta_popup_message}
                  onChange={(e) => set("beta_popup_message", e.target.value)}
                  placeholder="Tell users this is beta and to report bugs to support…"
                  disabled={!form.beta_popup_enabled}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-primary focus:ring-1 focus:ring-primary disabled:opacity-50 dark:border-border dark:bg-card dark:text-foreground"
                />
              </Field>
              <SaveBtn
                saving={saving}
                label="Save beta notice"
                onClick={async () => {
                  const nextVersion = String(Number(form.beta_popup_version || 1) + 1);
                  const ok = await patchSettings({
                    beta_popup_enabled: form.beta_popup_enabled ? "1" : "0",
                    beta_popup_title: form.beta_popup_title || "Beta Version",
                    beta_popup_message: form.beta_popup_message || "",
                    beta_popup_version: nextVersion,
                  });
                  if (ok) {
                    set("beta_popup_version", nextVersion);
                    showMsg("success", "Beta notice saved. Users who dismissed it will see it again.");
                  }
                }}
              />
            </div>

            <Field label="App type" hint="Normal = current live app. Paper = paper trading mode (extra settings later).">
              <div className="mt-1 flex flex-wrap gap-2">
                {[
                  { id: "normal", label: "Normal", desc: "Current app — no change" },
                  { id: "paper", label: "Paper", desc: "Paper trading mode" },
                ].map(({ id, label, desc }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => set("app_type", id)}
                    className={`flex min-w-[140px] flex-1 flex-col rounded-lg border px-3 py-2.5 text-left transition-colors ${
                      form.app_type === id
                        ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                        : "border-zinc-200 dark:border-border bg-card hover:border-zinc-300 dark:hover:border-zinc-600"
                    }`}
                  >
                    <span className="text-sm font-semibold text-zinc-900">{label}</span>
                    <span className="text-[11px] text-zinc-500">{desc}</span>
                  </button>
                ))}
              </div>
            </Field>

            {form.app_type === "paper" && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                Paper mode: single virtual wallet, instant add balance, no FDs/withdrawals. Click <strong>Save</strong> below, then hard-refresh the user app (or reopen the tab).
              </div>
            )}

            <SaveBtn saving={saving} onClick={async () => {
              const ok = await patchSettings({
                app_name: form.app_name,
                app_logo_url: form.app_logo_url,
                app_logo_dark_url: form.app_logo_dark_url,
                app_type: form.app_type,
                show_ltp_ui: form.show_ltp_ui ? "1" : "0",
                trading_price_mode: form.trading_price_mode === "ltp" ? "ltp" : "bid_ask",
              });
              if (ok) showMsg("success", "Branding settings saved.");
            }} />
          </section>
        </div>
      )}

      {/* ── SECURITY ─────────────────────────────────────── */}
      {activeTab === "security" && (
        <div className="grid w-full gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-zinc-900">Admin password</h2>
            <Field label="Current password">
              <Input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="••••••••" />
            </Field>
            <Field label="New password">
              <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="••••••••" />
            </Field>
            <Field label="Confirm new password">
              <Input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="••••••••" />
            </Field>
            <SaveBtn saving={saving} onClick={changePassword} label="Change password" />
          </section>

          {isSuperAdmin && (
            <section className="rounded-xl border border-red-200 bg-red-50/50 p-6 shadow-sm space-y-4 dark:border-red-900 dark:bg-red-950/20">
              <div className="flex items-start gap-3">
                <div className="rounded-lg bg-red-100 p-2 text-red-700 dark:bg-red-950 dark:text-red-300">
                  <Key className="size-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">Destructive-action password</h2>
                  <p className="mt-1 text-xs text-zinc-500">
                    Separate from login password. Required for admins with Users access to clear trading history or permanently delete a client account.
                  </p>
                  {destructiveStatusLoaded && (
                    <p className={`mt-1 text-xs font-semibold ${destructiveConfigured ? "text-emerald-600" : "text-red-600"}`}>
                      {destructiveConfigured ? "Configured" : "Not configured"}
                    </p>
                  )}
                </div>
              </div>
              {destructiveConfigured ? (
                <Field label="Current destructive-action password">
                  <Input type="password" value={destructiveCurrent} onChange={(e) => setDestructiveCurrent(e.target.value)} placeholder="••••••••" />
                </Field>
              ) : (
                <Field label="Your current login password" hint="Required only for initial setup">
                  <Input type="password" value={destructiveLoginPassword} onChange={(e) => setDestructiveLoginPassword(e.target.value)} placeholder="••••••••" />
                </Field>
              )}
              <Field label={destructiveConfigured ? "New destructive-action password" : "Destructive-action password"}>
                <Input type="password" value={destructiveNew} onChange={(e) => setDestructiveNew(e.target.value)} placeholder="Minimum 8 characters" />
              </Field>
              <Field label="Confirm destructive-action password">
                <Input type="password" value={destructiveConfirm} onChange={(e) => setDestructiveConfirm(e.target.value)} placeholder="••••••••" />
              </Field>
              <SaveBtn
                saving={saving}
                onClick={saveDestructivePassword}
                label={destructiveConfigured ? "Change destructive password" : "Set destructive password"}
              />
            </section>
          )}

          <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-4 lg:col-span-2">
            <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">Device &amp; session limits</h2>
            <p className="text-sm text-zinc-500">How many simultaneous logins each user may have. Oldest session is logged out when the limit is exceeded.</p>
            <Field
              label="Max devices per account (global)"
              hint="Use 0 for unlimited. Per-user overrides available in Manage User."
            >
              <Input
                type="number"
                min="0"
                step="1"
                placeholder="3"
                value={form.max_concurrent_sessions_default}
                onChange={(e) => set("max_concurrent_sessions_default", e.target.value)}
              />
            </Field>
            <SaveBtn saving={saving} label="Save session limit" onClick={async () => {
              const ok = await patchSettings({
                max_concurrent_sessions_default: form.max_concurrent_sessions_default,
              });
              if (ok) showMsg("success", "Session limit saved.");
            }} />
          </section>

          <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-4 lg:col-span-2">
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">SMS OTP (Renflair)</h2>
              <p className="mt-1 text-xs text-zinc-500">
                Text OTP via Renflair V1 API. Rate limits apply per phone and per IP to reduce abuse.
              </p>
            </div>
            <Field label="Renflair API key" hint="From your Renflair dashboard — never share publicly">
              <Input
                type="password"
                value={form.sms_renflair_api_key}
                onChange={(e) => set("sms_renflair_api_key", e.target.value)}
                placeholder="Paste API key"
                autoComplete="off"
              />
            </Field>
            <Field label="SMS app label" hint="Optional — used in the provider message">
              <Input
                value={form.sms_otp_app_label}
                onChange={(e) => set("sms_otp_app_label", e.target.value)}
                placeholder="Defaults to app name"
              />
            </Field>

            {[
              ["otp_enabled", "Enable SMS OTP (master switch)"],
              ["otp_signup_enabled", "Require OTP on signup"],
              ["otp_login_enabled", "Require OTP on login (after password)"],
              ["otp_withdraw_enabled", "Require OTP on withdraw (future hook)"],
              ["otp_forgot_password_enabled", "Require OTP on forgot password (future hook)"],
            ].map(([key, label]) => (
              <div key={key} className="flex items-center justify-between gap-3 border-b border-zinc-100 py-2 dark:border-border">
                <span className="text-sm text-zinc-700 dark:text-zinc-300">{label}</span>
                <button
                  type="button"
                  onClick={() => set(key, !form[key])}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${form[key] ? "bg-primary" : "bg-zinc-200"}`}
                >
                  <span className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow transition ${form[key] ? "translate-x-5" : "translate-x-0"}`} />
                </button>
              </div>
            ))}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="OTP digits">
                <Input type="number" min="4" max="8" value={form.otp_length} onChange={(e) => set("otp_length", e.target.value)} />
              </Field>
              <Field label="OTP valid (minutes)">
                <Input type="number" min="3" max="30" value={form.otp_ttl_minutes} onChange={(e) => set("otp_ttl_minutes", e.target.value)} />
              </Field>
              <Field label="Resend cooldown (sec)">
                <Input type="number" min="30" max="300" value={form.otp_resend_cooldown_seconds} onChange={(e) => set("otp_resend_cooldown_seconds", e.target.value)} />
              </Field>
              <Field label="Max wrong attempts">
                <Input type="number" min="3" max="10" value={form.otp_max_verify_attempts} onChange={(e) => set("otp_max_verify_attempts", e.target.value)} />
              </Field>
              <Field label="Sends / phone / hour">
                <Input type="number" min="1" max="20" value={form.otp_rate_limit_phone_per_hour} onChange={(e) => set("otp_rate_limit_phone_per_hour", e.target.value)} />
              </Field>
              <Field label="Sends / IP / hour">
                <Input type="number" min="5" max="100" value={form.otp_rate_limit_ip_per_hour} onChange={(e) => set("otp_rate_limit_ip_per_hour", e.target.value)} />
              </Field>
            </div>

            <Field
              label="New account approval"
              hint="Controls whether users can log in immediately after signup"
            >
              <select
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-border dark:bg-zinc-900"
                value={form.signup_requires_admin_approval}
                onChange={(e) => set("signup_requires_admin_approval", e.target.value)}
              >
                <option value="">Default (paper: instant, live: admin approval)</option>
                <option value="0">Instant — user can log in after signup</option>
                <option value="1">Admin approval required before first login</option>
              </select>
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ["disable_new_registration", "Block new signups"],
                ["disable_all_logins", "Block all logins"],
              ].map(([key, label]) => (
                <div key={key} className="flex items-center justify-between gap-3 rounded-lg border border-zinc-100 px-3 py-2 dark:border-border">
                  <span className="text-sm text-zinc-700 dark:text-zinc-300">{label}</span>
                  <button
                    type="button"
                    onClick={() => set(key, !form[key])}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${form[key] ? "bg-red-500" : "bg-zinc-200"}`}
                  >
                    <span className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow transition ${form[key] ? "translate-x-5" : "translate-x-0"}`} />
                  </button>
                </div>
              ))}
            </div>

            <SaveBtn
              saving={saving}
              label="Save OTP & registration"
              onClick={async () => {
                const ok = await patchSettings({
                  sms_renflair_api_key: form.sms_renflair_api_key,
                  sms_otp_app_label: form.sms_otp_app_label,
                  otp_enabled: form.otp_enabled,
                  otp_signup_enabled: form.otp_signup_enabled,
                  otp_login_enabled: form.otp_login_enabled,
                  otp_withdraw_enabled: form.otp_withdraw_enabled,
                  otp_forgot_password_enabled: form.otp_forgot_password_enabled,
                  otp_length: form.otp_length,
                  otp_ttl_minutes: form.otp_ttl_minutes,
                  otp_resend_cooldown_seconds: form.otp_resend_cooldown_seconds,
                  otp_max_verify_attempts: form.otp_max_verify_attempts,
                  otp_rate_limit_phone_per_hour: form.otp_rate_limit_phone_per_hour,
                  otp_rate_limit_ip_per_hour: form.otp_rate_limit_ip_per_hour,
                  signup_requires_admin_approval: form.signup_requires_admin_approval,
                  disable_new_registration: form.disable_new_registration,
                  disable_all_logins: form.disable_all_logins,
                });
                if (ok) showMsg("success", "OTP and registration rules saved.");
              }}
            />
          </section>
        </div>
      )}

      {/* ── PUSH / FCM ───────────────────────────────────── */}
      {activeTab === "push" && (
        <div className="w-full max-w-2xl space-y-6">
          <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">Firebase Cloud Messaging</h2>
            <p className="text-xs text-zinc-500">
              Paste your Firebase web app config and service account credentials. Users enable push from the dashboard banner or profile settings.
            </p>

            <div className="flex items-center justify-between py-2 border-b border-zinc-100 dark:border-border">
              <div>
                <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Enable push notifications</span>
                <p className="text-[11px] text-zinc-400 mt-0.5">When off, in-app notifications still work but no FCM push is sent.</p>
              </div>
              <button
                type="button"
                onClick={() => set("firebase_enabled", !form.firebase_enabled)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${form.firebase_enabled ? "bg-primary" : "bg-zinc-200"}`}
              >
                <span className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow transition ${form.firebase_enabled ? "translate-x-5" : "translate-x-0"}`} />
              </button>
            </div>

            <div className="flex items-center justify-between py-2 border-b border-zinc-100 dark:border-border">
              <div>
                <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Show push debug tab</span>
                <p className="text-[11px] text-zinc-400 mt-0.5">When on, admins see a Debug tab on Notifications with delivery logs.</p>
              </div>
              <button
                type="button"
                onClick={() => set("push_debug_enabled", !form.push_debug_enabled)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${form.push_debug_enabled ? "bg-primary" : "bg-zinc-200"}`}
              >
                <span className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow transition ${form.push_debug_enabled ? "translate-x-5" : "translate-x-0"}`} />
              </button>
            </div>

            <Field label="Firebase API key" hint="Web app config → apiKey">
              <Input value={form.firebase_api_key} onChange={(e) => set("firebase_api_key", e.target.value)} placeholder="AIza..." />
            </Field>
            <Field label="Auth domain">
              <Input value={form.firebase_auth_domain} onChange={(e) => set("firebase_auth_domain", e.target.value)} placeholder="your-app.firebaseapp.com" />
            </Field>
            <Field label="Project ID">
              <Input value={form.firebase_project_id} onChange={(e) => set("firebase_project_id", e.target.value)} placeholder="your-project-id" />
            </Field>
            <Field label="Messaging sender ID">
              <Input value={form.firebase_messaging_sender_id} onChange={(e) => set("firebase_messaging_sender_id", e.target.value)} placeholder="123456789" />
            </Field>
            <Field label="App ID">
              <Input value={form.firebase_app_id} onChange={(e) => set("firebase_app_id", e.target.value)} placeholder="1:123:web:abc" />
            </Field>
            <Field label="VAPID key (Web Push certificate)" hint="Firebase Console → Cloud Messaging → Web configuration">
              <Input value={form.firebase_vapid_key} onChange={(e) => set("firebase_vapid_key", e.target.value)} placeholder="BElx..." />
            </Field>

            <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-4 space-y-3 dark:border-amber-900/40 dark:bg-amber-950/20">
              <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">Service account (server-side only)</p>
              <Field label="Client email">
                <Input value={form.firebase_client_email} onChange={(e) => set("firebase_client_email", e.target.value)} placeholder="firebase-adminsdk@....iam.gserviceaccount.com" />
              </Field>
              <Field label="Private key" hint="Full private_key from JSON (including BEGIN/END lines)">
                <textarea
                  rows={5}
                  value={form.firebase_private_key}
                  onChange={(e) => set("firebase_private_key", e.target.value)}
                  placeholder="-----BEGIN PRIVATE KEY-----"
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-mono dark:border-border dark:bg-zinc-900 dark:text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
                />
              </Field>
            </div>

            <SaveBtn saving={saving} label="Save push settings" onClick={async () => {
              const ok = await patchSettings({
                firebase_enabled: form.firebase_enabled ? "1" : "0",
                push_debug_enabled: form.push_debug_enabled ? "1" : "0",
                firebase_api_key: form.firebase_api_key,
                firebase_auth_domain: form.firebase_auth_domain,
                firebase_project_id: form.firebase_project_id,
                firebase_messaging_sender_id: form.firebase_messaging_sender_id,
                firebase_app_id: form.firebase_app_id,
                firebase_vapid_key: form.firebase_vapid_key,
                firebase_client_email: form.firebase_client_email,
                firebase_private_key: form.firebase_private_key,
              });
              if (ok) showMsg("success", "Push / FCM settings saved.");
            }} />
          </section>
        </div>
      )}

      {/* ── TRADING & RISK ───────────────────────────────── */}
      {activeTab === "trading" && (
        <div className="w-full space-y-6">
          <OptionSpreadSettingsCard
            form={form}
            set={set}
            saving={saving}
            onSave={async () => {
              const ok = await patchSettings({
                option_spread_percent: form.option_spread_percent,
                option_spread_cap_rs: form.option_spread_cap_rs,
                mcx_option_spread_percent: form.mcx_option_spread_percent,
                mcx_option_spread_cap_rs: form.mcx_option_spread_cap_rs,
              });
              if (ok) showMsg("success", "Option CE/PE spread saved (NFO + MCX).");
            }}
          />

          <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-6">
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">Leverage by segment</h2>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">Trading multipliers for each segment and order type, plus margin and profit-hold policy.</p>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {[
                { title: "Stocks (Equity Cash)", intra: "leverage_stocks_intraday", carry: "leverage_stocks_carry", intraLabel: "Intraday (MIS)", carryLabel: "Carry (CNC)" },
                { title: "Options", intra: "leverage_options_intraday", carry: "leverage_options_carry", intraLabel: "Intraday (MIS)", carryLabel: "Carry (NRML)" },
                { title: "Futures", intra: "leverage_futures_intraday", carry: "leverage_futures_carry", intraLabel: "Intraday (MIS)", carryLabel: "Carry (NRML)" },
                { title: "NFO Index (Nifty/Sensex)", intra: "leverage_nfo_index_intraday", carry: "leverage_nfo_index_carry", intraLabel: "Intraday (MIS)", carryLabel: "Carry (NRML)", hint: "IDX spot + CE/PE on NFO indices — not MCX or intl." },
                { title: "MCX", intra: "leverage_mcx_intraday", carry: "leverage_mcx_carry", intraLabel: "Intraday (MIS)", carryLabel: "Carry (NRML)" },
                { title: "Crypto (24/7)", intra: "leverage_crypto_intraday", carry: "leverage_crypto_carry", intraLabel: "Intraday", carryLabel: "Carry" },
                { title: "Forex (24/5)", intra: "leverage_forex_intraday", carry: "leverage_forex_carry", intraLabel: "Intraday", carryLabel: "Carry" },
                { title: "COMEX", intra: "leverage_comex_intraday", carry: "leverage_comex_carry", intraLabel: "Intraday", carryLabel: "Carry" },
                { title: "Global Indices (Intl)", intra: "leverage_indices_intraday", carry: "leverage_indices_carry", intraLabel: "Intraday", carryLabel: "Carry" },
                { title: "US Stocks", intra: "leverage_us_stocks_intraday", carry: "leverage_us_stocks_carry", intraLabel: "Intraday", carryLabel: "Carry" },
              ].map(({ title, intra, carry, intraLabel, carryLabel, hint }) => (
                <div key={intra} className="rounded-lg border border-zinc-100 dark:border-border bg-zinc-50/50 dark:bg-zinc-800/50 p-4 space-y-3">
                  <h3 className="text-sm font-bold text-zinc-800 dark:text-foreground">{title}</h3>
                  {hint && <p className="text-[10px] text-zinc-500 -mt-1">{hint}</p>}
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={intraLabel}>
                      <Input type="number" min="1" step="0.1" value={form[intra]}
                        onChange={(e) => set(intra, e.target.value)} />
                    </Field>
                    <Field label={carryLabel}>
                      <Input type="number" min="1" step="0.1" value={form[carry]}
                        onChange={(e) => set(carry, e.target.value)} />
                    </Field>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-6 lg:grid-cols-2 border-t border-zinc-100 dark:border-border pt-6">
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-zinc-800 dark:text-foreground">Margin &amp; Liquidation</h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Free Margin = Equity − Used Margin. Portfolio monitor squares off the worst-loss trade when
                  open loss reaches your max % of wallet (e.g. 70 on ₹1000 → act at ₹700 loss).
                </p>
                <Field label="Margin Call Level (%)" hint="Warning threshold on broker margin level (Equity ÷ Used × 100).">
                  <Input type="number" min="0" max="1000" step="1" placeholder="120" value={form.margin_call_level_percent}
                    onChange={(e) => set("margin_call_level_percent", e.target.value)} />
                </Field>
                <Field
                  label="Max open loss (% of wallet)"
                  hint="Close the most loss-making position when open loss reaches this % of main wallet. Per-user override in Manage User. Example: 70 = ₹700 loss on ₹1000."
                >
                  <Input type="number" min="0" max="100" step="1" placeholder="e.g. 70" value={form.app_loss_limit_percent}
                    onChange={(e) => set("app_loss_limit_percent", e.target.value)} />
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    Current: {form.app_loss_limit_percent === "" ? "Disabled (not set)" : `${form.app_loss_limit_percent}% of wallet`}
                  </p>
                </Field>
                <Field
                  label="Minimum margin to open trade (₹)"
                  hint="Users need at least this much free margin AND each new trade must block at least this much margin (not wallet balance alone). Applies to all markets and watchlist. Set 0 to disable."
                >
                  <Input
                    type="number"
                    min="0"
                    step="1"
                    placeholder="e.g. 500"
                    value={form.min_free_margin_to_trade}
                    onChange={(e) => set("min_free_margin_to_trade", e.target.value)}
                  />
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    Current:{" "}
                    {!form.min_free_margin_to_trade || Number(form.min_free_margin_to_trade) <= 0
                      ? "Disabled — any trade size allowed if margin is sufficient"
                      : `Minimum ₹${Number(form.min_free_margin_to_trade).toLocaleString("en-IN")} free margin + ₹${Number(form.min_free_margin_to_trade).toLocaleString("en-IN")} trade margin per new order`}
                  </p>
                </Field>
                <Field
                  label="Default bonus wallet usage (%)"
                  hint="When admin grants bonus balance, this % of each order total can be paid from bonus wallet unless overridden per user. Example: 5 = up to 5% of order margin+charges from bonus."
                >
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    placeholder="5"
                    value={form.bonus_wallet_usage_percent}
                    onChange={(e) => set("bonus_wallet_usage_percent", e.target.value)}
                  />
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    Current: {form.bonus_wallet_usage_percent === "" ? "0% (disabled)" : `${form.bonus_wallet_usage_percent}% of order total`}
                  </p>
                </Field>
                <Field label="Carry Forward Check Time (IST)" hint="Runs once per day at this time, then stays silent. Use e.g. 02:30 to settle previous-day overnight MIS, or 23:30 for same-night cutoff.">
                  <Input type="time" value={form.carry_forward_check_time}
                    onChange={(e) => set("carry_forward_check_time", e.target.value)} />
                </Field>
                <Field label="Instrument Maintain Time (IST)" hint="Nightly job: cleanup expiries due today, keep max expiries, rebuild ATM strikes, refresh futures tokens. Default 23:50.">
                  <Input type="time" value={form.instrument_maintain_check_time}
                    onChange={(e) => set("instrument_maintain_check_time", e.target.value)} />
                </Field>
                <div className="rounded-lg border border-amber-200/80 bg-amber-50/50 p-3 space-y-3 dark:border-amber-900/40 dark:bg-amber-950/20">
                  <div>
                    <h4 className="text-sm font-bold text-zinc-800 dark:text-foreground">Option sell margin (CE/PE only)</h4>
                    <p className="mt-1 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                      Fixed ₹ per lot for NSE/MCX option writing. Intraday sell blocks the MIS amount.
                      At carry time, needs (Carry − Intraday) extra free margin; otherwise the short is liquidated.
                      Futures shorts still use LTP ÷ leverage.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Intraday (MIS) ₹ / lot">
                      <Input
                        type="number"
                        min="0"
                        step="1"
                        value={form.option_sell_intraday_margin}
                        onChange={(e) => set("option_sell_intraday_margin", e.target.value)}
                      />
                    </Field>
                    <Field label="Carry (NRML) ₹ / lot">
                      <Input
                        type="number"
                        min="0"
                        step="1"
                        value={form.option_sell_carry_margin}
                        onChange={(e) => set("option_sell_carry_margin", e.target.value)}
                      />
                    </Field>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <h3 className="text-sm font-bold text-zinc-800 dark:text-foreground">Trading Policy (Profit Hold)</h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Minimum hold time while in profit before exit or SL/TP. Set to 0 to disable. Per-user overrides in Admin → Users.
                </p>
                <Field label="Profit Exit Hold (minutes)">
                  <Input type="number" min="0" step="1" placeholder="0 = disabled"
                    value={form.policy_profit_exit_hold_minutes}
                    onChange={(e) => set("policy_profit_exit_hold_minutes", e.target.value)} />
                </Field>
                <Field label="Profit SL/TP Hold (minutes)">
                  <Input type="number" min="0" step="1" placeholder="0 = disabled"
                    value={form.policy_profit_sl_tp_hold_minutes}
                    onChange={(e) => set("policy_profit_sl_tp_hold_minutes", e.target.value)} />
                </Field>
              </div>
            </div>

            <div className="pt-2 border-t border-zinc-100 dark:border-border">
              <SaveBtn saving={saving} onClick={async () => {
                const ok = await patchSettings({
                  leverage_stocks_intraday: form.leverage_stocks_intraday,
                  leverage_stocks_carry: form.leverage_stocks_carry,
                  leverage_options_intraday: form.leverage_options_intraday,
                  leverage_options_carry: form.leverage_options_carry,
                  leverage_futures_intraday: form.leverage_futures_intraday,
                  leverage_futures_carry: form.leverage_futures_carry,
                  leverage_nfo_index_intraday: form.leverage_nfo_index_intraday,
                  leverage_nfo_index_carry: form.leverage_nfo_index_carry,
                  leverage_mcx_intraday: form.leverage_mcx_intraday,
                  leverage_mcx_carry: form.leverage_mcx_carry,
                  leverage_crypto_intraday: form.leverage_crypto_intraday,
                  leverage_crypto_carry: form.leverage_crypto_carry,
                  leverage_forex_intraday: form.leverage_forex_intraday,
                  leverage_forex_carry: form.leverage_forex_carry,
                  leverage_comex_intraday: form.leverage_comex_intraday,
                  leverage_comex_carry: form.leverage_comex_carry,
                  leverage_indices_intraday: form.leverage_indices_intraday,
                  leverage_indices_carry: form.leverage_indices_carry,
                  leverage_us_stocks_intraday: form.leverage_us_stocks_intraday,
                  leverage_us_stocks_carry: form.leverage_us_stocks_carry,
                  app_loss_limit_percent: form.app_loss_limit_percent,
                  margin_call_level_percent: form.margin_call_level_percent,
                  min_free_margin_to_trade: form.min_free_margin_to_trade,
                  bonus_wallet_usage_percent: form.bonus_wallet_usage_percent,
                  carry_forward_check_time: form.carry_forward_check_time,
                  instrument_maintain_check_time: form.instrument_maintain_check_time,
                  option_sell_intraday_margin: form.option_sell_intraday_margin,
                  option_sell_carry_margin: form.option_sell_carry_margin,
                  policy_profit_exit_hold_minutes: form.policy_profit_exit_hold_minutes,
                  policy_profit_sl_tp_hold_minutes: form.policy_profit_sl_tp_hold_minutes,
                  option_spread_percent: form.option_spread_percent,
                  option_spread_cap_rs: form.option_spread_cap_rs,
                });
                if (ok) showMsg("success", "Leverage & trading policy settings saved.");
              }} />
            </div>
          </section>
        </div>
      )}

      {/* ── FEES & TAXES ─────────────────────────────────── */}
      {activeTab === "fees" && (
        <div className="w-full space-y-6">
          <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-4 max-w-2xl">
            <div>
              <h2 className="text-base font-bold text-zinc-900">Brokerage</h2>
              <p className="text-sm text-zinc-500 mt-1">Flat brokerage charged on orders and exits when enabled.</p>
            </div>
            <Field label="Brokerage amount">
              <Input type="number" min="0" step="0.01" value={form.brokerage_amount}
                onChange={(e) => set("brokerage_amount", e.target.value)} placeholder="0" />
            </Field>
            <div className="flex items-center justify-between py-2 border-b border-zinc-100 pb-3">
              <div>
                <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Enable Brokerage</span>
                <p className="text-[11px] text-zinc-400 mt-0.5">Toggle to charge flat brokerage fees on orders and exits.</p>
              </div>
              <button
                type="button"
                onClick={() => set("brokerage_enabled", !form.brokerage_enabled)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out outline-none ${
                  form.brokerage_enabled ? "bg-primary" : "bg-zinc-200"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                    form.brokerage_enabled ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
            <SaveBtn saving={saving} label="Save brokerage" onClick={async () => {
              const ok = await patchSettings({
                brokerage_amount: form.brokerage_amount,
                brokerage_enabled: form.brokerage_enabled ? "1" : "0",
              });
              if (ok) showMsg("success", "Brokerage settings saved.");
            }} />
          </section>

          <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-4">
            <div>
              <h2 className="text-base font-bold text-zinc-900">Trading taxes & charges</h2>
              <p className="text-sm text-zinc-500 mt-1">
                Applied silently on option exit (brokerage + taxes deducted from options balance).
                Exit brokerage uses the flat amount from Brokerage settings above.
              </p>
            </div>

            {taxesLoading ? (
              <div className="flex justify-center py-10">
                <Loader2 className="size-6 animate-spin text-primary" />
              </div>
            ) : (
              <div className="space-y-3">
                {taxes.length === 0 && (
                  <p className="text-sm text-zinc-400 py-4 text-center">No taxes configured. Add one below.</p>
                )}
                {taxes.map((tax, idx) => (
                  <div key={idx} className="rounded-lg border border-zinc-200 p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <label className="flex items-center gap-2 text-sm font-medium text-zinc-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tax.enabled}
                          onChange={(e) => updateTax(idx, "enabled", e.target.checked)}
                          className="rounded border-zinc-300 text-primary focus:ring-primary"
                        />
                        Enabled
                      </label>
                      <button
                        type="button"
                        onClick={() => removeTax(idx)}
                        className="flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Name">
                        <Input value={tax.name} onChange={(e) => updateTax(idx, "name", e.target.value)} placeholder="e.g. STT" />
                      </Field>
                      <Field label="Code" hint="unique id">
                        <Input value={tax.code} onChange={(e) => updateTax(idx, "code", e.target.value)} placeholder="e.g. stt" />
                      </Field>
                      <Field label="Rate %" hint="percent">
                        <Input type="number" min="0" step="0.000001" value={tax.ratePercent}
                          onChange={(e) => updateTax(idx, "ratePercent", e.target.value)} placeholder="0.15" />
                      </Field>
                      <Field label="Basis">
                        <select
                          value={tax.basis}
                          onChange={(e) => updateTax(idx, "basis", e.target.value)}
                          className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-primary"
                        >
                          <option value="turnover">% of turnover (premium × qty)</option>
                          <option value="taxable_charges">% of brokerage + exchange + SEBI (GST)</option>
                        </select>
                      </Field>
                      <Field label="Applies on exit side">
                        <select
                          value={tax.side}
                          onChange={(e) => updateTax(idx, "side", e.target.value)}
                          className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-primary"
                        >
                          <option value="sell">Sell (close long)</option>
                          <option value="buy">Buy (close short)</option>
                          <option value="both">Both</option>
                        </select>
                      </Field>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={addTax}
              className="flex items-center gap-2 rounded-lg border border-dashed border-zinc-300 px-4 py-2.5 text-sm font-medium text-zinc-600 hover:border-primary hover:text-primary w-full justify-center"
            >
              <Plus className="size-4" /> Add tax
            </button>

            <div className="rounded-lg border border-amber-100 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <p className="font-semibold mb-1">Taxes are not charged</p>
              <p>
                Order charges are brokerage only (global, per-user, and distributor extra/share on entry and exit).
                Tax rows below are ignored by the engine and kept only for historical reference.
              </p>
            </div>

            <SaveBtn saving={saving} label="Save taxes" onClick={saveTaxes} />
          </section>
        </div>
      )}

      {/* ── MARKETS (all timing + enable toggles) ───────── */}
      {activeTab === "markets" && (
        <div className="w-full space-y-6">
          <section className="rounded-xl border-2 border-dashed border-primary/30 bg-primary/5 p-6">
            <h2 className="mb-1 flex items-center gap-2 text-base font-bold text-zinc-900">
              <AlertCircle className="size-4 text-primary" />Check Indian market status
            </h2>
            <p className="mb-4 text-sm text-zinc-500">Verify NSE/BSE &amp; MCX session logic with current IST.</p>
            <button onClick={checkMarket} disabled={mktLoading}
              className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
              {mktLoading ? <Loader2 className="size-4 animate-spin" /> : <Clock className="size-4" />}
              Check now
            </button>
            {marketStatus && (
              <div className={`mt-4 rounded-lg border p-4 text-sm ${
                marketStatus.error ? "border-red-200 bg-red-50 text-red-800" :
                marketStatus.open  ? "border-emerald-200 bg-emerald-50 text-emerald-800" :
                                     "border-amber-200 bg-amber-50 text-amber-800"
              }`}>
                <p className="font-semibold">{marketStatus.error || marketStatus.message}</p>
                {marketStatus.istTime && (
                  <p className="mt-1 text-xs opacity-90">
                    IST: {String(marketStatus.istTime.hour).padStart(2,"0")}:{String(marketStatus.istTime.minute).padStart(2,"0")}
                    {" · "}{marketStatus.istDate}
                    {marketStatus.session ? ` · Session: ${marketStatus.session}` : ""}
                  </p>
                )}
              </div>
            )}
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-5">
              <h2 className="text-base font-bold text-zinc-900">Indian markets (IST)</h2>
              <p className="text-sm text-zinc-500 -mt-2">
                After <strong>Stop new trades</strong>, users can still close positions until session end — they cannot open new trades or add quantity.
              </p>
              {[
                {
                  batchLabel: "Batch 1 — Equity / Options",
                  startKey: "market_start_1",
                  endKey: "market_end_1",
                  cutoffKey: "market_new_trade_cutoff_1",
                  hint: "Equity/NFO only — does not stop MCX day trades. e.g. open 09:30 · stop new 15:15 · close 15:30",
                },
                {
                  batchLabel: "Batch 2 — MCX evening",
                  startKey: "market_start_2",
                  endKey: "market_end_2",
                  cutoffKey: "market_new_trade_cutoff_2",
                  hint: "MCX evening only. MCX day session uses Batch 1 hours with no separate stop-new time. e.g. 17:00 · stop new 23:15 · end 23:30",
                },
              ].map(({ batchLabel, startKey, endKey, cutoffKey, hint }) => (
                <div key={startKey} className="space-y-2 rounded-lg border border-zinc-100 p-3 dark:border-border">
                  <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">{batchLabel}</p>
                  <div className="flex flex-wrap gap-2 items-end">
                    <label className="text-xs text-zinc-500">
                      Open
                      <input type="time" value={form[startKey]} onChange={(e) => set(startKey, e.target.value)}
                        className="mt-1 block rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-900" />
                    </label>
                    <label className="text-xs text-zinc-500">
                      Stop new trades
                      <input type="time" value={form[cutoffKey]} onChange={(e) => set(cutoffKey, e.target.value)}
                        className="mt-1 block rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-2 text-sm outline-none focus:border-primary dark:border-amber-900 dark:bg-amber-950/20" />
                    </label>
                    <label className="text-xs text-zinc-500">
                      Session end
                      <input type="time" value={form[endKey]} onChange={(e) => set(endKey, e.target.value)}
                        className="mt-1 block rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-900" />
                    </label>
                  </div>
                  <p className="text-xs text-zinc-400">{hint}</p>
                </div>
              ))}
              <div className="pt-3 border-t border-zinc-100 space-y-3">
                {[
                  { key: "weekend_holiday", label: "Saturday & Sunday as holiday", desc: "Applies to Indian equity & MCX." },
                  { key: "today_holiday", label: "Mark today holiday (all Indian)", desc: "Closes equity + MCX for today (IST)." },
                  { key: "equity_today_holiday", label: "Equity holiday today only", desc: "NSE/BSE stocks & options only." },
                  { key: "mcx_today_holiday", label: "MCX holiday today only", desc: "MCX segment only." },
                  { key: "equity_trading_halted", label: "Halt equity trading", desc: "Emergency stop — blocks open & close for equity." },
                  { key: "mcx_trading_halted", label: "Halt MCX trading", desc: "Emergency stop — blocks open & close for MCX." },
                ].map(({ key, label, desc }) => (
                  <div key={key}>
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" checked={!!form[key]}
                        onChange={(e) => set(key, e.target.checked)}
                        className="rounded border-zinc-300 text-primary focus:ring-primary" />
                      <span className="text-sm font-medium text-zinc-800">{label}</span>
                    </label>
                    <p className="ml-7 text-xs text-zinc-400">{desc}</p>
                  </div>
                ))}
              </div>
              <NettingToggle
                checked={form.position_netting_stocks}
                onChange={(v) => set("position_netting_stocks", v)}
                label="Indian stocks — auto-net long/short"
              />
              <NettingToggle
                checked={form.position_netting_options}
                onChange={(v) => set("position_netting_options", v)}
                label="Options (NSE/BSE) — auto-net long/short"
              />
              <NettingToggle
                checked={form.position_netting_mcx}
                onChange={(v) => set("position_netting_mcx", v)}
                label="MCX — auto-net long/short"
              />
              <NettingToggle
                checked={form.position_netting_futures}
                onChange={(v) => set("position_netting_futures", v)}
                label="Futures / index — auto-net long/short"
              />
            </section>

            <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-5">
              <div className="flex items-start gap-3 pb-2 border-b border-zinc-100">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-50">
                  <Coins className="size-5 text-amber-600" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-zinc-900">Crypto (Binance · 24/7)</h2>
                  <p className="text-sm text-zinc-500 mt-0.5">No fixed hours — runs 24/7 when enabled.</p>
                </div>
              </div>
              <label className="flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={form.binance_enabled}
                  onChange={(e) => set("binance_enabled", e.target.checked)}
                  className="rounded text-primary focus:ring-primary size-4" />
                <span className="text-sm font-semibold text-zinc-800">Enable crypto market</span>
              </label>
              <label className="flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={form.crypto_trading_halted}
                  onChange={(e) => set("crypto_trading_halted", e.target.checked)}
                  className="rounded text-primary focus:ring-primary size-4" />
                <span className="text-sm font-semibold text-zinc-800">Halt crypto trading</span>
              </label>
              <p className="text-xs text-zinc-400 -mt-2">24/7 — no session cutoff. Halt blocks open &amp; close immediately.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="REST API URL" hint="optional">
                  <Input type="text" value={form.binance_rest_base_url}
                    onChange={(e) => set("binance_rest_base_url", e.target.value)} placeholder="https://api.binance.com" />
                </Field>
                <Field label="WebSocket URL" hint="optional">
                  <Input type="text" value={form.binance_ws_base_url}
                    onChange={(e) => set("binance_ws_base_url", e.target.value)} placeholder="wss://stream.binance.com:9443" />
                </Field>
                <Field label="Default quote" hint="e.g. USDT">
                  <Input type="text" value={form.binance_default_quote}
                    onChange={(e) => set("binance_default_quote", e.target.value.toUpperCase())} placeholder="USDT" />
                </Field>
              </div>
              <Link href="/admin/crypto-instruments"
                className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 hover:bg-amber-100 transition-colors">
                <span>Manage crypto instruments</span>
                <ArrowRight className="size-4 shrink-0" />
              </Link>
              <NettingToggle
                checked={form.position_netting_crypto}
                onChange={(v) => set("position_netting_crypto", v)}
              />
            </section>

            <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-5">
              <div className="flex items-start gap-3 pb-2 border-b border-zinc-100">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sky-50">
                  <Globe className="size-5 text-sky-600" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-zinc-900">Forex (24/5)</h2>
                  <p className="text-sm text-zinc-500 mt-0.5">EUR/USD, GBP/USD, etc.</p>
                </div>
              </div>
              <label className="flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={form.forex_enabled}
                  onChange={(e) => set("forex_enabled", e.target.checked)}
                  className="rounded text-primary focus:ring-primary size-4" />
                <span className="text-sm font-semibold text-zinc-800">Enable Forex market</span>
              </label>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Session start (IST)"><Input type="time" value={form.forex_market_start} onChange={(e) => set("forex_market_start", e.target.value)} /></Field>
                <Field label="Stop new trades" hint="optional"><Input type="time" value={form.forex_new_trade_cutoff} onChange={(e) => set("forex_new_trade_cutoff", e.target.value)} /></Field>
                <Field label="Session end (IST)"><Input type="time" value={form.forex_market_end} onChange={(e) => set("forex_market_end", e.target.value)} /></Field>
              </div>
              <div className="space-y-2">
                {[
                  { key: "forex_weekend_holiday", label: "Weekend holiday (Sat/Sun)" },
                  { key: "forex_today_holiday", label: "Mark today as Forex holiday" },
                  { key: "forex_trading_halted", label: "Halt Forex trading" },
                ].map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" checked={!!form[key]} onChange={(e) => set(key, e.target.checked)}
                      className="rounded text-primary focus:ring-primary size-4" />
                    <span className="text-sm font-medium text-zinc-800">{label}</span>
                  </label>
                ))}
              </div>
              <NettingToggle
                checked={form.position_netting_forex}
                onChange={(v) => set("position_netting_forex", v)}
              />
            </section>

            <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-5">
              <div className="flex items-start gap-3 pb-2 border-b border-zinc-100">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-orange-50">
                  <LineChart className="size-5 text-orange-600" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-zinc-900">COMEX</h2>
                  <p className="text-sm text-zinc-500 mt-0.5">Gold, Silver, Crude, Copper…</p>
                </div>
              </div>
              <label className="flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={form.comex_enabled}
                  onChange={(e) => set("comex_enabled", e.target.checked)}
                  className="rounded text-primary focus:ring-primary size-4" />
                <span className="text-sm font-semibold text-zinc-800">Enable COMEX market</span>
              </label>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Session start (IST)"><Input type="time" value={form.comex_market_start} onChange={(e) => set("comex_market_start", e.target.value)} /></Field>
                <Field label="Stop new trades" hint="optional"><Input type="time" value={form.comex_new_trade_cutoff} onChange={(e) => set("comex_new_trade_cutoff", e.target.value)} /></Field>
                <Field label="Session end (IST)"><Input type="time" value={form.comex_market_end} onChange={(e) => set("comex_market_end", e.target.value)} /></Field>
              </div>
              <div className="space-y-2">
                {[
                  { key: "comex_today_holiday", label: "Mark today as COMEX holiday" },
                  { key: "comex_trading_halted", label: "Halt COMEX trading" },
                ].map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" checked={!!form[key]} onChange={(e) => set(key, e.target.checked)}
                      className="rounded text-primary focus:ring-primary size-4" />
                    <span className="text-sm font-medium text-zinc-800">{label}</span>
                  </label>
                ))}
              </div>
              <NettingToggle
                checked={form.position_netting_comex}
                onChange={(v) => set("position_netting_comex", v)}
              />
            </section>

            <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-5">
              <div className="flex items-start gap-3 pb-2 border-b border-zinc-100">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-50">
                  <LineChart className="size-5 text-blue-600" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-zinc-900">Indices</h2>
                  <p className="text-sm text-zinc-500 mt-0.5">US30, NAS100, SP500, Russell 2000, Nikkei…</p>
                </div>
              </div>
              <label className="flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={form.indices_enabled}
                  onChange={(e) => set("indices_enabled", e.target.checked)}
                  className="rounded text-primary focus:ring-primary size-4" />
                <span className="text-sm font-semibold text-zinc-800">Enable Indices market</span>
              </label>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Session start (IST)"><Input type="time" value={form.indices_market_start} onChange={(e) => set("indices_market_start", e.target.value)} /></Field>
                <Field label="Stop new trades" hint="optional"><Input type="time" value={form.indices_new_trade_cutoff} onChange={(e) => set("indices_new_trade_cutoff", e.target.value)} /></Field>
                <Field label="Session end (IST)"><Input type="time" value={form.indices_market_end} onChange={(e) => set("indices_market_end", e.target.value)} /></Field>
              </div>
              <div className="space-y-2">
                {[
                  { key: "indices_today_holiday", label: "Mark today as Indices holiday" },
                  { key: "indices_trading_halted", label: "Halt Indices trading" },
                ].map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" checked={!!form[key]} onChange={(e) => set(key, e.target.checked)}
                      className="rounded text-primary focus:ring-primary size-4" />
                    <span className="text-sm font-medium text-zinc-800">{label}</span>
                  </label>
                ))}
              </div>
              <Link href="/admin/indices-instruments"
                className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-900 hover:bg-blue-100 transition-colors">
                <span>Manage indices instruments</span>
                <ArrowRight className="size-4 shrink-0" />
              </Link>
              <NettingToggle
                checked={form.position_netting_indices}
                onChange={(v) => set("position_netting_indices", v)}
              />
            </section>

            <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-5 lg:col-span-2">
              <div className="flex flex-wrap items-start gap-6">
                <div className="flex items-start gap-3 flex-1 min-w-[240px]">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50">
                    <Landmark className="size-5 text-indigo-600" />
                  </div>
                  <div className="flex-1">
                    <h2 className="text-base font-bold text-zinc-900">US Stocks</h2>
                    <p className="text-sm text-zinc-500 mt-0.5">NYSE &amp; NASDAQ — AAPL, TSLA, NVDA…</p>
                    <label className="flex items-center gap-3 cursor-pointer mt-4">
                      <input type="checkbox" checked={form.us_stocks_enabled}
                        onChange={(e) => set("us_stocks_enabled", e.target.checked)}
                        className="rounded text-primary focus:ring-primary size-4" />
                      <span className="text-sm font-semibold text-zinc-800">Enable US Stocks market</span>
                    </label>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-3 flex-1 min-w-[240px]">
                  <Field label="Session start (IST)" hint="pre-market">
                    <Input type="time" value={form.us_stocks_market_start} onChange={(e) => set("us_stocks_market_start", e.target.value)} />
                  </Field>
                  <Field label="Stop new trades" hint="optional">
                    <Input type="time" value={form.us_stocks_new_trade_cutoff} onChange={(e) => set("us_stocks_new_trade_cutoff", e.target.value)} />
                  </Field>
                  <Field label="Session end (IST)">
                    <Input type="time" value={form.us_stocks_market_end} onChange={(e) => set("us_stocks_market_end", e.target.value)} />
                  </Field>
                </div>
              </div>
              <div className="flex flex-wrap gap-4">
                {[
                  { key: "us_stocks_weekend_holiday", label: "Weekend holiday (Sat/Sun)" },
                  { key: "us_stocks_today_holiday", label: "Mark today as US Stocks holiday" },
                  { key: "us_stocks_trading_halted", label: "Halt US Stocks trading" },
                ].map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" checked={!!form[key]} onChange={(e) => set(key, e.target.checked)}
                      className="rounded text-primary focus:ring-primary size-4" />
                    <span className="text-sm font-medium text-zinc-800">{label}</span>
                  </label>
                ))}
              </div>
              <Link href="/admin/us-stocks-instruments"
                className="flex items-center justify-between rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm font-semibold text-indigo-900 hover:bg-indigo-100 transition-colors">
                <span>Manage US stocks instruments</span>
                <ArrowRight className="size-4 shrink-0" />
              </Link>
              <NettingToggle
                checked={form.position_netting_us_stocks}
                onChange={(v) => set("position_netting_us_stocks", v)}
              />
            </section>
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-800">
            <p className="font-semibold mb-1">Per-user access</p>
            <p>Enable markets here, then grant access per user under <strong>Admin → Users → Market Controls</strong>. Leverage is under <strong>Leverage &amp; Risk</strong>.</p>
          </div>

          <SaveBtn saving={saving} label="Save all market settings" onClick={async () => {
            const ok = await patchSettings({
              market_start_1: form.market_start_1, market_end_1: form.market_end_1,
              market_start_2: form.market_start_2, market_end_2: form.market_end_2,
              market_new_trade_cutoff_1: form.market_new_trade_cutoff_1,
              market_new_trade_cutoff_2: form.market_new_trade_cutoff_2,
              weekend_holiday: form.weekend_holiday, today_holiday: form.today_holiday,
              equity_trading_halted: form.equity_trading_halted,
              mcx_trading_halted: form.mcx_trading_halted,
              equity_today_holiday: form.equity_today_holiday,
              mcx_today_holiday: form.mcx_today_holiday,
              binance_enabled: form.binance_enabled,
              crypto_trading_halted: form.crypto_trading_halted,
              binance_rest_base_url: form.binance_rest_base_url.trim(),
              binance_ws_base_url: form.binance_ws_base_url.trim(),
              binance_default_quote: form.binance_default_quote.trim().toUpperCase(),
              forex_enabled: form.forex_enabled,
              forex_market_start: form.forex_market_start,
              forex_market_end: form.forex_market_end,
              forex_new_trade_cutoff: form.forex_new_trade_cutoff,
              forex_trading_halted: form.forex_trading_halted,
              forex_today_holiday: form.forex_today_holiday,
              forex_weekend_holiday: form.forex_weekend_holiday,
              comex_enabled: form.comex_enabled,
              comex_market_start: form.comex_market_start,
              comex_market_end: form.comex_market_end,
              comex_new_trade_cutoff: form.comex_new_trade_cutoff,
              comex_trading_halted: form.comex_trading_halted,
              comex_today_holiday: form.comex_today_holiday,
              indices_enabled: form.indices_enabled,
              indices_market_start: form.indices_market_start,
              indices_market_end: form.indices_market_end,
              indices_new_trade_cutoff: form.indices_new_trade_cutoff,
              indices_trading_halted: form.indices_trading_halted,
              indices_today_holiday: form.indices_today_holiday,
              us_stocks_enabled: form.us_stocks_enabled,
              us_stocks_market_start: form.us_stocks_market_start,
              us_stocks_market_end: form.us_stocks_market_end,
              us_stocks_new_trade_cutoff: form.us_stocks_new_trade_cutoff,
              us_stocks_trading_halted: form.us_stocks_trading_halted,
              us_stocks_today_holiday: form.us_stocks_today_holiday,
              us_stocks_weekend_holiday: form.us_stocks_weekend_holiday,
              position_netting_stocks: form.position_netting_stocks,
              position_netting_us_stocks: form.position_netting_us_stocks,
              position_netting_crypto: form.position_netting_crypto,
              position_netting_forex: form.position_netting_forex,
              position_netting_comex: form.position_netting_comex,
              position_netting_indices: form.position_netting_indices,
              position_netting_options: form.position_netting_options,
              position_netting_futures: form.position_netting_futures,
              position_netting_mcx: form.position_netting_mcx,
            });
            if (ok) showMsg("success", "Market settings saved.");
          }} />
        </div>
      )}

      {/* ── REFERRAL ─────────────────────────────────────── */}
      {activeTab === "referrals" && (
        <div className="max-w-xl">
          <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">Refer & Earn settings</h2>
            <p className="text-sm text-zinc-500 dark:text-muted-foreground">
              Referrers earn commission when someone they referred completes their first approved deposit.
            </p>
            <Field label="Commission on first deposit (%)" hint="e.g. 5 = 5% of deposit amount">
              <Input
                type="number"
                min="0"
                step="any"
                value={form.refer_commission_percent}
                onChange={(e) => set("refer_commission_percent", e.target.value)}
                placeholder="5"
              />
            </Field>
            <Field label="Maximum referral reward (₹)" hint="Upper cap per first deposit referral">
              <Input
                type="number"
                min="0"
                step="any"
                value={form.refer_commission_cap}
                onChange={(e) => set("refer_commission_cap", e.target.value)}
                placeholder="500"
              />
            </Field>
            <label className="flex items-start gap-3 rounded-lg border border-zinc-200 p-3 dark:border-border cursor-pointer">
              <input
                type="checkbox"
                checked={!!form.referral_transfer_requires_approval}
                onChange={(e) => set("referral_transfer_requires_approval", e.target.checked)}
                className="mt-0.5 size-4 rounded border-zinc-300"
              />
              <span>
                <span className="block text-sm font-semibold text-zinc-900 dark:text-foreground">
                  Require admin approval to move referral → main
                </span>
                <span className="mt-0.5 block text-xs text-zinc-500">
                  On: user transfer creates a pending request. Off: referral balance moves to main wallet immediately.
                </span>
              </span>
            </label>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Example: 5% on ₹10,000 deposit = ₹500 reward. If cap is ₹300, referrer receives ₹300 into their <strong>referral wallet</strong>.
            </p>
            <SaveBtn
              saving={saving}
              label="Save referral settings"
              onClick={async () => {
                const pct = Number(form.refer_commission_percent);
                const cap = Number(form.refer_commission_cap);
                if (!Number.isFinite(pct) || pct < 0) {
                  showMsg("error", "Commission percent must be 0 or greater");
                  return;
                }
                if (!Number.isFinite(cap) || cap < 0) {
                  showMsg("error", "Commission cap must be 0 or greater");
                  return;
                }
                const ok = await patchSettings({
                  refer_commission_percent: String(pct),
                  refer_commission_cap: String(cap),
                  referral_transfer_requires_approval: form.referral_transfer_requires_approval,
                });
                if (ok) showMsg("success", "Referral settings saved.");
              }}
            />
          </section>
        </div>
      )}

      {/* ── PAYMENT ──────────────────────────────────────── */}
      {activeTab === "payments" && (
        <div className="grid w-full gap-6">
          <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-4 max-w-xl">
            <h2 className="text-base font-bold text-zinc-900">Deposit &amp; withdrawal limits</h2>
            <p className="text-sm text-zinc-500">Set minimum amounts for user wallet deposits and withdrawals. Use 0 for no minimum.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Minimum deposit (₹)" hint="Users cannot submit a deposit below this amount">
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={form.min_deposit_amount}
                  onChange={(e) => set("min_deposit_amount", e.target.value)}
                  placeholder="0"
                />
              </Field>
              <Field label="Minimum withdrawal (₹)" hint="Users cannot withdraw below this amount">
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={form.min_withdraw_amount}
                  onChange={(e) => set("min_withdraw_amount", e.target.value)}
                  placeholder="0"
                />
              </Field>
            </div>
            <SaveBtn saving={saving} label="Save limits" onClick={async () => {
              const ok = await patchSettings({
                min_deposit_amount: form.min_deposit_amount,
                min_withdraw_amount: form.min_withdraw_amount,
              });
              if (ok) showMsg("success", "Deposit & withdrawal limits saved.");
            }} />
          </section>

          <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-4 max-w-xl">
            <h2 className="text-base font-bold text-zinc-900">Withdrawal timing</h2>
            <p className="text-sm text-zinc-500">
              Limit when users can submit withdrawal requests (IST). When disabled, withdrawals are allowed anytime.
            </p>
            <ToggleRow
              label="Enable withdrawal window"
              description="Users can only request withdrawals between the times below"
              checked={!!form.withdraw_timing_enabled}
              onChange={(v) => set("withdraw_timing_enabled", v)}
            />
            <div className={`grid gap-4 sm:grid-cols-2 ${form.withdraw_timing_enabled ? "" : "opacity-50 pointer-events-none"}`}>
              <Field label="Allowed from (IST)" hint="24-hour time, e.g. 09:00">
                <Input
                  type="time"
                  value={form.withdraw_allowed_start}
                  onChange={(e) => set("withdraw_allowed_start", e.target.value)}
                />
              </Field>
              <Field label="Allowed until (IST)" hint="Supports overnight if end is before start">
                <Input
                  type="time"
                  value={form.withdraw_allowed_end}
                  onChange={(e) => set("withdraw_allowed_end", e.target.value)}
                />
              </Field>
            </div>
            <SaveBtn
              saving={saving}
              label="Save withdrawal timing"
              onClick={async () => {
                const ok = await patchSettings({
                  withdraw_timing_enabled: form.withdraw_timing_enabled,
                  withdraw_allowed_start: form.withdraw_allowed_start,
                  withdraw_allowed_end: form.withdraw_allowed_end,
                });
                if (ok) showMsg("success", "Withdrawal timing saved.");
              }}
            />
          </section>

          <DepositPaymentMethodsAdmin
            token={token}
            showMsg={showMsg}
            patchSettings={patchSettings}
            saving={saving}
            setSaving={setSaving}
          />
        </div>
      )}

      {/* ── LANDING & FAQ ───────────────────────────────── */}
      {activeTab === "content" && (
        <LandingContentAdmin token={token} />
      )}

      {activeTab === "dashboard-banners" && (
        <HomepageBannersAdmin />
      )}

      {/* ── KITE API ─────────────────────────────────────── */}
      {activeTab === "integrations" && (<>
        <div className="w-full max-w-2xl">
          <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-5">
            {/* Header */}
            <div className="flex items-start gap-3 pb-2 border-b border-zinc-100">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-50">
                <Key className="size-5 text-blue-600" />
              </div>
              <div>
                <h2 className="text-base font-bold text-zinc-900">Kite Connect API</h2>
                <p className="text-sm text-zinc-500 mt-0.5">
                  Save your Zerodha Kite API credentials.{" "}
                  <a href="https://developers.kite.trade" target="_blank" rel="noopener noreferrer"
                    className="text-blue-600 hover:underline inline-flex items-center gap-0.5">
                    developers.kite.trade <ExternalLink className="size-3" />
                  </a>
                </p>
              </div>
            </div>

            {/* API Key */}
            <Field label="API Key">
              <Input
                type="text"
                value={form.kite_api_key}
                onChange={(e) => set("kite_api_key", e.target.value)}
                placeholder="e.g. abc123xyz"
                autoComplete="off"
              />
            </Field>

            {/* API Secret */}
            <Field label="API Secret" hint="From developers.kite.trade → your app (usually ~32 characters)">
              <div className="relative">
                <input
                  type={showSecret ? "text" : "password"}
                  value={form.kite_api_secret}
                  onChange={(e) => set("kite_api_secret", e.target.value)}
                  placeholder="Keep this secret"
                  autoComplete="off"
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 pr-10 text-sm text-zinc-900 outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
                />
                <button type="button" onClick={() => setShowSecret((p) => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600">
                  {showSecret ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </Field>

            {/* Access Token */}
            <Field label="Access Token" hint="expires daily at 6:00 AM IST">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1 min-w-0">
                  <input
                    type={showToken ? "text" : "password"}
                    value={form.kite_access_token}
                    onChange={(e) => set("kite_access_token", e.target.value)}
                    placeholder="Paste your today's access token"
                    autoComplete="off"
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 pr-10 text-sm text-zinc-900 outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
                  />
                  <button type="button" onClick={() => setShowToken((p) => !p)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600">
                    {showToken ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                {/* Get Token button */}
                <button
                  type="button"
                  onClick={async () => {
                    const apiKey = form.kite_api_key?.trim();
                    const apiSecret = form.kite_api_secret?.trim();
                    if (!apiKey) {
                      showMsg("error", "Enter your API Key first.");
                      return;
                    }
                    if (!apiSecret || apiSecret.length < 16) {
                      showMsg("error", "Enter the full API Secret from developers.kite.trade (usually ~32 characters), then save.");
                      return;
                    }
                    const payload = { kite_api_key: apiKey, kite_api_secret: apiSecret };
                    const accessToken = form.kite_access_token?.trim();
                    if (accessToken) payload.kite_access_token = accessToken;
                    const ok = await patchSettings(payload);
                    if (!ok) return;
                    window.location.href = `https://kite.zerodha.com/connect/login?api_key=${encodeURIComponent(apiKey)}&v=3`;
                  }}
                  className="flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100 transition-colors w-full sm:w-auto"
                >
                  <ExternalLink className="size-4" />
                  Get Token
                </button>
              </div>
              <p className="mt-1.5 text-xs text-zinc-400">
                Click <span className="font-semibold text-blue-600">Get Token</span> to log in via Zerodha — token saves automatically and you&apos;ll land on a copy page.
              </p>
            </Field>

            <div className="rounded-lg border border-blue-200 bg-blue-50/80 px-4 py-3 text-xs text-blue-900">
              <p className="font-semibold mb-1">Redirect URL (Kite developer console)</p>
              <code className="block break-all rounded bg-white/80 px-2 py-1 text-[11px]">{API_URL}/api/kite/callback</code>
              <p className="mt-1.5 text-blue-800/90">Set this at developers.kite.trade → your app → Redirect URL before using Get Token.</p>
            </div>

            {/* Info box */}
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
              <p className="font-semibold mb-1">Daily expiry reminder</p>
              <p>Kite access tokens expire every day at <strong>6:00 AM IST</strong>. Use auto-renew below, or generate manually before the market opens.</p>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-4 dark:border-emerald-900/40 dark:bg-emerald-950/20">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-foreground">Auto token renew (TOTP)</h3>
                <p className="mt-1 text-xs text-zinc-500 leading-relaxed">
                  Runs inside the backend on your VPS (PM2) — no laptop needed. At the IST time it logs in with TOTP, saves today&apos;s token, and restarts ticks. Failed attempts retry on your interval until max attempts. Use <strong>Test renew now</strong> once after saving credentials.
                </p>
              </div>

              <Field label="Zerodha user id">
                <Input
                  type="text"
                  value={form.kite_user_id}
                  onChange={(e) => set("kite_user_id", e.target.value)}
                  placeholder="e.g. AB1234"
                  autoComplete="off"
                />
              </Field>

              <Field label="Zerodha password" hint={form.kite_password_set ? "Password already saved — leave blank to keep it." : "Required for auto-login"}>
                <div className="relative">
                  <input
                    type={showKitePassword ? "text" : "password"}
                    value={form.kite_password}
                    onChange={(e) => set("kite_password", e.target.value)}
                    placeholder={form.kite_password_set ? "•••••••• (unchanged if blank)" : "Account password"}
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 pr-10 text-sm text-zinc-900 outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 dark:border-border dark:bg-zinc-900 dark:text-foreground"
                  />
                  <button type="button" onClick={() => setShowKitePassword((p) => !p)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600">
                    {showKitePassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </Field>

              <Field label="TOTP seed (base32)" hint={form.kite_totp_secret_set ? "Seed already saved — leave blank to keep it. Same secret as Google Authenticator / Authy for Kite." : "From Zerodha TOTP setup QR (base32 string)"}>
                <div className="relative">
                  <input
                    type={showTotpSecret ? "text" : "password"}
                    value={form.kite_totp_secret}
                    onChange={(e) => set("kite_totp_secret", e.target.value)}
                    placeholder={form.kite_totp_secret_set ? "•••••••• (unchanged if blank)" : "e.g. JBSWY3DPEHPK3PXP"}
                    autoComplete="off"
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 pr-10 text-sm font-mono text-zinc-900 outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 dark:border-border dark:bg-zinc-900 dark:text-foreground"
                  />
                  <button type="button" onClick={() => setShowTotpSecret((p) => !p)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600">
                    {showTotpSecret ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center gap-3 cursor-pointer rounded-lg border border-zinc-200 bg-white px-3 py-2.5 dark:border-border dark:bg-zinc-900">
                  <input
                    type="checkbox"
                    checked={!!form.kite_auto_renew_enabled}
                    onChange={(e) => set("kite_auto_renew_enabled", e.target.checked)}
                    className="rounded border-zinc-300 text-primary focus:ring-primary"
                  />
                  <span className="text-sm font-semibold text-zinc-800 dark:text-foreground">Enable daily auto-renew</span>
                </label>
                <Field label="Renew time (IST)">
                  <Input
                    type="time"
                    value={form.kite_auto_renew_check_time}
                    onChange={(e) => set("kite_auto_renew_check_time", e.target.value)}
                  />
                </Field>
                <Field label="Retry interval (minutes)" hint="Wait between failed attempts (1–120)">
                  <Input
                    type="number"
                    min="1"
                    max="120"
                    step="1"
                    value={form.kite_auto_renew_retry_minutes}
                    onChange={(e) => set("kite_auto_renew_retry_minutes", e.target.value)}
                  />
                </Field>
                <Field label="Max attempts / day" hint="Including the first try (1–50)">
                  <Input
                    type="number"
                    min="1"
                    max="50"
                    step="1"
                    value={form.kite_auto_renew_max_attempts}
                    onChange={(e) => set("kite_auto_renew_max_attempts", e.target.value)}
                  />
                </Field>
              </div>

              {form.kite_auto_renew_last_status ? (
                <p className="text-[11px] text-zinc-500 break-all">Last status: {form.kite_auto_renew_last_status}</p>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={kiteTestRunning}
                  onClick={async () => {
                    setKiteTestRunning(true);
                    setKiteTestMsg("");
                    try {
                      // Save latest form values first (including new password/seed if typed)
                      const saveRes = await fetch(`${API_URL}/api/admin/kite/auto-login`, {
                        method: "PATCH",
                        headers: {
                          "Content-Type": "application/json",
                          Authorization: `Bearer ${token}`,
                        },
                        body: JSON.stringify({
                          kite_user_id: form.kite_user_id.trim(),
                          kite_password: form.kite_password,
                          kite_totp_secret: form.kite_totp_secret,
                          kite_auto_renew_enabled: form.kite_auto_renew_enabled,
                          kite_auto_renew_check_time: form.kite_auto_renew_check_time,
                          kite_auto_renew_retry_minutes: form.kite_auto_renew_retry_minutes,
                          kite_auto_renew_max_attempts: form.kite_auto_renew_max_attempts,
                        }),
                      });
                      const saveData = await saveRes.json().catch(() => ({}));
                      if (!saveRes.ok) {
                        setKiteTestMsg(saveData.error || "Failed to save auto-login settings");
                        return;
                      }
                      setForm((p) => ({
                        ...p,
                        kite_password: "",
                        kite_totp_secret: "",
                        kite_password_set: saveData.hasPassword || p.kite_password_set,
                        kite_totp_secret_set: saveData.hasTotpSecret || p.kite_totp_secret_set,
                      }));

                      const res = await fetch(`${API_URL}/api/admin/kite/auto-login/test`, {
                        method: "POST",
                        headers: {
                          "Content-Type": "application/json",
                          Authorization: `Bearer ${token}`,
                        },
                        body: JSON.stringify({}),
                      });
                      const d = await res.json().catch(() => ({}));
                      if (!res.ok || !d.ok) {
                        setKiteTestMsg(d.error || d.message || d.skipReason || "Test renew failed");
                        showMsg("error", d.error || d.message || "Test renew failed");
                        return;
                      }
                      const preview = d.accessToken
                        ? `${d.accessToken.slice(0, 6)}…${d.accessToken.slice(-4)}`
                        : "ok";
                      setKiteTestMsg(`Success — token ${preview}`);
                      showMsg("success", "Auto renew works. Access token saved and ticks restarted.");
                      if (d.accessToken) set("kite_access_token", d.accessToken);
                    } catch (e) {
                      setKiteTestMsg(e.message || "Network error");
                      showMsg("error", e.message || "Network error");
                    } finally {
                      setKiteTestRunning(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {kiteTestRunning ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                  Test renew now
                </button>
              </div>
              {kiteTestMsg ? (
                <p className={`text-xs ${kiteTestMsg.startsWith("Success") ? "text-emerald-600" : "text-red-600"}`}>
                  {kiteTestMsg}
                </p>
              ) : null}
            </div>

            <SaveBtn saving={saving} label="Save Kite credentials" onClick={async () => {
              const okApi = await patchSettings({
                kite_api_key: form.kite_api_key.trim(),
                kite_api_secret: form.kite_api_secret.trim(),
                ...(form.kite_access_token?.trim()
                  ? { kite_access_token: form.kite_access_token.trim() }
                  : {}),
              });
              if (!okApi) return;
              try {
                const res = await fetch(`${API_URL}/api/admin/kite/auto-login`, {
                  method: "PATCH",
                  headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                  },
                  body: JSON.stringify({
                    kite_user_id: form.kite_user_id.trim(),
                    kite_password: form.kite_password,
                    kite_totp_secret: form.kite_totp_secret,
                    kite_auto_renew_enabled: form.kite_auto_renew_enabled,
                    kite_auto_renew_check_time: form.kite_auto_renew_check_time,
                    kite_auto_renew_retry_minutes: form.kite_auto_renew_retry_minutes,
                    kite_auto_renew_max_attempts: form.kite_auto_renew_max_attempts,
                  }),
                });
                const d = await res.json().catch(() => ({}));
                if (!res.ok) {
                  showMsg("error", d.error || "API saved, but auto-login settings failed");
                  return;
                }
                setForm((p) => ({
                  ...p,
                  kite_password: "",
                  kite_totp_secret: "",
                  kite_password_set: d.hasPassword || p.kite_password_set,
                  kite_totp_secret_set: d.hasTotpSecret || p.kite_totp_secret_set,
                }));
                showMsg("success", "Kite credentials saved. Tick service restarted — wait a few seconds for live prices.");
              } catch {
                showMsg("error", "API saved, but auto-login settings failed (network)");
              }
            }} />
          </section>
        </div>

      {/* ── London Strategic Edge ───────────────────── */}
        <div className="mt-6 w-full max-w-2xl space-y-6">
          <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-5">
            <div className="flex items-start gap-3 pb-2 border-b border-zinc-100 dark:border-border">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 dark:bg-violet-950/40">
                <Globe className="size-5 text-violet-600" />
              </div>
              <div>
                <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">London Strategic Edge</h2>
                <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Real-time WebSocket feed for Forex, COMEX, Indices, and US Stocks. LSE allows <strong>2 connections per IP</strong> (1 per API key) × <strong>16 symbols</strong> = 32 instruments max. Connections stay open and reconnect only after drops or hard-limit cooldowns.
                </p>
              </div>
            </div>

            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.lse_enabled}
                onChange={(e) => set("lse_enabled", e.target.checked)}
                className="rounded text-primary focus:ring-primary size-4"
              />
              <span className="text-sm font-semibold text-zinc-800 dark:text-foreground">Enable LSE market data feed</span>
            </label>

            <Field label="WebSocket server URL" hint="optional override">
              <Input
                type="text"
                value={form.lse_ws_url}
                onChange={(e) => set("lse_ws_url", e.target.value.trim())}
                placeholder={LSE_WS_DEFAULT}
              />
            </Field>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">API Keys ({lseApiKeys.length}/{MAX_LSE_API_KEYS})</span>
                {lseApiKeys.length < MAX_LSE_API_KEYS && (
                  <button
                    type="button"
                    onClick={() => setLseApiKeys((p) => [...p, ""])}
                    className="flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700 hover:bg-violet-100"
                  >
                    <Plus className="size-3.5" /> Add key
                  </button>
                )}
              </div>
              <div className="space-y-2">
                {lseApiKeys.map((keyVal, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <input
                        type={showLseKeys[idx] ? "text" : "password"}
                        value={keyVal}
                        onChange={(e) => setLseApiKeys((p) => p.map((k, i) => (i === idx ? e.target.value : k)))}
                        placeholder={`LSE API Key ${idx + 1}`}
                        autoComplete="off"
                        className="w-full rounded-lg border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900/80 px-3 py-2.5 pr-10 text-sm font-mono text-zinc-900 dark:text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLseKeys((p) => ({ ...p, [idx]: !p[idx] }))}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
                      >
                        {showLseKeys[idx] ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() => setLseApiKeys((p) => p.filter((_, i) => i !== idx))}
                        className="flex size-9 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:text-red-600 hover:bg-red-50"
                        title="Remove key"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-blue-200 bg-blue-50 dark:bg-blue-950/30 dark:border-blue-900 px-4 py-3 text-xs text-blue-800 dark:text-blue-200">
              <p className="font-semibold mb-1">Distribution</p>
              <p>Up to 32 active tickers (8 forex + 7 COMEX + 5 indices + 12 US stocks) are split across your 2 keys (≤16 symbols each). Do not open the same keys from another server/IP or LSE will reject the connection.</p>
            </div>

            <SaveBtn saving={saving} label="Save LSE settings" onClick={async () => {
              const keysPayload = lseApiKeys.map((k) => k.trim()).filter(Boolean).join("\n");
              const ok = await patchSettings({
                lse_enabled: form.lse_enabled,
                lse_ws_url: form.lse_ws_url.trim() || LSE_WS_DEFAULT,
                lse_api_keys: keysPayload,
              });
              if (ok) showMsg("success", "LSE settings saved. Restart LSE streaming from Admin → Overview if already running.");
            }} />
          </section>
        </div>
      </>)}

      {/* ── SUPPORT ──────────────────────────────────────── */}
      {activeTab === "support" && (
        <div className="w-full max-w-2xl">
          <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-zinc-900">Support contact details</h2>
            <p className="text-sm text-zinc-500">All fields are optional — leave blank to hide.</p>

            {[
              { key: "support_telegram",  label: "Telegram",         placeholder: "@yourusername or t.me/link",      type: "text" },
              { key: "support_whatsapp",  label: "WhatsApp number",  placeholder: "+91 9876543210",                  type: "tel"  },
              { key: "support_phone",     label: "Calling number",   placeholder: "+91 9876543210",                  type: "tel"  },
              { key: "support_email",     label: "Support email",    placeholder: "support@yourdomain.com",          type: "email"},
            ].map(({ key, label, placeholder, type }) => (
              <Field key={key} label={label} hint="optional">
                <Input type={type} value={form[key]} onChange={(e) => set(key, e.target.value)}
                  placeholder={placeholder} />
              </Field>
            ))}

            <SaveBtn saving={saving} label="Save support details" onClick={async () => {
              const ok = await patchSettings({
                support_telegram: form.support_telegram,
                support_whatsapp: form.support_whatsapp,
                support_phone: form.support_phone,
                support_email: form.support_email,
              });
              if (ok) showMsg("success", "Support details saved.");
            }} />
          </section>
        </div>
      )}
        </div>
      </div>
    </div>
  );
}

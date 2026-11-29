"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Key, ExternalLink, Copy, Check, Loader2, AlertCircle, Save, ClipboardPaste, RefreshCw, Zap } from "lucide-react";
import { safeJson } from "@/lib/safeJson";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export default function KiteTokenPanel({ compact = false }) {
  const [status, setStatus] = useState(null);
  const [tokenInput, setTokenInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState("");

  const load = useCallback(() => {
    const t = localStorage.getItem("token");
    if (!t) return;
    fetch(`${API_URL}/api/admin/kite/status`, { headers: { Authorization: `Bearer ${t}` } })
      .then((r) => safeJson(r, {}))
      .then(setStatus)
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, 20000);
    return () => clearInterval(id);
  }, [load]);

  const copyText = async (text, key) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(""), 2000);
    } catch {}
  };

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text?.trim()) {
        setTokenInput(text.trim());
        setMsg("");
      }
    } catch {
      setMsg("Could not read clipboard — paste manually (Ctrl+V)");
    }
  };

  const saveToken = async () => {
    const t = localStorage.getItem("token");
    if (!t || !tokenInput.trim()) return;
    setSaving(true);
    setMsg("");
    try {
      const res = await fetch(`${API_URL}/api/admin/kite/access-token`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
        body: JSON.stringify({ access_token: tokenInput.trim() }),
      });
      const d = await safeJson(res, {});
      if (!res.ok) {
        setMsg(d.error || "Failed to save");
        return;
      }
      setMsg("Token saved — tick service restarted.");
      setTokenInput("");
      load();
    } catch {
      setMsg("Network error");
    } finally {
      setSaving(false);
    }
  };

  const testAutoRenew = async () => {
    const t = localStorage.getItem("token");
    if (!t) return;
    setTesting(true);
    setMsg("");
    try {
      const res = await fetch(`${API_URL}/api/admin/kite/auto-login/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
        body: JSON.stringify({}),
      });
      const d = await safeJson(res, {});
      if (!res.ok || !d.ok) {
        setMsg(d.error || d.message || d.skipReason || "Auto renew failed");
        load();
        return;
      }
      const preview = d.accessToken
        ? `${d.accessToken.slice(0, 6)}…${d.accessToken.slice(-4)}`
        : "ok";
      setMsg(`Auto renew works — token ${preview}`);
      load();
    } catch {
      setMsg("Network error");
    } finally {
      setTesting(false);
    }
  };

  const callbackUrl = status?.callbackUrl || `${API_URL}/api/kite/callback`;
  const canGetToken = status?.hasApiKey && status?.hasApiSecret && status?.apiSecretValid !== false && status?.loginUrl;
  const auto = status?.autoLogin;
  const canTestAuto = !!auto?.configured;

  return (
    <section className={`rounded-xl border border-blue-200 bg-gradient-to-br from-blue-50/80 to-white shadow-sm dark:border-blue-900/40 dark:from-blue-950/20 dark:to-card ${compact ? "p-4" : "p-5"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 dark:bg-blue-950/50">
            <Key className="size-5 text-blue-600" />
          </div>
          <div>
            <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">Kite access token</h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Expires daily at 6:00 AM IST ·{" "}
              {status?.hasAccessToken ? (
                <span className="font-semibold text-emerald-600">Today&apos;s token saved</span>
              ) : (
                <span className="font-semibold text-amber-600">No token</span>
              )}
              {status?.tickRunning != null && (
                <> · Ticks {status.tickRunning ? "on" : "off"}</>
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canTestAuto ? (
            <button
              type="button"
              onClick={testAutoRenew}
              disabled={testing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {testing ? <Loader2 className="size-3.5 animate-spin" /> : <Zap className="size-3.5" />}
              Test auto renew
            </button>
          ) : null}
          {canGetToken ? (
            <a
              href={status.loginUrl}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <ExternalLink className="size-3.5" />
              Get token
            </a>
          ) : (
            <Link
              href="/admin/settings?tab=integrations"
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:bg-zinc-900"
            >
              {status?.hasApiKey ? "Add API secret" : "Add API key first"}
            </Link>
          )}
          <Link
            href="/admin/settings?tab=integrations"
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 dark:border-border"
          >
            Full settings
          </Link>
        </div>
      </div>

      {auto ? (
        <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/50 px-3 py-2 text-[11px] text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/20 dark:text-emerald-200">
          <p className="font-semibold flex items-center gap-1">
            <RefreshCw className="size-3" />
            Auto renew {auto.enabled ? "enabled" : "disabled"}
            {auto.checkTime ? ` · ${auto.checkTime} IST` : ""}
            {auto.configured ? " · credentials saved" : " · add user / password / TOTP in Settings"}
          </p>
          {auto.lastStatus ? (
            <p className="mt-1 break-all text-emerald-800/80 dark:text-emerald-300/80">{auto.lastStatus}</p>
          ) : null}
        </div>
      ) : null}

      {status?.hasApiSecret && status?.apiSecretValid === false && status?.apiSecretError ? (
        <p className="mt-3 flex items-start gap-1 text-xs text-amber-700 dark:text-amber-300">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          {status.apiSecretError}
        </p>
      ) : null}

      {status?.accessToken ? (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2.5 dark:border-emerald-900/40 dark:bg-emerald-950/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-200">Today&apos;s access token</p>
            <button
              type="button"
              onClick={() => copyText(status.accessToken, "token")}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2 py-1 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:bg-zinc-900"
            >
              {copied === "token" ? <Check className="size-3" /> : <Copy className="size-3" />}
              Copy token
            </button>
          </div>
          <code className="mt-1.5 block break-all rounded bg-white/80 px-2 py-1.5 font-mono text-[11px] leading-relaxed text-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
            {status.accessToken}
          </code>
        </div>
      ) : null}

      <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2.5 dark:border-amber-900/40 dark:bg-amber-950/20">
        <p className="text-[11px] font-semibold text-amber-900 dark:text-amber-200">Redirect URL (set in Kite developer console)</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <code className="flex-1 break-all rounded bg-white/80 px-2 py-1 text-[11px] text-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
            {callbackUrl}
          </code>
          <button
            type="button"
            onClick={() => copyText(callbackUrl, "cb")}
            className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2 py-1 text-[10px] font-semibold text-amber-800 hover:bg-amber-100"
          >
            {copied === "cb" ? <Check className="size-3" /> : <Copy className="size-3" />}
            Copy
          </button>
        </div>
        <p className="mt-1.5 text-[10px] text-amber-800/90 dark:text-amber-300/90">
          At developers.kite.trade → your app → Redirect URL, paste the URL above. Then click Get token, log in to Zerodha, and you&apos;ll land on a copy-token page.
        </p>
      </div>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-stretch">
        <div className="flex min-w-0 flex-1 gap-2">
          <input
            type="text"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Paste today's access token here"
            className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-border dark:bg-zinc-900"
          />
          <button
            type="button"
            onClick={pasteFromClipboard}
            title="Paste from clipboard"
            className="inline-flex shrink-0 items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-border dark:bg-zinc-900 dark:text-zinc-200"
          >
            <ClipboardPaste className="size-3.5" />
            Paste
          </button>
        </div>
        <button
          type="button"
          onClick={saveToken}
          disabled={saving || !tokenInput.trim()}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
          Save token
        </button>
      </div>

      {msg && (
        <p className={`mt-2 text-xs ${msg.includes("saved") || msg.includes("works") ? "text-emerald-600" : "text-red-600"}`}>{msg}</p>
      )}
      {status?.tickError && (
        <p className="mt-2 flex items-start gap-1 text-xs text-red-600">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          {status.tickError}
        </p>
      )}
      {status?.autoRenewLastError && (
        <p className="mt-2 flex items-start gap-1 text-xs text-red-600">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          Auto renew: {status.autoRenewLastError}
        </p>
      )}
    </section>
  );
}

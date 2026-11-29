"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Copy,
  Check,
  Key,
  Loader2,
  Radio,
  Plus,
  Trash2,
  Webhook,
  BookOpen,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getClientApiBase } from "@/lib/apiBase";
import { useAppDisplayName } from "@/context/AppSettingsContext";

const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");
const API_PREFIX = "/api/admin/website-crm";

function CopyButton({ text, iconOnly = false }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };
  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? "Copied" : "Copy"}
      className={
        iconOnly
          ? "inline-flex shrink-0 items-center justify-center rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
          : "inline-flex shrink-0 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900"
      }
    >
      {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
    </button>
  );
}

function CopyableCode({ text, className = "" }) {
  return (
    <div className={`flex items-center gap-1 rounded-lg bg-zinc-100 px-3 py-2 dark:bg-zinc-900 ${className}`}>
      <code className="flex-1 min-w-0 break-all font-mono text-xs text-zinc-800 dark:text-zinc-100">{text}</code>
      <CopyButton text={text} iconOnly />
    </div>
  );
}

function fmtDate(d) {
  if (!d) return "—";
  try {
    return new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  } catch {
    return d;
  }
}

export default function WebsiteCrmPage() {
  const appName = useAppDisplayName();
  const apiBase = getClientApiBase();
  const [docs, setDocs] = useState(null);
  const [keys, setKeys] = useState([]);
  const [scopes, setScopes] = useState([]);
  const [webhooks, setWebhooks] = useState([]);
  const [webhookEvents, setWebhookEvents] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("overview");

  const [newKeyName, setNewKeyName] = useState("");
  const [selectedScopes, setSelectedScopes] = useState([]);
  const [creatingKey, setCreatingKey] = useState(false);
  const [createdKey, setCreatedKey] = useState(null);
  const [revokingId, setRevokingId] = useState(null);

  const [newWebhookName, setNewWebhookName] = useState("");
  const [newWebhookUrl, setNewWebhookUrl] = useState("");
  const [selectedWebhookEvents, setSelectedWebhookEvents] = useState([]);
  const [creatingWebhook, setCreatingWebhook] = useState(false);
  const [createdWebhookSecret, setCreatedWebhookSecret] = useState(null);
  const [deletingWebhookId, setDeletingWebhookId] = useState(null);
  const [expandedSample, setExpandedSample] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const headers = { Authorization: `Bearer ${token()}` };
      const [docsRes, keysRes, webhooksRes, deliveriesRes] = await Promise.all([
        fetch(`${apiBase}${API_PREFIX}/docs`, { headers }),
        fetch(`${apiBase}${API_PREFIX}/keys`, { headers }),
        fetch(`${apiBase}${API_PREFIX}/webhooks`, { headers }),
        fetch(`${apiBase}${API_PREFIX}/webhooks/deliveries?limit=30`, { headers }),
      ]);
      const docsData = await safeJson(docsRes, {});
      const keysData = await safeJson(keysRes, { keys: [], scopes: [] });
      const webhooksData = await safeJson(webhooksRes, { webhooks: [], events: [] });
      const deliveriesData = await safeJson(deliveriesRes, { deliveries: [] });

      if (!keysRes.ok) {
        setError(keysData.error || "Failed to load Website CRM settings");
        return;
      }
      if (docsRes.ok) setDocs(docsData);
      setKeys(keysData.keys || []);
      setScopes(keysData.scopes || []);
      setWebhooks(webhooksData.webhooks || []);
      setWebhookEvents(webhooksData.events || []);
      setDeliveries(deliveriesData.deliveries || []);
      if (!selectedScopes.length && keysData.scopes?.length) {
        setSelectedScopes(keysData.scopes.map((s) => s.key));
      }
      if (!selectedWebhookEvents.length && webhooksData.events?.length) {
        setSelectedWebhookEvents(webhooksData.events.map((e) => e.key));
      }
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }, [apiBase, selectedScopes.length, selectedWebhookEvents.length]);

  useEffect(() => {
    load();
  }, [load]);

  const baseUrl = docs?.baseUrl || `${typeof window !== "undefined" ? window.location.origin : ""}/api/crm/v1`;

  const handleCreateKey = async (e) => {
    e.preventDefault();
    if (!newKeyName.trim()) return setError("Key name is required");
    setCreatingKey(true);
    setError("");
    setCreatedKey(null);
    try {
      const res = await fetch(`${apiBase}${API_PREFIX}/keys`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ name: newKeyName.trim(), scopes: selectedScopes }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) return setError(data.error || "Failed to create key");
      setCreatedKey(data.key?.apiKey || null);
      setNewKeyName("");
      await load();
    } catch {
      setError("Network error");
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeKey = async (id) => {
    if (!confirm("Revoke this API key?")) return;
    setRevokingId(id);
    try {
      await fetch(`${apiBase}${API_PREFIX}/keys/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token()}` },
      });
      await load();
    } finally {
      setRevokingId(null);
    }
  };

  const handleCreateWebhook = async (e) => {
    e.preventDefault();
    if (!newWebhookName.trim() || !newWebhookUrl.trim()) {
      return setError("Webhook name and URL are required");
    }
    setCreatingWebhook(true);
    setError("");
    setCreatedWebhookSecret(null);
    try {
      const res = await fetch(`${apiBase}${API_PREFIX}/webhooks`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({
          name: newWebhookName.trim(),
          url: newWebhookUrl.trim(),
          events: selectedWebhookEvents,
        }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) return setError(data.error || "Failed to create webhook");
      setCreatedWebhookSecret(data.webhook?.secret || null);
      setNewWebhookName("");
      setNewWebhookUrl("");
      await load();
    } catch {
      setError("Network error");
    } finally {
      setCreatingWebhook(false);
    }
  };

  const handleToggleWebhook = async (wh) => {
    await fetch(`${apiBase}${API_PREFIX}/webhooks/${wh.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
      body: JSON.stringify({ isActive: !wh.isActive }),
    });
    await load();
  };

  const handleDeleteWebhook = async (id) => {
    if (!confirm("Delete this webhook?")) return;
    setDeletingWebhookId(id);
    try {
      await fetch(`${apiBase}${API_PREFIX}/webhooks/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token()}` },
      });
      await load();
    } finally {
      setDeletingWebhookId(null);
    }
  };

  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "keys", label: "API Keys" },
    { id: "webhooks", label: "Webhooks" },
    { id: "pull-api", label: "Pull API" },
    { id: "deliveries", label: "Delivery Log" },
  ];

  return (
    <div className="space-y-6 p-4 md:p-6 max-w-5xl">
      <div>
        <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400">
          <Radio className="size-5" />
          <span className="text-sm font-semibold uppercase tracking-wide">Custom CRM</span>
        </div>
        <h1 className="mt-1 text-2xl font-bold text-zinc-900 dark:text-zinc-50">Website CRM API</h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">
          Connect your own CRM to {appName}. Use the <strong>Pull API</strong> to fetch users, referral codes,
          referred users, deposits, and withdrawals. Use <strong>Webhooks</strong> to receive real-time events
          (new registration, deposit, withdrawal) pushed to your CRM server.
        </p>
        <p className="mt-1 text-xs text-zinc-500">
          This is separate from Admin → CRM Integration (Zoho / third-party tools).
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {createdKey && (
        <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-950/30">
          <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
            API key created — copy now (shown once only)
          </p>
          <CopyableCode text={createdKey} className="mt-3 bg-white dark:bg-zinc-900" />
        </div>
      )}

      {createdWebhookSecret && (
        <div className="rounded-xl border-2 border-violet-300 bg-violet-50 p-4 dark:border-violet-800 dark:bg-violet-950/30">
          <p className="text-sm font-semibold text-violet-800 dark:text-violet-300">
            Webhook signing secret — copy now (shown once only)
          </p>
          <CopyableCode text={createdWebhookSecret} className="mt-3 bg-white dark:bg-zinc-900" />
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-zinc-200 pb-1 dark:border-zinc-800">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-t-lg px-3 py-2 text-sm font-medium transition ${
              tab === t.id
                ? "border-b-2 border-indigo-600 text-indigo-700 dark:text-indigo-400"
                : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading && tab !== "overview" ? (
        <div className="flex items-center gap-2 text-sm text-zinc-500">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </div>
      ) : null}

      {tab === "overview" && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
            <h2 className="font-semibold text-zinc-900 dark:text-zinc-50">Pull API (your CRM calls us)</h2>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              REST endpoints at <code className="text-xs">{baseUrl}</code>. Authenticate with{" "}
              <code className="text-xs">Authorization: Bearer tbk_live_…</code>
            </p>
            <ul className="mt-3 space-y-1 text-sm text-zinc-700 dark:text-zinc-300">
              <li>• List / lookup users by email, phone, refer code</li>
              <li>• Get referral code + referred users list</li>
              <li>• Deposits, withdrawals, KYC, trades per user</li>
            </ul>
          </div>
          <div className="rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
            <h2 className="font-semibold text-zinc-900 dark:text-zinc-50">Webhooks (we call your CRM)</h2>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              Register your CRM endpoint URL. {appName} POSTs JSON when events occur.
            </p>
            <ul className="mt-3 space-y-1 text-sm text-zinc-700 dark:text-zinc-300">
              <li>• <code className="text-xs">user.registered</code> — includes referral info</li>
              <li>• <code className="text-xs">deposit.*</code> — created / approved / rejected</li>
              <li>• <code className="text-xs">withdrawal.*</code> — created / approved / rejected</li>
            </ul>
          </div>
          <div className="md:col-span-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-5 dark:border-indigo-900 dark:bg-indigo-950/20">
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-400">Base URL</p>
            <CopyableCode text={baseUrl} className="mt-2 bg-white dark:bg-zinc-900" />
          </div>
        </div>
      )}

      {tab === "keys" && (
        <section className="rounded-xl border border-zinc-200 dark:border-zinc-800">
          <div className="border-b border-zinc-200 px-5 py-4 dark:border-zinc-800 flex items-center gap-2">
            <Key className="size-4 text-zinc-500" />
            <h2 className="font-semibold">API Keys</h2>
          </div>
          <form onSubmit={handleCreateKey} className="border-b border-zinc-200 p-5 space-y-4 dark:border-zinc-800">
            <input
              type="text"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder="Key name, e.g. My CRM Production"
              className="w-full max-w-md rounded-lg border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <div className="flex flex-wrap gap-2">
              {scopes.map((s) => (
                <label
                  key={s.key}
                  className={`inline-flex cursor-pointer items-center rounded-full border px-3 py-1 text-xs font-medium ${
                    selectedScopes.includes(s.key)
                      ? "border-indigo-500 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/40"
                      : "border-zinc-200 text-zinc-600 dark:border-zinc-700"
                  }`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={selectedScopes.includes(s.key)}
                    onChange={() =>
                      setSelectedScopes((prev) =>
                        prev.includes(s.key) ? prev.filter((k) => k !== s.key) : [...prev, s.key]
                      )
                    }
                  />
                  {s.label}
                </label>
              ))}
            </div>
            <button
              type="submit"
              disabled={creatingKey}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {creatingKey ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              Generate Key
            </button>
          </form>
          <div className="p-5 overflow-x-auto">
            {keys.length === 0 ? (
              <p className="text-sm text-zinc-500">No keys yet.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-zinc-500">
                    <th className="pb-2 pr-4">Name</th>
                    <th className="pb-2 pr-4">Prefix</th>
                    <th className="pb-2 pr-4">Scopes</th>
                    <th className="pb-2 pr-4">Last used</th>
                    <th className="pb-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {keys.map((k) => (
                    <tr key={k.id} className="border-b border-zinc-100 dark:border-zinc-800/80">
                      <td className="py-3 pr-4 font-medium">{k.name}</td>
                      <td className="py-3 pr-4 font-mono text-xs">{k.keyPrefix}…</td>
                      <td className="py-3 pr-4 text-xs text-zinc-500">{(k.scopes || []).join(", ")}</td>
                      <td className="py-3 pr-4 text-xs text-zinc-500">{fmtDate(k.lastUsedAt)}</td>
                      <td className="py-3">
                        {k.isActive && !k.revokedAt && (
                          <button
                            type="button"
                            onClick={() => handleRevokeKey(k.id)}
                            disabled={revokingId === k.id}
                            className="text-xs text-red-600 hover:underline"
                          >
                            Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}

      {tab === "webhooks" && (
        <section className="rounded-xl border border-zinc-200 dark:border-zinc-800">
          <div className="border-b border-zinc-200 px-5 py-4 dark:border-zinc-800 flex items-center gap-2">
            <Webhook className="size-4 text-zinc-500" />
            <h2 className="font-semibold">Webhooks</h2>
          </div>
          <form onSubmit={handleCreateWebhook} className="border-b border-zinc-200 p-5 space-y-4 dark:border-zinc-800">
            <div className="grid gap-4 md:grid-cols-2">
              <input
                type="text"
                value={newWebhookName}
                onChange={(e) => setNewWebhookName(e.target.value)}
                placeholder="Webhook name"
                className="rounded-lg border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              />
              <input
                type="url"
                value={newWebhookUrl}
                onChange={(e) => setNewWebhookUrl(e.target.value)}
                placeholder="https://your-crm.com/api/webhooks/your-platform"
                className="rounded-lg border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {webhookEvents.map((ev) => (
                <label
                  key={ev.key}
                  className={`inline-flex cursor-pointer items-center rounded-full border px-3 py-1 text-xs font-medium ${
                    selectedWebhookEvents.includes(ev.key)
                      ? "border-violet-500 bg-violet-50 text-violet-800 dark:bg-violet-950/40"
                      : "border-zinc-200 text-zinc-600 dark:border-zinc-700"
                  }`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={selectedWebhookEvents.includes(ev.key)}
                    onChange={() =>
                      setSelectedWebhookEvents((prev) =>
                        prev.includes(ev.key) ? prev.filter((k) => k !== ev.key) : [...prev, ev.key]
                      )
                    }
                  />
                  {ev.label}
                </label>
              ))}
            </div>
            <button
              type="submit"
              disabled={creatingWebhook}
              className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-60"
            >
              {creatingWebhook ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              Add Webhook
            </button>
          </form>
          <div className="p-5 space-y-3">
            {webhooks.length === 0 ? (
              <p className="text-sm text-zinc-500">No webhooks configured.</p>
            ) : (
              webhooks.map((wh) => (
                <div key={wh.id} className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
                  <div className="flex flex-wrap justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{wh.name}</p>
                      <p className="mt-1 break-all font-mono text-xs text-zinc-500">{wh.url}</p>
                      <p className="mt-2 text-xs text-zinc-500">{(wh.events || []).join(", ")}</p>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => handleToggleWebhook(wh)} className="text-xs font-medium text-indigo-600">
                        {wh.isActive ? "Pause" : "Activate"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteWebhook(wh.id)}
                        disabled={deletingWebhookId === wh.id}
                        className="text-xs text-red-600"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
          {docs?.webhooks && (
            <div className="border-t border-zinc-200 p-5 dark:border-zinc-800">
              <p className="text-xs font-semibold uppercase text-zinc-500 mb-2">Verify signatures</p>
              <ol className="list-decimal pl-5 text-sm text-zinc-600 dark:text-zinc-400 space-y-1">
                {(docs.webhooks.signatureGuide || []).map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ol>
            </div>
          )}
        </section>
      )}

      {tab === "pull-api" && docs?.pullApi && (
        <section className="rounded-xl border border-zinc-200 dark:border-zinc-800">
          <div className="border-b border-zinc-200 px-5 py-4 dark:border-zinc-800 flex items-center gap-2">
            <BookOpen className="size-4 text-zinc-500" />
            <h2 className="font-semibold">Pull API Reference</h2>
          </div>
          <div className="p-5 space-y-6">
            <div>
              <p className="text-xs font-semibold uppercase text-zinc-500 mb-2">Authentication</p>
              {(docs.auth?.methods || []).map((m) => (
                <CopyableCode key={m} text={m} className="mb-2" />
              ))}
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-zinc-500 mb-2">Endpoints</p>
              <div className="space-y-2">
                {(docs.pullApi.endpoints || []).map((ep) => (
                  <div key={ep.path} className="rounded-lg border border-zinc-200 px-4 py-3 dark:border-zinc-800">
                    <div className="flex flex-wrap gap-2 items-center">
                      <span className="font-mono text-xs font-semibold text-indigo-600">{ep.method}</span>
                      <span className="font-mono text-xs">{ep.path}</span>
                      <span className="text-[10px] rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">{ep.scope}</span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-500">{ep.description}</p>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-zinc-500 mb-2">Lookup examples</p>
              {(docs.pullApi.lookupExamples || []).map((url) => (
                <CopyableCode key={url} text={url} className="mb-2" />
              ))}
            </div>
            {docs.webhooks?.samples && (
              <div>
                <p className="text-xs font-semibold uppercase text-zinc-500 mb-2">Webhook payload samples</p>
                {Object.entries(docs.webhooks.samples).map(([key, sample]) => {
                  const open = expandedSample === key;
                  return (
                    <div key={key} className="mb-2 rounded-lg border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setExpandedSample(open ? null : key)}
                        className="flex w-full items-center justify-between px-4 py-2 text-left text-sm font-mono hover:bg-zinc-50 dark:hover:bg-zinc-900/50"
                      >
                        {key}
                        {open ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                      </button>
                      {open && (
                        <pre className="border-t border-zinc-200 bg-zinc-50 p-4 text-xs overflow-x-auto dark:border-zinc-800 dark:bg-zinc-900/50">
                          {JSON.stringify(sample, null, 2)}
                        </pre>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {tab === "deliveries" && (
        <section className="rounded-xl border border-zinc-200 dark:border-zinc-800">
          <div className="border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
            <h2 className="font-semibold">Recent webhook deliveries</h2>
          </div>
          <div className="p-5 overflow-x-auto">
            {deliveries.length === 0 ? (
              <p className="text-sm text-zinc-500">No deliveries logged yet.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-zinc-500">
                    <th className="pb-2 pr-4">Time</th>
                    <th className="pb-2 pr-4">Webhook</th>
                    <th className="pb-2 pr-4">Event</th>
                    <th className="pb-2 pr-4">Status</th>
                    <th className="pb-2">HTTP</th>
                  </tr>
                </thead>
                <tbody>
                  {deliveries.map((d) => (
                    <tr key={d.id} className="border-b border-zinc-100 dark:border-zinc-800/80">
                      <td className="py-2 pr-4 text-xs">{fmtDate(d.createdAt)}</td>
                      <td className="py-2 pr-4 text-xs">{d.endpointName}</td>
                      <td className="py-2 pr-4 font-mono text-xs">{d.eventType}</td>
                      <td className="py-2 pr-4">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs ${
                            d.status === "success"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-red-100 text-red-700"
                          }`}
                        >
                          {d.status}
                        </span>
                      </td>
                      <td className="py-2 text-xs">{d.httpStatus || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

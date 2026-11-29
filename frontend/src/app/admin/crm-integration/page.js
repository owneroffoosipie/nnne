"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Copy,
  Check,
  Key,
  Loader2,
  Plug2,
  Plus,
  Trash2,
  BookOpen,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Users,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getClientApiBase } from "@/lib/apiBase";
import { useAppDisplayName } from "@/context/AppSettingsContext";

const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

function CopyButton({ text, label = "Copy", iconOnly = false }) {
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
      aria-label={copied ? "Copied" : "Copy"}
      className={
        iconOnly
          ? "inline-flex shrink-0 items-center justify-center rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          : "inline-flex shrink-0 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
      }
    >
      {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
      {!iconOnly && (copied ? "Copied" : label)}
    </button>
  );
}

function CopyableCode({ text, mono = true, className = "", inlineCopy = false }) {
  if (inlineCopy) {
    return (
      <div
        className={`flex items-center gap-1 rounded-lg bg-zinc-100 px-3 py-2 dark:bg-zinc-900 ${className}`}
      >
        <code
          className={`flex-1 min-w-0 break-all text-zinc-800 dark:text-zinc-100 ${
            mono ? "font-mono text-xs sm:text-sm" : "text-sm"
          }`}
        >
          {text}
        </code>
        <CopyButton text={text} iconOnly />
      </div>
    );
  }
  return (
    <div className={`flex flex-nowrap items-center gap-2 ${className}`}>
      <code
        className={`flex-1 min-w-0 break-all rounded-lg bg-zinc-100 px-3 py-2 text-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 ${
          mono ? "font-mono text-xs sm:text-sm" : "text-sm"
        }`}
      >
        {text}
      </code>
      <CopyButton text={text} />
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

const DEFAULT_ENDPOINTS = [
  { method: "GET", path: "/health", scope: "any valid key", description: "Verify API key", exampleQuery: "" },
  { method: "GET", path: "/users", scope: "users:read", description: "List all clients (paginated)", exampleQuery: "?page=1&limit=50" },
  { method: "GET", path: "/users/:idOrClientId", scope: "users:read", description: "Single client profile", exampleQuery: "", examplePath: "/users/TB00001234" },
  { method: "GET", path: "/users/:idOrClientId/deposits", scope: "deposits:read", description: "Deposit history", exampleQuery: "?page=1&limit=20", examplePath: "/users/12345/deposits?page=1&limit=20" },
  { method: "GET", path: "/users/:idOrClientId/withdrawals", scope: "withdrawals:read", description: "Withdrawal history", exampleQuery: "?page=1&limit=20", examplePath: "/users/TB00001234/withdrawals?page=1&limit=20" },
  { method: "GET", path: "/users/:idOrClientId/kyc", scope: "kyc:read", description: "KYC status", exampleQuery: "", examplePath: "/users/12345/kyc" },
  { method: "GET", path: "/users/:idOrClientId/trades", scope: "trades:read", description: "Trade history", exampleQuery: "?page=1&limit=50", examplePath: "/users/TB00001234/trades?page=1&limit=50" },
];

function endpointFullUrl(baseUrl, ep) {
  if (ep.examplePath) return `${baseUrl}${ep.examplePath}`;
  return `${baseUrl}${ep.path.replace(":idOrClientId", "TB00001234")}${ep.exampleQuery || ""}`;
}

export default function CrmIntegrationPage() {
  const appName = useAppDisplayName();
  const appSlug = appName.toLowerCase().replace(/[^a-z0-9]+/g, "") || "platform";
  const apiBase = getClientApiBase();
  const [keys, setKeys] = useState([]);
  const [scopes, setScopes] = useState([]);
  const [docs, setDocs] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState(null);
  const [newKeyName, setNewKeyName] = useState("");
  const [selectedScopes, setSelectedScopes] = useState([]);
  const [createdKey, setCreatedKey] = useState(null);
  const [expandedEndpoint, setExpandedEndpoint] = useState(null);
  const [showSampleJson, setShowSampleJson] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const headers = { Authorization: `Bearer ${token()}` };
      const [keysRes, docsRes] = await Promise.all([
        fetch(`${apiBase}/api/admin/crm/keys`, { headers }),
        fetch(`${apiBase}/api/admin/crm/docs`, { headers }),
      ]);
      const keysData = await safeJson(keysRes, { keys: [], scopes: [], error: "Failed" });
      const docsData = await safeJson(docsRes, { error: "Failed" });
      if (!keysRes.ok) {
        setError(keysData.error || "Failed to load API keys");
        return;
      }
      setKeys(keysData.keys || []);
      setScopes(keysData.scopes || []);
      if (docsRes.ok) setDocs(docsData);
      if (!selectedScopes.length && keysData.scopes?.length) {
        setSelectedScopes(keysData.scopes.map((s) => s.key));
      }
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }, [apiBase, selectedScopes.length]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleScope = (key) => {
    setSelectedScopes((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    const name = newKeyName.trim();
    if (!name) {
      setError("Key name is required (e.g. Zoho CRM)");
      return;
    }
    setCreating(true);
    setError("");
    setCreatedKey(null);
    try {
      const res = await fetch(`${apiBase}/api/admin/crm/keys`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token()}`,
        },
        body: JSON.stringify({ name, scopes: selectedScopes }),
      });
      const data = await safeJson(res, { error: "Failed" });
      if (!res.ok) {
        setError(data.error || "Failed to create key");
        return;
      }
      setCreatedKey(data.key?.apiKey || null);
      setNewKeyName("");
      await load();
    } catch {
      setError("Network error");
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id) => {
    if (!confirm("Revoke this API key? Connected CRMs will stop working immediately.")) return;
    setRevokingId(id);
    setError("");
    try {
      const res = await fetch(`${apiBase}/api/admin/crm/keys/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await safeJson(res, { error: "Failed" });
      if (!res.ok) {
        setError(data.error || "Failed to revoke key");
        return;
      }
      await load();
    } catch {
      setError("Network error");
    } finally {
      setRevokingId(null);
    }
  };

  const baseUrl = docs?.baseUrl || `${typeof window !== "undefined" ? window.location.origin : ""}/api/crm/v1`;
  const endpoints = docs?.endpoints?.length
    ? docs.endpoints.map((ep) => {
        const fallback = DEFAULT_ENDPOINTS.find((d) => d.path === ep.path) || {};
        return { ...fallback, ...ep };
      })
    : DEFAULT_ENDPOINTS;

  const curlExample = `curl -s "${baseUrl}/users?limit=10" \\
  -H "Authorization: Bearer tbk_live_YOUR_KEY_HERE"`;

  const zohoExample = `// Zoho Deluge — sync clients into CRM
response = invokeurl
[
  url: "${baseUrl}/users?limit=50&updated_since=2026-07-01T00:00:00Z"
  type: GET
  connection: "${appSlug}"
];
users = response.get("users");
for each user in users
{
  // user.get("id")        → numeric ID, e.g. 12345
  // user.get("clientId")  → public ID, e.g. TB00001234
  // Map to Zoho Lead/Contact fields here
}`;

  const sampleJson = JSON.stringify(
    docs?.sampleResponses?.usersList || {
      page: 1,
      limit: 50,
      total: 1,
      users: [{ id: 12345, clientId: "TB00001234", name: "John Doe", email: "john@example.com" }],
    },
    null,
    2
  );

  const zohoSteps = docs?.zohoSteps || [
    "Generate an API key above and copy the full tbk_live_… key.",
    "In Zoho CRM: Setup → Developer Space → Connections → Add Connection → Custom.",
    "Set Base URL to the URL shown above. Add header Authorization = Bearer YOUR_API_KEY.",
    "Test GET /users?limit=10, then map id / clientId / email to Zoho fields.",
  ];

  const idGuide = docs?.idOrClientIdGuide || {
    title: "About idOrClientId — you get this automatically",
    points: [
      "idOrClientId is NOT something you type manually for CRM sync.",
      "Call GET /users first — id and clientId come in the JSON for every client.",
    ],
    flow: [
      { step: 1, action: "You call", url: "GET /users?limit=50", note: "Only API key header — no user ID in URL" },
      { step: 2, action: "API returns", url: '{ users: [{ id: 12345, clientId: "TB00001234", ... }] }', note: "IDs are inside each user object" },
      { step: 3, action: "Map to Zoho", url: "Use email, name, clientId from JSON", note: "No manual lookup needed" },
    ],
  };

  const whatYouEnter = docs?.whatYouEnter || {
    summary: "For normal CRM sync you only enter API key and optional filters. User IDs come from the API automatically.",
    items: [
      { name: "API Key", where: "HTTP header", required: true, youEnter: "Yes — copy when you create a key above" },
      { name: "Base URL", where: "Zoho Connection", required: true, youEnter: "Yes — copy from Base URL section below" },
      { name: "page, limit, updated_since…", where: "Query on GET /users", required: false, youEnter: "Optional — e.g. ?limit=50" },
      { name: "idOrClientId", where: "URL path for deposits/kyc/trades", required: false, youEnter: "No — comes automatically from GET /users response" },
    ],
  };

  const queryParamDetails = docs?.queryParamDetails || {
    users: [
      { name: "page", required: false, default: "1", description: "Page number" },
      { name: "limit", required: false, default: "50", description: "Results per page (max 200)" },
      { name: "status", required: false, default: "all", description: "pending, approved, or rejected" },
      { name: "search", required: false, default: "—", description: "Search name, email, phone, client ID" },
      { name: "updated_since", required: false, default: "—", description: "ISO date — for scheduled Zoho sync" },
    ],
  };

  return (
    <div className="space-y-8 p-4 md:p-6 max-w-5xl">
      <div>
        <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
          <Plug2 className="size-5" />
          <span className="text-sm font-semibold uppercase tracking-wide">Integrations</span>
        </div>
        <h1 className="mt-1 text-2xl font-bold text-zinc-900 dark:text-zinc-50">CRM Integration</h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">
          Connect {appName} to Zoho CRM, HubSpot, Salesforce, Zapier, or any tool that supports REST APIs.
          Generate an API key below and use it to sync client profiles, deposits, withdrawals, KYC, and trades.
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
            New API key created — copy it now. It will not be shown again.
          </p>
          <CopyableCode text={createdKey} className="mt-3 bg-white dark:bg-zinc-900" inlineCopy />
        </div>
      )}

      {/* API Keys */}
      <section className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <Key className="size-4 text-zinc-500" />
            <h2 className="font-semibold text-zinc-900 dark:text-zinc-50">API Keys</h2>
          </div>
        </div>

        <form onSubmit={handleCreate} className="border-b border-zinc-200 p-5 dark:border-zinc-800 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">Key name</label>
            <input
              type="text"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder="e.g. Zoho CRM Production"
              className="w-full max-w-md rounded-lg border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
          </div>
          <div>
            <p className="text-xs font-medium text-zinc-500 mb-2">Permissions (scopes)</p>
            <div className="flex flex-wrap gap-2">
              {scopes.map((s) => (
                <label
                  key={s.key}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition ${
                    selectedScopes.includes(s.key)
                      ? "border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "border-zinc-200 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400"
                  }`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={selectedScopes.includes(s.key)}
                    onChange={() => toggleScope(s.key)}
                  />
                  {s.label}
                </label>
              ))}
            </div>
          </div>
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {creating ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
            Generate API Key
          </button>
        </form>

        <div className="p-5">
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-zinc-500">
              <Loader2 className="size-4 animate-spin" /> Loading keys…
            </div>
          ) : keys.length === 0 ? (
            <p className="text-sm text-zinc-500">No API keys yet. Create one to connect your CRM.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-left text-xs text-zinc-500 dark:border-zinc-800">
                    <th className="pb-2 pr-4 font-medium">Name</th>
                    <th className="pb-2 pr-4 font-medium">Key prefix</th>
                    <th className="pb-2 pr-4 font-medium">Scopes</th>
                    <th className="pb-2 pr-4 font-medium">Last used</th>
                    <th className="pb-2 pr-4 font-medium">Status</th>
                    <th className="pb-2 font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {keys.map((k) => (
                    <tr key={k.id} className="border-b border-zinc-100 dark:border-zinc-800/80">
                      <td className="py-3 pr-4 font-medium text-zinc-900 dark:text-zinc-100">{k.name}</td>
                      <td className="py-3 pr-4 font-mono text-xs text-zinc-600">{k.keyPrefix}…</td>
                      <td className="py-3 pr-4 text-xs text-zinc-500">{(k.scopes || []).join(", ")}</td>
                      <td className="py-3 pr-4 text-xs text-zinc-500">{fmtDate(k.lastUsedAt)}</td>
                      <td className="py-3 pr-4">
                        {k.isActive && !k.revokedAt ? (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                            Active
                          </span>
                        ) : (
                          <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-500">Revoked</span>
                        )}
                      </td>
                      <td className="py-3">
                        {k.isActive && !k.revokedAt && (
                          <button
                            type="button"
                            onClick={() => handleRevoke(k.id)}
                            disabled={revokingId === k.id}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            {revokingId === k.id ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <Trash2 className="size-3" />
                            )}
                            Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Quick start */}
      <section className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 dark:border-emerald-900 dark:bg-emerald-950/20">
        <h2 className="font-semibold text-zinc-900 dark:text-zinc-50">Quick start — what you actually enter</h2>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          For Zoho or any CRM sync, you only set up <strong>API key + Base URL</strong> once. User IDs come back automatically — you do <strong>not</strong> type <code>idOrClientId</code> by hand.
        </p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-zinc-700 dark:text-zinc-300">
          <li>Generate an API key above and copy the full <code className="text-xs">tbk_live_…</code> key.</li>
          <li>Paste the <strong>Base URL</strong> and <strong>API key header</strong> into Zoho Connection (see below).</li>
          <li>
            Call <code className="text-xs">GET /users?limit=50</code> — no user ID in the URL. Each client in the response includes{" "}
            <code className="text-xs">id</code> and <code className="text-xs">clientId</code> automatically.
          </li>
          <li>Map those JSON fields (name, email, clientId, phone…) to Zoho Lead/Contact fields.</li>
        </ol>
      </section>

      {/* API Documentation */}
      <section className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <BookOpen className="size-4 text-zinc-500" />
            <h2 className="font-semibold text-zinc-900 dark:text-zinc-50">API Documentation</h2>
          </div>
        </div>
        <div className="space-y-8 p-5 text-sm">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-2">Base URL</p>
            <CopyableCode text={baseUrl} />
            <p className="mt-2 text-xs text-zinc-500">
              Use this exact URL in Zoho Connections, Zapier, or cURL. All endpoints below are appended to this base.
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-2">Authentication</p>
            <p className="text-zinc-600 dark:text-zinc-400 mb-3">
              Send your API key in every request using either header (replace with your actual key):
            </p>
            <CopyableCode text="Authorization: Bearer tbk_live_YOUR_KEY_HERE" className="mb-2" />
            <CopyableCode text="X-API-Key: tbk_live_YOUR_KEY_HERE" />
          </div>

          {/* What you enter vs automatic */}
          {whatYouEnter.items.length > 0 && (
            <div className="rounded-lg border border-violet-200 bg-violet-50/50 p-4 dark:border-violet-900 dark:bg-violet-950/20">
              <p className="text-xs font-semibold uppercase tracking-wide text-violet-700 dark:text-violet-400 mb-2">
                What parameters do I enter?
              </p>
              <p className="text-sm text-zinc-700 dark:text-zinc-300 mb-4">{whatYouEnter.summary}</p>
              <div className="overflow-x-auto rounded-lg border border-violet-200/80 bg-white dark:border-violet-900/50 dark:bg-zinc-950">
                <table className="w-full text-xs">
                  <thead className="bg-violet-50/80 dark:bg-violet-950/30">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium text-zinc-500">Parameter</th>
                      <th className="px-3 py-2 text-left font-medium text-zinc-500">Where</th>
                      <th className="px-3 py-2 text-left font-medium text-zinc-500">Required?</th>
                      <th className="px-3 py-2 text-left font-medium text-zinc-500">Do you enter it?</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-violet-100 dark:divide-violet-900/30">
                    {whatYouEnter.items.map((item) => (
                      <tr key={item.name}>
                        <td className="px-3 py-2 font-mono font-medium text-zinc-800 dark:text-zinc-200">{item.name}</td>
                        <td className="px-3 py-2 text-zinc-600 dark:text-zinc-400">{item.where}</td>
                        <td className="px-3 py-2">
                          {item.required ? (
                            <span className="text-red-600 dark:text-red-400 font-medium">Yes</span>
                          ) : (
                            <span className="text-zinc-500">No</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-zinc-600 dark:text-zinc-400">{item.youEnter}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* idOrClientId — automatic */}
          <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-900 dark:bg-blue-950/20">
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-400 mb-2">
              {idGuide.title}
            </p>
            <ul className="space-y-2 mb-5">
              {idGuide.points.map((point, i) => (
                <li key={i} className="text-sm text-zinc-700 dark:text-zinc-300 flex gap-2">
                  <span className="text-blue-500 shrink-0">•</span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-3">How it works (step by step)</p>
            <div className="space-y-3">
              {idGuide.flow.map((step) => (
                <div
                  key={step.step}
                  className="rounded-lg border border-blue-200/80 bg-white p-3 dark:border-blue-900/50 dark:bg-zinc-950"
                >
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white">
                      {step.step}
                    </span>
                    <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{step.action}</span>
                  </div>
                  <code className="block text-xs font-mono text-emerald-700 dark:text-emerald-400 break-all">{step.url}</code>
                  <p className="mt-1 text-xs text-zinc-500">{step.note}</p>
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs text-zinc-500">
              Manual lookup only if testing in browser/cURL:{" "}
              <Link href="/admin/users" className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline dark:text-emerald-400">
                <Users className="size-3" /> Admin → Users
              </Link>
              {" "}(Client ID in list, or #numeric id on user detail). For Zoho sync this is not needed.
            </p>
          </div>

          {/* Endpoints with full URLs */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-2">Endpoints — full URLs to copy</p>
            <p className="text-xs text-zinc-500 mb-3">
              Click an endpoint to see the full URL. For <code>/users</code> you only need your API key — no user ID.
              For <code>/users/…/deposits</code> etc., use <code>clientId</code> from the <code>/users</code> response.
            </p>
            <div className="space-y-2">
              {endpoints.map((ep, idx) => {
                const fullUrl = endpointFullUrl(baseUrl, ep);
                const isOpen = expandedEndpoint === idx;
                return (
                  <div
                    key={ep.path}
                    className="rounded-lg border border-zinc-200 dark:border-zinc-800 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedEndpoint(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900/50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            {ep.method}
                          </span>
                          <span className="font-mono text-xs text-zinc-700 dark:text-zinc-300">{ep.path}</span>
                          {ep.scope && (
                            <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-500 dark:bg-zinc-800">
                              {ep.scope}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-zinc-500">{ep.description}</p>
                      </div>
                      {isOpen ? <ChevronUp className="size-4 shrink-0 text-zinc-400" /> : <ChevronDown className="size-4 shrink-0 text-zinc-400" />}
                    </button>
                    {isOpen && (
                      <div className="border-t border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900/30">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 mb-2">
                          Full URL (copy & paste)
                        </p>
                        <CopyableCode text={fullUrl} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Query params — detailed */}
          {queryParamDetails && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-2">
                Optional query parameters (add to URL after ?)
              </p>
              <p className="text-xs text-zinc-500 mb-3">
                These are optional filters. For your first Zoho test, just use <code>GET /users?limit=10</code> — no other parameters needed.
              </p>
              {Object.entries(queryParamDetails).map(([endpoint, params]) => {
                const endpointLabel =
                  endpoint === "users"
                    ? "GET /users"
                    : `GET /users/:idOrClientId/${endpoint}  (idOrClientId from /users response)`;
                return (
                <div key={endpoint} className="mb-4">
                  <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-2 font-mono">{endpointLabel}</p>
                  <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
                    <table className="w-full text-xs">
                      <thead className="bg-zinc-50 dark:bg-zinc-900/50">
                        <tr>
                          <th className="px-3 py-2 text-left font-medium text-zinc-500">Parameter</th>
                          <th className="px-3 py-2 text-left font-medium text-zinc-500">Required</th>
                          <th className="px-3 py-2 text-left font-medium text-zinc-500">Default</th>
                          <th className="px-3 py-2 text-left font-medium text-zinc-500">Description</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {(params || []).map((p) => (
                          <tr key={p.name}>
                            <td className="px-3 py-2 font-mono text-zinc-800 dark:text-zinc-200">{p.name}</td>
                            <td className="px-3 py-2">{p.required ? "Yes" : "No"}</td>
                            <td className="px-3 py-2 text-zinc-500">{p.default}</td>
                            <td className="px-3 py-2 text-zinc-600 dark:text-zinc-400">{p.description}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                );
              })}
              <p className="mt-2 text-xs text-zinc-500">
                Recommended first test URL:{" "}
                <CopyButton text={`${baseUrl}/users?limit=10`} label="Copy test URL" />
                {" · "}
                Scheduled Zoho sync:{" "}
                <CopyButton
                  text={`${baseUrl}/users?updated_since=2026-07-01T00:00:00Z&limit=100`}
                  label="Copy sync URL"
                />
              </p>
            </div>
          )}

          {/* Sample response */}
          <div>
            <button
              type="button"
              onClick={() => setShowSampleJson(!showSampleJson)}
              className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
            >
              {showSampleJson ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
              Sample JSON response (GET /users) — id & clientId included automatically
            </button>
            {showSampleJson && (
              <div className="relative mt-3">
                <pre className="overflow-x-auto rounded-lg bg-zinc-900 p-4 text-xs text-zinc-100 font-mono whitespace-pre-wrap break-all">
                  {sampleJson}
                </pre>
                <div className="absolute top-2 right-2">
                  <CopyButton text={sampleJson} label="Copy JSON" />
                </div>
              </div>
            )}
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-2">User fields returned (automatic in GET /users)</p>
            <p className="text-zinc-600 dark:text-zinc-400">
              Each user object includes <code>id</code> and <code>clientId</code> automatically, plus name, email, phone, status,
              KYC status, wallet balances, referral codes, location, assigned sales/RM, last seen, signup date.
              Passwords and MPIN are never exposed.
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-2">Example — cURL</p>
            <div className="relative">
              <pre className="overflow-x-auto rounded-lg bg-zinc-900 p-4 pr-24 text-xs text-zinc-100 font-mono whitespace-pre-wrap break-all">
                {curlExample}
              </pre>
              <div className="absolute top-2 right-2">
                <CopyButton text={curlExample} />
              </div>
            </div>
          </div>

          {/* Zoho integration */}
          <div className="rounded-lg border border-orange-200 bg-orange-50/30 p-4 dark:border-orange-900/50 dark:bg-orange-950/10">
            <p className="text-xs font-semibold uppercase tracking-wide text-orange-700 dark:text-orange-400 mb-3">
              Zoho CRM — step-by-step setup
            </p>
            <ol className="list-decimal space-y-3 pl-5 text-zinc-700 dark:text-zinc-300">
              {zohoSteps.map((step, i) => (
                <li key={i} className="text-sm leading-relaxed">
                  {step}
                </li>
              ))}
            </ol>
            {docs?.zohoHint && (
              <p className="mt-4 text-xs text-zinc-500 border-t border-orange-200 pt-3 dark:border-orange-900/50">
                {docs.zohoHint}
              </p>
            )}
            <p className="mt-3 text-xs text-zinc-500">
              <a
                href="https://www.zoho.com/crm/developer/docs/serverless/deluge-functions/invoke-url.html"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-emerald-600 hover:underline"
              >
                Zoho Deluge invokeurl docs <ExternalLink className="size-3" />
              </a>
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-2">Example — Zoho Deluge script</p>
            <div className="relative">
              <pre className="overflow-x-auto rounded-lg bg-zinc-900 p-4 pr-24 text-xs text-zinc-100 font-mono whitespace-pre-wrap break-all">
                {zohoExample}
              </pre>
              <div className="absolute top-2 right-2">
                <CopyButton text={zohoExample} />
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-2">Zapier / Make / n8n</p>
            <p className="text-zinc-600 dark:text-zinc-400 mb-2">
              Use the <strong>Webhooks by Zapier</strong> or <strong>HTTP Request</strong> module. Set method to GET and paste the full URL:
            </p>
            <CopyableCode text={`${baseUrl}/users?limit=50`} />
            <p className="mt-2 text-zinc-600 dark:text-zinc-400">
              Add the Authorization header with your API key. Poll every 15 minutes or run on a schedule to sync new clients.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

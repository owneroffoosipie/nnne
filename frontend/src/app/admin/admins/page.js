"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Loader2,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Save,
  Ban,
  Check,
} from "lucide-react";
import { getClientApiBase } from "@/lib/apiBase";

function groupDefs(defs = []) {
  const map = new Map();
  for (const d of defs) {
    const g = d.group || "Other";
    if (!map.has(g)) map.set(g, []);
    map.get(g).push(d);
  }
  return [...map.entries()];
}

export default function AdminAdminsPage() {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";
  const api = getClientApiBase();
  const authHeaders = useMemo(
    () => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" }),
    [token]
  );

  const [admins, setAdmins] = useState([]);
  const [defs, setDefs] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    role: "admin",
  });

  const selected = admins.find((a) => a.id === selectedId) || null;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${api}/api/admin/admins`, { headers: authHeaders });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load admins");
      setAdmins(data.admins || []);
      setDefs(data.permissionDefs || []);
      setSelectedId((prev) => {
        if (prev && (data.admins || []).some((a) => a.id === prev)) return prev;
        return data.admins?.[0]?.id ?? null;
      });
    } catch (err) {
      setError(err.message || "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [api, authHeaders]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (selected?.permissions) setDraft({ ...selected.permissions });
    else setDraft({});
  }, [selectedId, selected?.permissions]);

  const savePermissions = async () => {
    if (!selected || selected.role === "super_admin") return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const res = await fetch(`${api}/api/admin/admins/${selected.id}/permissions`, {
        method: "PATCH",
        headers: authHeaders,
        body: JSON.stringify({ permissions: draft }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      setAdmins((prev) => prev.map((a) => (a.id === data.admin.id ? data.admin : a)));
      setSuccess("Permissions saved");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleOne = async (key, enabled) => {
    if (!selected || selected.role === "super_admin") return;
    setDraft((d) => ({ ...d, [key]: enabled }));
  };

  const setRole = async (role) => {
    if (!selected) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`${api}/api/admin/admins/${selected.id}/role`, {
        method: "PATCH",
        headers: authHeaders,
        body: JSON.stringify({ role }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to change role");
      setAdmins((prev) => prev.map((a) => (a.id === data.admin.id ? data.admin : a)));
      setSuccess(`Role updated to ${role}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (status) => {
    if (!selected) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`${api}/api/admin/admins/${selected.id}/status`, {
        method: "PATCH",
        headers: authHeaders,
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update status");
      setAdmins((prev) => prev.map((a) => (a.id === data.admin.id ? data.admin : a)));
      setSuccess(status === "approved" ? "Admin activated" : "Admin deactivated");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const createAdmin = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const res = await fetch(`${api}/api/admin/admins`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify(createForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Create failed");
      setShowCreate(false);
      setCreateForm({ name: "", email: "", phone: "", password: "", role: "admin" });
      await load();
      setSelectedId(data.admin?.id);
      setSuccess("Admin created");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const grouped = groupDefs(defs);

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-zinc-900 dark:text-foreground">Admins & powers</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Super admins have full access. Regular admins only get powers you enable below.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm font-medium dark:border-border dark:bg-zinc-900"
          >
            <RefreshCw className="size-4" /> Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-white"
          >
            <Plus className="size-4" /> New admin
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30">
          {success}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
        <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-card shadow-sm dark:border-border">
          <div className="border-b border-zinc-100 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:border-border">
            Team ({admins.length})
          </div>
          <ul className="divide-y divide-zinc-100 dark:divide-border max-h-[70vh] overflow-y-auto">
            {admins.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(a.id);
                    setSuccess("");
                    setError("");
                  }}
                  className={`flex w-full items-start gap-3 px-4 py-3 text-left transition ${
                    selectedId === a.id
                      ? "bg-primary/10"
                      : "hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                  }`}
                >
                  <div
                    className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full ${
                      a.role === "super_admin"
                        ? "bg-amber-100 text-amber-700"
                        : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800"
                    }`}
                  >
                    {a.role === "super_admin" ? (
                      <ShieldCheck className="size-4" />
                    ) : (
                      <Shield className="size-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-zinc-900 dark:text-foreground">
                      {a.name}
                    </p>
                    <p className="truncate text-xs text-zinc-500">{a.email}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold uppercase dark:bg-zinc-800">
                        {a.role === "super_admin" ? "Super" : "Admin"}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          a.status === "approved"
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-red-100 text-red-600"
                        }`}
                      >
                        {a.status === "approved" ? "Active" : "Off"}
                      </span>
                    </div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-card p-5 shadow-sm dark:border-border">
          {!selected ? (
            <p className="py-16 text-center text-sm text-zinc-500">Select an admin</p>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-100 pb-4 dark:border-border">
                <div>
                  <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">
                    {selected.name}
                  </h2>
                  <p className="text-sm text-zinc-500">
                    {selected.email}
                    {selected.phone ? ` · ${selected.phone}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {selected.role === "admin" ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setRole("super_admin")}
                      className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800"
                    >
                      Promote to Super
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setRole("admin")}
                      className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold"
                    >
                      Demote to Admin
                    </button>
                  )}
                  {selected.status === "approved" ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setStatus("rejected")}
                      className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Ban className="size-3.5" /> Deactivate
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setStatus("approved")}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Check className="size-3.5" /> Activate
                    </button>
                  )}
                </div>
              </div>

              {selected.role === "super_admin" ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                  Super admin has every power. Permission toggles do not apply.
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-foreground">
                      Powers
                    </h3>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={savePermissions}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                    >
                      {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                      Save powers
                    </button>
                  </div>

                  <div className="space-y-5">
                    {grouped.map(([group, items]) => (
                      <div key={group}>
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-zinc-400">
                          {group}
                        </p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {items.map((d) => (
                            <label
                              key={d.key}
                              className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50/60 px-3 py-2.5 dark:border-border dark:bg-zinc-900/40"
                            >
                              <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                                {d.label}
                              </span>
                              <input
                                type="checkbox"
                                className="size-4 rounded border-zinc-300 text-primary focus:ring-primary"
                                checked={!!draft[d.key]}
                                onChange={(e) => toggleOne(d.key, e.target.checked)}
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
          <form
            onSubmit={createAdmin}
            className="w-full max-w-md rounded-t-2xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-border dark:bg-zinc-950 sm:rounded-2xl"
          >
            <h3 className="text-lg font-bold text-zinc-900 dark:text-foreground">Create admin</h3>
            <p className="mt-1 text-sm text-zinc-500">
              New admins start with users, deposits, withdrawals & KYC by default.
            </p>
            <div className="mt-4 space-y-3">
              {[
                { key: "name", label: "Name", type: "text" },
                { key: "email", label: "Email", type: "email" },
                { key: "phone", label: "Phone (optional)", type: "text" },
                { key: "password", label: "Password", type: "password" },
              ].map((f) => (
                <label key={f.key} className="block text-sm">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">{f.label}</span>
                  <input
                    required={f.key !== "phone"}
                    type={f.type}
                    value={createForm[f.key]}
                    onChange={(e) => setCreateForm((p) => ({ ...p, [f.key]: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-900"
                  />
                </label>
              ))}
              <label className="block text-sm">
                <span className="font-medium text-zinc-700 dark:text-zinc-300">Role</span>
                <select
                  value={createForm.role}
                  onChange={(e) => setCreateForm((p) => ({ ...p, role: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-border dark:bg-zinc-900"
                >
                  <option value="admin">Admin (limited powers)</option>
                  <option value="super_admin">Super admin (full)</option>
                </select>
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {saving ? "Creating…" : "Create"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

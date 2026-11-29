"use client";

import { useEffect, useState } from "react";
import { Loader2, Save, KeyRound, User } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getDistributorToken, syncDistributorSession } from "@/lib/panelSession";

const API_BASE = "";
const token = () => getDistributorToken();

export default function DistributorSettingsPage() {
  const [profile, setProfile] = useState(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    fetch(`${API_BASE}/api/distributor/me`, {
      headers: { Authorization: `Bearer ${token()}` },
    })
      .then(async (r) => {
        const d = await safeJson(r, {});
        if (!r.ok) throw new Error(d.error || "Failed to load profile");
        return d;
      })
      .then((d) => {
        setProfile(d.distributor);
        setName(d.distributor?.name || "");
        setPhone(d.distributor?.phone || "");
      })
      .catch((err) => setError(err.message || "Failed to load profile"))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const body = { name: name.trim(), phone: phone.trim() || null };
      if (newPassword) {
        body.currentPassword = currentPassword;
        body.newPassword = newPassword;
      }
      const res = await fetch(`${API_BASE}/api/distributor/me`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token()}`,
        },
        body: JSON.stringify(body),
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Update failed");

      setProfile(data.distributor);
      syncDistributorSession({ token: token(), distributor: data.distributor });
      setCurrentPassword("");
      setNewPassword("");
      setSuccess("Settings saved successfully");
    } catch (err) {
      setError(err.message || "Update failed");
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
    <div className="max-w-lg">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-zinc-900">Settings</h1>
        <p className="text-sm text-zinc-500 mt-1">Update your profile and password</p>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}
      {success && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{success}</div>
      )}

      <div className="mb-6 rounded-xl border border-zinc-200 bg-card p-5 space-y-2 text-sm">
        <div className="flex items-center gap-2 text-zinc-500">
          <User className="size-4" />
          <span>Account</span>
        </div>
        <p><span className="text-zinc-500">Email:</span> {profile?.email}</p>
        <p><span className="text-zinc-500">Distributor code:</span> <span className="font-mono text-indigo-600">{profile?.code}</span></p>
        <p><span className="text-zinc-500">Status:</span> <span className="capitalize">{profile?.status}</span></p>
        {profile?.brokerageMode && profile.brokerageMode !== "none" ? (
          <p>
            <span className="text-zinc-500">Earning model:</span>{" "}
            {profile.brokerageMode === "loss_share" ? "Loss share" : "Brokerage share"}{" "}
            <span className="font-semibold text-zinc-800">{Number(profile.brokerageValue) || 0}%</span>
          </p>
        ) : (
          <p><span className="text-zinc-500">Earning model:</span> Not configured</p>
        )}
        <p className="text-xs text-zinc-400 pt-1">Payouts are released by admin in batches to your wallet.</p>
      </div>

      <form onSubmit={handleSave} className="rounded-xl border border-zinc-200 bg-card p-5 space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Phone</label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Optional"
            className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary"
          />
        </div>

        <div className="pt-2 border-t border-zinc-100">
          <div className="flex items-center gap-2 mb-3 text-zinc-700 font-medium text-sm">
            <KeyRound className="size-4" />
            Change password
          </div>
          <div className="space-y-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Current password</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">New password</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Leave blank to keep current"
                className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Save changes
        </button>
      </form>
    </div>
  );
}

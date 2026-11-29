"use client";

import { useState } from "react";
import { Eye, EyeOff, Key, Loader2 } from "lucide-react";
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

export default function ChangePasswordPage() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });

  const showMsg = (type, text) => {
    setMsg({ type, text });
    setTimeout(() => setMsg({ type: "", text: "" }), 4000);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      showMsg("error", "New passwords do not match.");
      return;
    }
    if (newPassword.length < 6) {
      showMsg("error", "Password must be at least 6 characters.");
      return;
    }
    const token = localStorage.getItem("token");
    if (!token) {
      showMsg("error", "Not logged in.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/api/user/change-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        showMsg("error", data?.error || "Failed to change password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      showMsg("success", "Password updated successfully.");
    } catch {
      showMsg("error", "Network error.");
    } finally {
      setSaving(false);
    }
  };

  const Input = ({ value, onChange, placeholder, show, onToggle }) => (
    <div className="relative">
      <input
        type={show ? "text" : "password"}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className={`${INPUT_CLASS} pr-10`}
      />
      <button
        type="button"
        onClick={onToggle}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );

  return (
    <FeaturePageShell>
      <TradePageHeader title="Change password" subtitle="Keep your account secure" backHref="/dashboard/profile" />
      <FeaturePageBody>
        <FeatureCard>
          <div className="mb-6 flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Key className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">Update password</h2>
              <p className="text-sm text-zinc-500">Enter your current password and choose a new one.</p>
            </div>
          </div>

          {msg.text ? <FeatureAlert type={msg.type === "success" ? "success" : "error"}>{msg.text}</FeatureAlert> : null}

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <label className="block">
              <span className={LABEL_CLASS}>Current password</span>
              <Input value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="••••••••" show={showCurrent} onToggle={() => setShowCurrent((p) => !p)} />
            </label>
            <label className="block">
              <span className={LABEL_CLASS}>New password</span>
              <Input value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="••••••••" show={showNew} onToggle={() => setShowNew((p) => !p)} />
            </label>
            <label className="block">
              <span className={LABEL_CLASS}>Confirm new password</span>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className={INPUT_CLASS}
              />
            </label>
            <button type="submit" disabled={saving || !currentPassword || !newPassword || !confirmPassword} className={BTN_PRIMARY}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : null}
              {saving ? "Updating…" : "Change password"}
            </button>
          </form>
        </FeatureCard>
      </FeaturePageBody>
    </FeaturePageShell>
  );
}

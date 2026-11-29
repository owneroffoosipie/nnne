"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, Key, Loader2, User } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import NotificationSettingsCard from "@/components/NotificationSettingsCard";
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

export default function ProfileSettingsPage() {
  const [user, setUser] = useState(null);
  const [name, setName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });

  useEffect(() => {
    try {
      const u = localStorage.getItem("user");
      if (u) {
        const parsed = JSON.parse(u);
        setUser(parsed);
        setName(parsed?.name || "");
      }
    } catch {}
  }, []);

  const showMsg = (type, text) => {
    setMsg({ type, text });
    setTimeout(() => setMsg({ type: "", text: "" }), 4000);
  };

  const handleSaveName = async (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      showMsg("error", "Name cannot be empty.");
      return;
    }
    const token = localStorage.getItem("token");
    if (!token) {
      showMsg("error", "Not logged in.");
      return;
    }
    setSavingName(true);
    try {
      const res = await fetch(`${API_BASE}/api/user/me`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        showMsg("error", data?.error || "Failed to update name.");
        return;
      }
      setUser((p) => (p ? { ...p, name: trimmed } : null));
      try {
        const stored = localStorage.getItem("user");
        if (stored) {
          const parsed = JSON.parse(stored);
          localStorage.setItem("user", JSON.stringify({ ...parsed, name: trimmed }));
        }
      } catch {}
      showMsg("success", "Name updated successfully.");
    } catch {
      showMsg("error", "Network error.");
    } finally {
      setSavingName(false);
    }
  };

  const handleChangePassword = async (e) => {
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
    setSavingPassword(true);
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
      setSavingPassword(false);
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

  if (!user) return null;

  return (
    <FeaturePageShell>
      <TradePageHeader title="Settings" subtitle="Account preferences and security" backHref="/dashboard/profile" />
      <FeaturePageBody>
        {msg.text ? <FeatureAlert type={msg.type === "success" ? "success" : "error"}>{msg.text}</FeatureAlert> : null}

        <NotificationSettingsCard />

        <FeatureCard>
          <div className="mb-4 flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <User className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">Edit name</h2>
              <p className="text-sm text-zinc-500">Update your display name.</p>
            </div>
          </div>
          <form onSubmit={handleSaveName} className="space-y-3">
            <label className="block">
              <span className={LABEL_CLASS}>Name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className={INPUT_CLASS}
              />
            </label>
            <button type="submit" disabled={savingName || !name.trim()} className={BTN_PRIMARY}>
              {savingName ? <Loader2 className="size-4 animate-spin" /> : null}
              {savingName ? "Saving…" : "Save name"}
            </button>
          </form>
        </FeatureCard>

        <FeatureCard>
          <div className="mb-4 flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Key className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">Change password</h2>
              <p className="text-sm text-zinc-500">Enter your current password and choose a new one.</p>
            </div>
          </div>
          <form onSubmit={handleChangePassword} className="space-y-4">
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
            <button
              type="submit"
              disabled={savingPassword || !currentPassword || !newPassword || !confirmPassword}
              className={BTN_PRIMARY}
            >
              {savingPassword ? <Loader2 className="size-4 animate-spin" /> : null}
              {savingPassword ? "Updating…" : "Change password"}
            </button>
          </form>
        </FeatureCard>
      </FeaturePageBody>
    </FeaturePageShell>
  );
}

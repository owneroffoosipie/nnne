"use client";

import { Mail, Phone, User } from "lucide-react";
import ProfilePictureEditor from "@/components/ProfilePictureEditor";
import { useEffect, useState } from "react";
import {
  FeatureCard,
  FeaturePageBody,
  FeaturePageShell,
  TradePageHeader,
} from "@/components/FeaturePageUi";

export default function ProfileEditPage() {
  const [user, setUser] = useState(null);

  useEffect(() => {
    try {
      const u = localStorage.getItem("user");
      if (u) setUser(JSON.parse(u));
    } catch {}
    const onUserUpdated = (e) => {
      if (e.detail) setUser(e.detail);
    };
    window.addEventListener("user:updated", onUserUpdated);
    return () => window.removeEventListener("user:updated", onUserUpdated);
  }, []);

  if (!user) return null;

  return (
    <FeaturePageShell>
      <TradePageHeader title="Profile" subtitle="Photo and account details" backHref="/dashboard/profile" />
      <FeaturePageBody>
        <FeatureCard className="flex flex-col items-center text-center">
          <ProfilePictureEditor user={user} onUpdated={setUser} avatarSize="xl" />
          <p className="mt-3 text-sm font-semibold text-zinc-900 dark:text-zinc-50">{user.name || "—"}</p>
          <p className="text-xs text-zinc-500">Tap the camera icon to upload a photo</p>
        </FeatureCard>

        <FeatureCard padding="p-0" className="overflow-hidden divide-y divide-zinc-100 dark:divide-zinc-800">
          {user.email ? (
            <div className="flex items-center gap-3 px-4 py-4">
              <Mail className="size-4 shrink-0 text-primary" />
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8E95A1]">Email</p>
                <p className="text-sm font-medium text-zinc-800 dark:text-zinc-100">{user.email}</p>
              </div>
            </div>
          ) : null}
          {user.phone ? (
            <div className="flex items-center gap-3 px-4 py-4">
              <Phone className="size-4 shrink-0 text-primary" />
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8E95A1]">Mobile</p>
                <p className="text-sm font-medium text-zinc-800 dark:text-zinc-100">{user.phone}</p>
              </div>
            </div>
          ) : null}
          <div className="flex items-center gap-3 px-4 py-4">
            <User className="size-4 shrink-0 text-primary" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8E95A1]">Account status</p>
              <p className="text-sm font-semibold capitalize text-emerald-600">{user.status || "approved"}</p>
            </div>
          </div>
        </FeatureCard>
      </FeaturePageBody>
    </FeaturePageShell>
  );
}

"use client";

import { useEffect, useState } from "react";
import { Shield, LogOut } from "lucide-react";
import { exitImpersonation, getImpersonationMeta, isImpersonating } from "@/lib/impersonation";

export default function ImpersonationBanner() {
  const [meta, setMeta] = useState(null);

  useEffect(() => {
    if (isImpersonating()) setMeta(getImpersonationMeta());
  }, []);

  if (!meta?.targetUser) return null;

  const name = meta.targetUser.name || meta.targetUser.email || `User #${meta.targetUser.id}`;

  return (
    <div className="sticky top-0 z-[80] border-b border-amber-300 bg-amber-500 text-amber-950">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-3 py-2 lg:px-4">
        <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <Shield className="size-4 shrink-0" />
          <span className="truncate">
            Viewing as <strong>{name}</strong>
            <span className="font-normal opacity-80"> · super admin session · expires in 2h</span>
          </span>
        </div>
        <button
          type="button"
          onClick={() => exitImpersonation()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-800"
        >
          <LogOut className="size-3.5" />
          Exit to admin
        </button>
      </div>
    </div>
  );
}

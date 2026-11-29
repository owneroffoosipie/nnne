"use client";

import ClientIdBadge from "@/components/ClientIdBadge";
import OnlineDot, { formatLastSeen } from "@/components/OnlineDot";

export function formatPositionDateTime(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AdminPositionUserCell({ pos, nameClassName = "font-medium" }) {
  const label = pos.userName || pos.userEmail || `User ${pos.userId}`;
  const online = !!pos.userIsOnline;

  return (
    <div>
      <div className="flex items-center gap-1.5">
        <OnlineDot online={online} />
        <span className={nameClassName}>{label}</span>
      </div>
      <ClientIdBadge
        clientId={pos.clientId}
        className="mt-0.5"
        textClassName="font-mono text-[11px] font-semibold text-primary"
      />
      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
        {online ? "Online now" : `Last online ${formatLastSeen(pos.userLastSeenAt)}`}
      </p>
    </div>
  );
}

export function AdminUserPresenceSummary({ user }) {
  if (!user) return null;
  const online = !!user.isOnline;

  return (
    <div>
      <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">Last online</p>
      <p className="text-sm font-medium text-zinc-900 dark:text-foreground flex items-center gap-1.5 mt-0.5">
        <OnlineDot online={online} />
        {online ? "Online now" : formatLastSeen(user.lastSeenAt)}
      </p>
    </div>
  );
}

export function AdminPositionOpenedMeta({ createdAt, className = "" }) {
  return (
    <p className={`text-xs text-zinc-500 dark:text-zinc-400 ${className}`}>
      Opened {formatPositionDateTime(createdAt)}
    </p>
  );
}

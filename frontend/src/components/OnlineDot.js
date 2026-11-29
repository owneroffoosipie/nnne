"use client";

/** Green/gray presence indicator for admin user lists. */
export default function OnlineDot({ online, size = "sm", className = "", title }) {
  const dim = size === "md" ? "size-2.5" : "size-2";
  const label = title || (online ? "Online" : "Offline");
  return (
    <span
      title={label}
      aria-label={label}
      className={`inline-block shrink-0 rounded-full ${dim} ${
        online
          ? "bg-emerald-500 shadow-[0_0_0_2px_rgba(16,185,129,0.25)]"
          : "bg-zinc-300 dark:bg-zinc-600"
      } ${className}`}
    />
  );
}

export function formatLastSeen(lastSeenAt) {
  if (!lastSeenAt) return "Never";
  const t = new Date(lastSeenAt).getTime();
  if (!Number.isFinite(t)) return "—";
  const diff = Date.now() - t;
  if (diff < 60_000) return "Just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return new Date(lastSeenAt).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

import { Flag } from "lucide-react";

export default function FlaggedUserBadge({ flagged, compact = false, className = "" }) {
  if (!flagged) return null;
  if (compact) {
    return (
      <span
        title="Shared IP/device flagged"
        className={`inline-flex size-5 shrink-0 items-center justify-center rounded bg-orange-100 text-orange-600 dark:bg-orange-950/50 dark:text-orange-300 ${className}`}
      >
        <Flag className="size-3" />
      </span>
    );
  }
  return (
    <span
      title="Shared IP/device flagged"
      className={`inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-semibold text-orange-700 dark:bg-orange-950/50 dark:text-orange-300 ${className}`}
    >
      <Flag className="size-3" />
      Flagged
    </span>
  );
}

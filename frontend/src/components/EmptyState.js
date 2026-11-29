import EmptyBriefcaseArt from "@/components/EmptyBriefcaseArt";

/**
 * Shared empty-list state — briefcase illustration + title/subtitle.
 * Matches the product empty-state mock.
 */
export default function EmptyState({
  title = "No positions",
  subtitle = "Place an order from your watchlist",
  action = null,
  className = "",
  compact = false,
  /** Keep for API compatibility; illustration replaces lucide icons. */
  icon: _icon,
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        compact ? "px-4 py-10" : "px-6 py-14"
      } ${className}`}
    >
      <EmptyBriefcaseArt className={compact ? "mb-3 h-28 w-auto" : "mb-4 h-36 w-auto sm:h-40"} />
      <p className="text-[17px] font-bold tracking-[-0.02em] text-[#1a1f36] dark:text-zinc-50">
        {title}
      </p>
      {subtitle ? (
        <p className="mt-1.5 max-w-[240px] text-[13px] font-medium leading-snug text-zinc-400">
          {subtitle}
        </p>
      ) : null}
      {action ? <div className="mt-5 w-full max-w-xs">{action}</div> : null}
    </div>
  );
}

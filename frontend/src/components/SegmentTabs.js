"use client";

/** Horizontal text tabs — reference: bold active + magenta underline. */
export default function SegmentTabs({
  items,
  value,
  onChange,
  className = "",
  sticky = false,
  centered = false,
  /** `"lg"` = slightly smaller tabs on desktop */
  compact = false,
}) {
  const compactLg = compact === "lg";

  return (
    <div
      className={`bg-[var(--dash-bg)] dark:bg-background ${sticky ? "sticky top-14 z-20 lg:top-0" : ""} ${className}`}
      role="tablist"
    >
      <div
        className={`flex items-center gap-5 overflow-x-auto px-4 py-0 pr-6 scrollbar-none [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          centered ? "justify-center" : ""
        } ${compactLg ? "lg:gap-4" : ""}`}
      >
        {items.map((item) => {
          const id = typeof item === "string" ? item : item.id;
          const label = typeof item === "string" ? item : item.label;
          const badge = typeof item === "object" ? item.badge : undefined;
          const active = value === id;
          return (
            <button
              key={String(id)}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(id)}
              className={`relative flex shrink-0 flex-col items-center gap-2 whitespace-nowrap touch-manipulation pb-2.5 pt-3 ${
                compactLg ? "lg:gap-1.5 lg:pb-2 lg:pt-2.5" : ""
              }`}
            >
              <span className="flex items-center gap-1">
                <span
                  className={`text-[14px] leading-none tracking-[-0.01em] transition-colors duration-200 ${
                    compactLg ? "lg:text-[13px]" : ""
                  } ${
                    active
                      ? "font-bold text-primary"
                      : "font-medium text-zinc-400 dark:text-zinc-500"
                  }`}
                >
                  {label}
                </span>
                {badge != null && badge > 0 && (
                  <span
                    className={`text-[12px] font-semibold tabular-nums leading-none ${
                      active ? "text-primary/70" : "text-zinc-400/80"
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </span>
              <span
                className={`absolute inset-x-0 bottom-0 h-[2.5px] rounded-full transition-all duration-300 ease-out ${
                  active ? "bg-primary opacity-100" : "bg-transparent opacity-0"
                }`}
                aria-hidden
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

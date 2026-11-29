"use client";

/** Pill-style segment control — active = primary accent, inactive = muted gray. */
export default function PillTabs({
  items,
  value,
  onChange,
  className = "",
  trailing = null,
}) {
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div
        className="flex min-w-0 flex-1 items-center rounded-full bg-zinc-100 p-1 dark:bg-zinc-800/80"
        role="tablist"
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
              className={`relative flex min-w-0 flex-1 items-center justify-center gap-1 rounded-full px-3 py-2 text-[13px] font-semibold tracking-[-0.01em] transition-all duration-200 touch-manipulation ${
                active
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              <span className="truncate">{label}</span>
              {badge != null && badge > 0 && (
                <span
                  className={`tabular-nums text-[11px] font-bold ${
                    active ? "text-white/80" : "text-zinc-400"
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {trailing}
    </div>
  );
}

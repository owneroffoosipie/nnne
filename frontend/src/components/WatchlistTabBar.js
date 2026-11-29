"use client";

import { Plus } from "lucide-react";

/** Underline watchlist tabs — reference: magenta active underline. */
export default function WatchlistTabBar({
  items,
  value,
  onChange,
  onAdd,
  className = "",
}) {
  return (
    <div
      className={`flex items-end bg-[var(--dash-bg)] dark:bg-background ${className}`}
    >
      <div
        className="flex min-w-0 flex-1 items-end overflow-x-auto scrollbar-none [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="tablist"
      >
        {items.map((item) => {
          const id = typeof item === "string" ? item : item.id;
          const label = typeof item === "string" ? item : item.label;
          const active = value === id;
          return (
            <button
              key={String(id)}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(id)}
              className={`relative shrink-0 px-3.5 pb-2.5 pt-3 text-[13px] font-semibold tracking-[-0.01em] transition-colors touch-manipulation ${
                active
                  ? "text-primary"
                  : "text-zinc-400 hover:text-zinc-600 dark:text-zinc-500 dark:hover:text-zinc-300"
              }`}
            >
              {label}
              <span
                className={`absolute inset-x-3 bottom-0 h-[2.5px] rounded-full transition-all ${
                  active ? "bg-primary opacity-100" : "bg-transparent opacity-0"
                }`}
                aria-hidden
              />
            </button>
          );
        })}
      </div>
      {onAdd ? (
        <button
          type="button"
          onClick={onAdd}
          className="mb-1.5 mr-2 flex size-8 shrink-0 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-primary dark:hover:bg-zinc-800"
          aria-label="Add watchlist"
        >
          <Plus className="size-4" strokeWidth={2.5} />
        </button>
      ) : null}
    </div>
  );
}

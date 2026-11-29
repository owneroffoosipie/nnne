"use client";

/**
 * Shared responsive building blocks for admin pages.
 */

export function AdminPageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-5 sm:mb-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
      <div className="min-w-0 flex-1">
        <h1 className="text-lg sm:text-xl font-bold text-zinc-900">{title}</h1>
        {subtitle ? <p className="text-sm text-zinc-500 mt-0.5">{subtitle}</p> : null}
      </div>
      {actions ? (
        <div className="flex flex-col sm:flex-row flex-wrap gap-2 w-full sm:w-auto shrink-0">
          {actions}
        </div>
      ) : null}
    </div>
  );
}

export function AdminFilterTabs({ items, active, onChange }) {
  return (
    <div className="flex flex-wrap gap-2 mb-4 sm:mb-6">
      {items.map(({ id, label, badge }) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          className={`rounded-lg px-3 sm:px-4 py-2 text-sm font-medium whitespace-nowrap ${
            active === id
              ? "bg-primary text-white"
              : "border border-zinc-200 text-zinc-600 hover:bg-zinc-50"
          }`}
        >
          {label}
          {badge != null && badge > 0 ? (
            <span className="ml-1.5 rounded-full bg-white/25 px-1.5 py-0.5 text-xs">{badge}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function AdminPanel({ children, className = "" }) {
  return (
    <div className={`rounded-xl bg-white border border-zinc-200 shadow-sm overflow-hidden min-w-0 ${className}`}>
      {children}
    </div>
  );
}

export function AdminTableDesktop({ children }) {
  return <div className="hidden md:block overflow-x-auto">{children}</div>;
}

export function AdminTableMobile({ children }) {
  return <div className="md:hidden divide-y divide-zinc-100">{children}</div>;
}

export function AdminMobileCard({ children }) {
  return <div className="p-4 space-y-3">{children}</div>;
}

export function AdminMobileCardHeader({ title, subtitle, badge }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        {title ? <p className="font-semibold text-zinc-900 truncate">{title}</p> : null}
        {subtitle ? <p className="text-xs text-zinc-500 mt-0.5 break-all">{subtitle}</p> : null}
      </div>
      {badge || null}
    </div>
  );
}

export function AdminMobileRow({ label, value, valueClassName = "" }) {
  return (
    <div className="flex items-start justify-between gap-3 text-sm">
      <span className="text-zinc-500 shrink-0">{label}</span>
      <span className={`font-medium text-zinc-900 text-right min-w-0 break-words ${valueClassName}`}>
        {value}
      </span>
    </div>
  );
}

export function AdminMobileActions({ children }) {
  return <div className="flex flex-wrap gap-2 pt-1">{children}</div>;
}

export function AdminSearchBar({ children, className = "" }) {
  return (
    <form className={`mb-4 flex flex-col sm:flex-row gap-2 ${className}`}>
      {children}
    </form>
  );
}

export function AdminPagination({ left, children }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3 border-t border-zinc-100 text-sm text-zinc-600">
      <div className="min-w-0">{left}</div>
      <div className="flex flex-wrap gap-2 shrink-0">{children}</div>
    </div>
  );
}

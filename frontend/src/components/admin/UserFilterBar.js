"use client";

import { useMemo, useState } from "react";
import { User, Search, Check } from "lucide-react";
import { formatMarginLevel } from "@/lib/marginLevel";
import { marginLevelTextClass } from "@/components/admin/AdminMarginLevel";
import InlineLossLimitEditor from "@/components/admin/InlineLossLimitEditor";
import OnlineDot, { formatLastSeen } from "@/components/OnlineDot";

function userLabel(u) {
  return u.userName || u.userEmail || `User ${u.userId}`;
}

export default function UserFilterBar({
  users = [],
  selectedUserId,
  onSelect,
  allLabel = "All users",
  label = "Filter by user",
  emptyMessage,
  loading = false,
  showSearchThreshold = 1,
  className = "",
  alwaysShowSearch = false,
  hideSearch = false,
  showPresence = false,
  /** "single" (default) | "multi" — multi uses checkboxes for bulk actions */
  selectionMode = "single",
  selectedUserIds = [],
  onToggleUserId,
  onSelectAllUsers,
  onClearMulti,
  /** When set, show editable loss limit beside margin level on each user pill */
  onLossLimitSaved,
  editableLossLimit = false,
}) {
  const [query, setQuery] = useState("");
  const isMulti = selectionMode === "multi";
  const selectedSet = useMemo(
    () => new Set((selectedUserIds || []).map((id) => Number(id))),
    [selectedUserIds]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => {
      const text = userLabel(u).toLowerCase();
      const email = String(u.userEmail || "").toLowerCase();
      const clientId = String(u.clientId || "").toLowerCase();
      return (
        text.includes(q) ||
        email.includes(q) ||
        clientId.includes(q) ||
        String(u.userId).includes(q)
      );
    });
  }, [users, query]);

  const showSearch = !hideSearch && (alwaysShowSearch || users.length >= showSearchThreshold);
  const showHeader = !!label || showSearch;
  const canEditLoss = editableLossLimit && typeof onLossLimitSaved === "function";

  const pillClass = (active, withPresence = false) =>
    `flex shrink-0 ${withPresence ? "flex-col items-start gap-0.5" : "items-center gap-2"} rounded-full px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
      active
        ? "bg-primary text-white"
        : "border border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-border dark:text-zinc-300 dark:hover:bg-zinc-800"
    }`;

  return (
    <div className={className}>
      {showHeader ? (
        <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          {label ? (
            <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide shrink-0">{label}</p>
          ) : null}
          {showSearch ? (
            <div className="relative w-full sm:max-w-xs">
              <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                placeholder="Search name, email, client ID…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white py-1.5 pl-8 pr-2.5 text-xs text-zinc-900 outline-none focus:border-primary dark:border-border dark:bg-zinc-900/80 dark:text-foreground"
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {isMulti ? (
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
          <span>
            {selectedSet.size} selected
            {filtered.length > 0 ? ` · ${filtered.length} shown` : ""}
          </span>
          {typeof onSelectAllUsers === "function" && filtered.length > 0 ? (
            <button
              type="button"
              onClick={() => onSelectAllUsers(filtered.map((u) => u.userId))}
              className="font-medium text-primary hover:underline"
            >
              Select shown
            </button>
          ) : null}
          {typeof onClearMulti === "function" && selectedSet.size > 0 ? (
            <button
              type="button"
              onClick={onClearMulti}
              className="font-medium text-zinc-600 hover:underline dark:text-zinc-300"
            >
              Clear
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:thin]">
        <div className="flex flex-nowrap gap-2 min-w-min">
          {!isMulti ? (
            <button
              type="button"
              onClick={() => onSelect(null)}
              className={pillClass(selectedUserId == null)}
            >
              {allLabel}
            </button>
          ) : null}
          {filtered.map((u) => {
            const active = isMulti
              ? selectedSet.has(Number(u.userId))
              : selectedUserId === u.userId;
            const presenceLine =
              showPresence && u.isOnline != null
                ? u.isOnline
                  ? "Online now"
                  : `Last online ${formatLastSeen(u.lastSeenAt)}`
                : null;

            const selectUser = () => {
              if (isMulti && typeof onToggleUserId === "function") {
                onToggleUserId(u.userId);
                return;
              }
              onSelect(u.userId);
            };

            return (
              <div
                key={u.userId}
                className={pillClass(active, !!presenceLine)}
                aria-pressed={active}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={selectUser}
                    className="flex items-center gap-2 text-left"
                  >
                    {isMulti ? (
                      <span
                        className={`inline-flex size-4 shrink-0 items-center justify-center rounded border ${
                          active
                            ? "border-white bg-white text-primary"
                            : "border-zinc-300 bg-white dark:border-zinc-600 dark:bg-zinc-900"
                        }`}
                      >
                        {active ? <Check className="size-3" strokeWidth={3} /> : null}
                      </span>
                    ) : (
                      <User className="size-3.5 shrink-0" />
                    )}
                    {u.isOnline != null && <OnlineDot online={!!u.isOnline} size="sm" />}
                    {userLabel(u)}
                    {u.marginLevel != null && (
                      <span
                        className={`ml-1 tabular-nums text-[11px] font-semibold ${
                          active ? "text-white/90" : marginLevelTextClass(u)
                        }`}
                      >
                        {formatMarginLevel(u.marginLevel)}
                      </span>
                    )}
                  </button>
                  {canEditLoss ? (
                    <InlineLossLimitEditor
                      user={u}
                      compact
                      onActivePill={active}
                      onSaved={onLossLimitSaved}
                    />
                  ) : u.lossLimitPercent != null && Number(u.lossLimitPercent) > 0 ? (
                    <span
                      className={`tabular-nums text-[10px] font-semibold ${
                        active ? "text-white/80" : "text-zinc-500 dark:text-zinc-400"
                      }`}
                      title="Current loss / liquidation limit"
                    >
                      LL {Number(u.lossLimitPercent)}%
                    </span>
                  ) : null}
                </div>
                {presenceLine && (
                  <span
                    className={`pl-5 text-[10px] font-normal ${
                      active ? "text-white/80" : "text-zinc-500 dark:text-zinc-400"
                    }`}
                  >
                    {presenceLine}
                  </span>
                )}
              </div>
            );
          })}
          {filtered.length === 0 && query && (
            <span className="shrink-0 self-center px-2 text-sm text-zinc-400">No users match</span>
          )}
          {users.length === 0 && !loading && emptyMessage ? (
            <span className="shrink-0 self-center px-2 text-sm text-zinc-400">{emptyMessage}</span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, UserMinus } from "lucide-react";

/**
 * Assign a client to a specific RM staff member.
 */
export default function AssignStaffPicker({
  user,
  token,
  apiBase = "",
  onAssigned,
  disabled = false,
  compact = false,
  className = "",
}) {
  const assignedId = user?.assignedRmId;
  const assignedName = user?.assignedRmName;
  const field = "assigned_rm_id";
  const label = "RM";
  const shortLabel = "RM";

  const [open, setOpen] = useState(false);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  useEffect(() => {
    if (!open || !token) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    fetch(`${apiBase}/api/admin/staff-options?role=rm`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.error) throw new Error(d.error);
        setStaff(d.staff || []);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message || "Failed to load staff");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, token, apiBase]);

  const assign = async (staffId) => {
    if (!user?.id || !token) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`${apiBase}/api/admin/users/${user.id}/profile`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ [field]: staffId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Assignment failed");
      onAssigned?.(data.user);
      setOpen(false);
    } catch (e) {
      setError(e.message || "Assignment failed");
    } finally {
      setSaving(false);
    }
  };

  const active = !!assignedId;

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        disabled={disabled || saving}
        onClick={() => setOpen((v) => !v)}
        title={
          active
            ? `Assigned ${label}: ${assignedName || `#${assignedId}`} — click to change`
            : `Assign to a specific ${label}`
        }
        className={
          compact
            ? `inline-flex items-center gap-0.5 rounded px-1 py-px text-[9px] font-bold uppercase transition-colors ${
                active
                  ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300"
                  : "bg-zinc-100 text-zinc-400 dark:bg-zinc-800"
              }`
            : `inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                active
                  ? "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200"
                  : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-border dark:bg-zinc-900 dark:text-zinc-300"
              }`
        }
      >
        {saving ? <Loader2 className="size-3 animate-spin" /> : null}
        {compact ? shortLabel : label}
        {!compact && (
          <span className="max-w-[9rem] truncate text-xs font-normal opacity-80">
            {active ? assignedName || `#${assignedId}` : "Unassigned"}
          </span>
        )}
        {!compact && <ChevronDown className="size-3.5 opacity-60" />}
      </button>

      {open && (
        <div className="absolute left-0 z-50 mt-1 w-64 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-lg dark:border-border dark:bg-zinc-900">
          <div className="border-b border-zinc-100 px-3 py-2 dark:border-border">
            <p className="text-xs font-semibold text-zinc-800 dark:text-foreground">
              Assign {label}
            </p>
            <p className="text-[11px] text-zinc-500">
              Only the selected {label} can see this client in the RM panel.
            </p>
          </div>
          <div className="max-h-56 overflow-y-auto py-1">
            {loading ? (
              <div className="flex justify-center py-6">
                <Loader2 className="size-4 animate-spin text-primary" />
              </div>
            ) : error ? (
              <p className="px-3 py-3 text-xs text-red-600">{error}</p>
            ) : (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => assign(null)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800"
                >
                  <UserMinus className="size-3.5 text-zinc-400" />
                  <span className="flex-1 text-zinc-600 dark:text-zinc-300">Unassigned</span>
                  {!assignedId ? <Check className="size-3.5 text-primary" /> : null}
                </button>
                {staff.length === 0 ? (
                  <p className="px-3 py-3 text-xs text-zinc-400">No approved RM staff found</p>
                ) : (
                  staff.map((s) => {
                    const selected = Number(assignedId) === Number(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        disabled={saving}
                        onClick={() => assign(s.id)}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-zinc-800 dark:text-foreground">
                            {s.name}
                          </span>
                          <span className="block truncate text-[10px] text-zinc-400">
                            {[s.email, s.clientId].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        {selected ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
                      </button>
                    );
                  })
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

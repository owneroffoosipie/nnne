"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Search,
  Loader2,
  RefreshCw,
  MessageSquare,
  CalendarClock,
  History,
  ExternalLink,
  X,
  LayoutList,
  LayoutGrid,
  ArrowUpDown,
  Users,
  UserCircle2,
  SlidersHorizontal,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { formatDateTimeParts } from "@/lib/formatDateTime";
import ClientIdBadge from "@/components/ClientIdBadge";

const API_BASE = "";
const PAGE_SIZE = 40;

const TYPE_TABS = [
  { id: "all", label: "All" },
  { id: "comment", label: "Comments" },
  { id: "follow_up", label: "Follow-ups" },
  { id: "activity", label: "Activity" },
];

const STATUS_OPTIONS = [
  { id: "", label: "Any status" },
  { id: "pending", label: "Pending" },
  { id: "overdue", label: "Overdue" },
  { id: "completed", label: "Done" },
  { id: "cancelled", label: "Cancelled" },
];

const DATE_PRESETS = [
  { id: "", label: "All time" },
  { id: "7", label: "7 days" },
  { id: "30", label: "30 days" },
  { id: "90", label: "90 days" },
];

const KIND_META = {
  comment: { label: "Comment", icon: MessageSquare, chip: "bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300" },
  follow_up: { label: "Follow-up", icon: CalendarClock, chip: "bg-violet-100 text-violet-800 dark:bg-violet-950/50 dark:text-violet-300" },
  activity: { label: "Activity", icon: History, chip: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300" },
};

const STATUS_STYLES = {
  pending: "text-amber-700 dark:text-amber-300",
  completed: "text-emerald-700 dark:text-emerald-300",
  cancelled: "text-zinc-500",
  overdue: "text-red-700 dark:text-red-300",
};

function token() {
  return typeof window !== "undefined" ? localStorage.getItem("token") : "";
}

function kindKey(item) {
  const k = String(item?.kind || "").toLowerCase();
  if (k === "comments") return "comment";
  if (k === "followups" || k === "follow_ups") return "follow_up";
  return k;
}

function isoDate(d) {
  return d.toISOString().slice(0, 10);
}

function presetDates(presetId) {
  if (!presetId) return { from: "", to: "" };
  const days = parseInt(presetId, 10);
  if (!Number.isFinite(days) || days <= 0) return { from: "", to: "" };
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - days);
  return { from: isoDate(from), to: isoDate(to) };
}

function truncate(text, max = 120) {
  const s = String(text || "").trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max)}…`;
}

function assignmentLabels(item) {
  const rm = item.assignedRmName || null;
  const sales = item.assignedSalesName || null;
  return {
    sales: sales || (item.visibleToSales ? "All sales" : "Sales hidden"),
    rm: rm || "Unassigned",
    rmAssigned: !!item.assignedRmId,
    salesAssigned: !!item.assignedSalesId,
  };
}

function SelectField({ label, value, onChange, children, className = "" }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-0.5 block text-[9px] font-bold uppercase tracking-wide text-zinc-400">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-md border border-zinc-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-primary dark:border-border dark:bg-zinc-900"
      >
        {children}
      </select>
    </label>
  );
}

function KindBadge({ item, compact }) {
  const meta = KIND_META[kindKey(item)] || KIND_META.comment;
  const Icon = meta.icon;
  return (
    <span className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${meta.chip}`}>
      <Icon className="size-2.5" />
      {compact ? meta.label.slice(0, 3) : meta.label}
    </span>
  );
}

function NoteRow({ item, onToggle, expanded, activity, activityLoading }) {
  const { date, time } = formatDateTimeParts(item.createdAt);
  const status = item.isOverdue && item.status === "pending" ? "overdue" : item.status;
  const body = item.body || item.summary || "—";

  return (
    <>
      <tr className="border-b border-zinc-100 hover:bg-zinc-50/80 dark:border-border/60 dark:hover:bg-zinc-900/40">
        <td className="px-2 py-1.5 whitespace-nowrap">
          <KindBadge item={item} compact />
        </td>
        <td className="px-2 py-1.5 min-w-[140px] max-w-[180px]">
          <Link href={`/admin/users/${item.userId}?tab=crm`} className="group block min-w-0">
            <span className="block truncate text-xs font-semibold text-zinc-900 group-hover:text-primary dark:text-foreground">
              {item.clientName || `#${item.userId}`}
            </span>
            <span className="block truncate text-[10px] text-zinc-400">{item.clientEmail || "—"}</span>
          </Link>
          {item.clientId ? (
            <div className="mt-0.5 scale-90 origin-left">
              <ClientIdBadge clientId={item.clientId} />
            </div>
          ) : null}
        </td>
        <td className="px-2 py-1.5 max-w-[280px]">
          <p className="text-xs text-zinc-700 dark:text-zinc-300 line-clamp-2 whitespace-pre-wrap">{body}</p>
          {kindKey(item) === "follow_up" && (item.scheduledDate || item.scheduledTime) ? (
            <p className="mt-0.5 text-[10px] text-zinc-400">
              Due {item.scheduledDate}{item.scheduledTime ? ` ${item.scheduledTime}` : ""}
            </p>
          ) : null}
          {item.followUpId && kindKey(item) !== "comment" ? (
            <button type="button" onClick={() => onToggle(item)} className="mt-0.5 text-[10px] font-semibold text-primary hover:underline">
              {expanded ? "Hide timeline" : "Timeline"}
            </button>
          ) : null}
        </td>
        <td className="px-2 py-1.5 whitespace-nowrap">
          <p className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">{item.authorName || "—"}</p>
          <p className="text-[9px] uppercase text-zinc-400">{item.authorRole || "—"}</p>
        </td>
        <td className="px-2 py-1.5 min-w-[100px]">
          {(() => {
            const a = assignmentLabels(item);
            return (
              <>
                <p className={`truncate text-[10px] ${a.salesAssigned ? "font-medium text-teal-700 dark:text-teal-300" : "text-zinc-500"}`}>
                  S: {a.sales}
                </p>
                <p className={`truncate text-[10px] ${a.rmAssigned ? "font-medium text-indigo-700 dark:text-indigo-300" : "text-zinc-400"}`}>
                  RM: {a.rm}
                </p>
              </>
            );
          })()}
        </td>
        <td className="px-2 py-1.5 whitespace-nowrap text-right">
          {status && kindKey(item) === "follow_up" ? (
            <p className={`text-[9px] font-bold uppercase ${STATUS_STYLES[status] || ""}`}>{status}</p>
          ) : null}
          <p className="text-[10px] text-zinc-500">{date}</p>
          <p className="text-[9px] text-zinc-400">{time}</p>
        </td>
        <td className="px-2 py-1.5 whitespace-nowrap text-right">
          <Link
            href={`/admin/users/${item.userId}?tab=crm`}
            className="inline-flex items-center rounded border border-zinc-200 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600 hover:border-primary hover:text-primary dark:border-border"
          >
            <ExternalLink className="size-3" />
          </Link>
        </td>
      </tr>
      {expanded ? (
        <tr className="bg-zinc-50/50 dark:bg-zinc-900/30">
          <td colSpan={7} className="px-3 py-2">
            {activityLoading ? (
              <div className="flex justify-center py-2"><Loader2 className="size-4 animate-spin text-primary" /></div>
            ) : !activity?.length ? (
              <p className="text-xs text-zinc-500">No activity recorded</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {activity.map((a) => (
                  <span key={a.id} className="rounded-md bg-white px-2 py-1 text-[10px] border border-zinc-200 dark:bg-zinc-900 dark:border-border">
                    <strong>{a.actorName}</strong> · {a.action}
                    {a.note ? ` — ${truncate(a.note, 60)}` : ""}
                    <span className="text-zinc-400 ml-1">{formatDateTimeParts(a.createdAt).full}</span>
                  </span>
                ))}
              </div>
            )}
          </td>
        </tr>
      ) : null}
    </>
  );
}

export default function AdminCrmNotesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [staff, setStaff] = useState([]);
  const [view, setView] = useState("table");
  const [filtersOpen, setFiltersOpen] = useState(true);

  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [debouncedSearch, setDebouncedSearch] = useState(searchParams.get("search") || "");
  const [type, setType] = useState(searchParams.get("type") || "all");
  const [status, setStatus] = useState(searchParams.get("status") || "");
  const [authorRole, setAuthorRole] = useState(searchParams.get("authorRole") || "");
  const [authorId, setAuthorId] = useState(searchParams.get("authorId") || "");
  const [assignedSalesId, setAssignedSalesId] = useState(searchParams.get("assignedSalesId") || "");
  const [assignedRmId, setAssignedRmId] = useState(searchParams.get("assignedRmId") || "");
  const [datePreset, setDatePreset] = useState(searchParams.get("preset") || "");
  const [dateFrom, setDateFrom] = useState(searchParams.get("from") || "");
  const [dateTo, setDateTo] = useState(searchParams.get("to") || "");
  const [sort, setSort] = useState(searchParams.get("sort") || "desc");

  const [expandedKey, setExpandedKey] = useState(null);
  const [activityMap, setActivityMap] = useState({});
  const [activityLoadingId, setActivityLoadingId] = useState(null);
  const loadMoreRef = useRef(null);
  const fetchingRef = useRef(false);

  const salesStaff = useMemo(() => staff.filter((s) => s.role === "sales"), [staff]);
  const rmStaff = useMemo(() => staff.filter((s) => s.role === "rm"), [staff]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    fetch(`${API_BASE}/api/admin/staff-options?role=all`, {
      headers: { Authorization: `Bearer ${token()}` },
    })
      .then((r) => safeJson(r, {}))
      .then((d) => setStaff(d.staff || []))
      .catch(() => setStaff([]));
  }, []);

  const effectiveDates = useMemo(() => {
    if (datePreset) return presetDates(datePreset);
    return { from: dateFrom, to: dateTo };
  }, [datePreset, dateFrom, dateTo]);

  const queryString = useMemo(() => {
    const p = new URLSearchParams({ page: "1", limit: String(PAGE_SIZE) });
    if (debouncedSearch) p.set("search", debouncedSearch);
    if (type && type !== "all") p.set("type", type);
    if (status) p.set("status", status);
    if (authorRole) p.set("authorRole", authorRole);
    if (authorId) p.set("authorId", authorId);
    if (assignedSalesId) p.set("assignedSalesId", assignedSalesId);
    if (assignedRmId) p.set("assignedRmId", assignedRmId);
    if (effectiveDates.from) p.set("from", effectiveDates.from);
    if (effectiveDates.to) p.set("to", effectiveDates.to);
    if (sort === "asc") p.set("sort", "asc");
    return p.toString();
  }, [debouncedSearch, type, status, authorRole, authorId, assignedSalesId, assignedRmId, effectiveDates, sort]);

  useEffect(() => {
    const p = new URLSearchParams();
    if (debouncedSearch) p.set("search", debouncedSearch);
    if (type && type !== "all") p.set("type", type);
    if (status) p.set("status", status);
    if (authorRole) p.set("authorRole", authorRole);
    if (authorId) p.set("authorId", authorId);
    if (assignedSalesId) p.set("assignedSalesId", assignedSalesId);
    if (assignedRmId) p.set("assignedRmId", assignedRmId);
    if (datePreset) p.set("preset", datePreset);
    if (!datePreset && dateFrom) p.set("from", dateFrom);
    if (!datePreset && dateTo) p.set("to", dateTo);
    if (sort === "asc") p.set("sort", "asc");
    const qs = p.toString();
    router.replace(qs ? `/admin/crm-notes?${qs}` : "/admin/crm-notes", { scroll: false });
  }, [debouncedSearch, type, status, authorRole, authorId, assignedSalesId, assignedRmId, datePreset, dateFrom, dateTo, sort, router]);

  const fetchPage = useCallback(
    async (pageNum, append = false) => {
      if (fetchingRef.current) return;
      fetchingRef.current = true;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError("");
      try {
        const p = new URLSearchParams(queryString);
        p.set("page", String(pageNum));
        const res = await fetch(`${API_BASE}/api/admin/crm-notes?${p}`, {
          headers: { Authorization: `Bearer ${token()}` },
        });
        const data = await safeJson(res, {});
        if (!res.ok) throw new Error(data.error || "Failed to load CRM notes");
        setTotal(Number(data.total) || 0);
        setHasMore(!!data.hasMore);
        setPage(pageNum);
        setItems((prev) => (append ? [...prev, ...(data.items || [])] : data.items || []));
      } catch (e) {
        setError(e.message || "Failed to load CRM notes");
        if (!append) setItems([]);
      } finally {
        setLoading(false);
        setLoadingMore(false);
        fetchingRef.current = false;
      }
    },
    [queryString]
  );

  useEffect(() => {
    setExpandedKey(null);
    fetchPage(1, false);
  }, [fetchPage]);

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || !hasMore || loading || loadingMore) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMore && !loading && !loadingMore) {
          fetchPage(page + 1, true);
        }
      },
      { rootMargin: "300px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loading, loadingMore, page, fetchPage]);

  const toggleActivity = async (item) => {
    const key = `${item.userId}-${item.followUpId}`;
    if (expandedKey === key) {
      setExpandedKey(null);
      return;
    }
    setExpandedKey(key);
    if (activityMap[key]) return;
    setActivityLoadingId(key);
    try {
      const res = await fetch(
        `${API_BASE}/api/admin/users/${item.userId}/follow-ups/${item.followUpId}/activity`,
        { headers: { Authorization: `Bearer ${token()}` } }
      );
      const data = await safeJson(res, {});
      setActivityMap((m) => ({ ...m, [key]: data.activity || [] }));
    } catch {
      setActivityMap((m) => ({ ...m, [key]: [] }));
    } finally {
      setActivityLoadingId(null);
    }
  };

  const activeFilterCount = [
    debouncedSearch,
    type !== "all" ? type : "",
    status,
    authorRole,
    authorId,
    assignedSalesId,
    assignedRmId,
    datePreset || dateFrom || dateTo,
  ].filter(Boolean).length;

  const clearAllFilters = () => {
    setSearch("");
    setType("all");
    setStatus("");
    setAuthorRole("");
    setAuthorId("");
    setAssignedSalesId("");
    setAssignedRmId("");
    setDatePreset("");
    setDateFrom("");
    setDateTo("");
  };

  const filterStaffByRole = authorRole
    ? staff.filter((s) => s.role === authorRole)
    : staff;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-2">
      {/* Fixed filter panel — does not scroll with the list */}
      <div className="shrink-0 rounded-xl border border-zinc-200 bg-card p-2.5 shadow-sm dark:border-border">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="min-w-0">
            <h1 className="text-base font-bold text-zinc-900 dark:text-foreground">CRM Notes</h1>
            <p className="text-[11px] text-zinc-500">
              <span className="font-semibold tabular-nums text-zinc-700 dark:text-zinc-300">{total.toLocaleString("en-IN")}</span> matches
              · loaded <span className="tabular-nums">{items.length}</span>
              {activeFilterCount ? ` · ${activeFilterCount} filter${activeFilterCount > 1 ? "s" : ""}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSort((s) => (s === "desc" ? "asc" : "desc"))}
              className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[10px] font-semibold text-zinc-600 dark:border-border dark:bg-zinc-900"
              title="Toggle sort order"
            >
              <ArrowUpDown className="size-3" />
              {sort === "desc" ? "Newest" : "Oldest"}
            </button>
            <button
              type="button"
              onClick={() => setView((v) => (v === "table" ? "cards" : "table"))}
              className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[10px] font-semibold text-zinc-600 dark:border-border dark:bg-zinc-900"
            >
              {view === "table" ? <LayoutGrid className="size-3" /> : <LayoutList className="size-3" />}
              {view === "table" ? "Cards" : "Table"}
            </button>
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold ${
                filtersOpen ? "border-primary/40 bg-primary/5 text-primary" : "border-zinc-200 bg-white text-zinc-600 dark:border-border dark:bg-zinc-900"
              }`}
            >
              <SlidersHorizontal className="size-3" />
              Filters
            </button>
            <button
              type="button"
              onClick={() => fetchPage(1, false)}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[10px] font-semibold text-zinc-600 disabled:opacity-50 dark:border-border dark:bg-zinc-900"
            >
              <RefreshCw className={`size-3 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        <div className="relative mb-2">
          <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search client, client ID, note, staff…"
            className="w-full rounded-md border border-zinc-200 bg-white py-1.5 pl-8 pr-8 text-xs outline-none focus:border-primary dark:border-border dark:bg-zinc-900"
          />
          {search ? (
            <button type="button" onClick={() => setSearch("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600" aria-label="Clear">
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-1 mb-2">
          {TYPE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setType(tab.id)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                type === tab.id ? "bg-primary text-white" : "bg-white text-zinc-600 border border-zinc-200 dark:bg-zinc-900 dark:border-border"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {filtersOpen ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-2 border-t border-zinc-200/80 dark:border-border/80">
            <SelectField label="Note by (staff)" value={authorId} onChange={setAuthorId}>
              <option value="">Anyone</option>
              {filterStaffByRole.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.role})</option>
              ))}
            </SelectField>
            <SelectField label="Assigned Sales" value={assignedSalesId} onChange={setAssignedSalesId}>
              <option value="">Any sales</option>
              {salesStaff.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </SelectField>
            <SelectField label="Assigned RM" value={assignedRmId} onChange={setAssignedRmId}>
              <option value="">Any RM</option>
              {rmStaff.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </SelectField>
            <SelectField label="Staff role" value={authorRole} onChange={setAuthorRole}>
              <option value="">All roles</option>
              <option value="sales">Sales</option>
              <option value="rm">RM</option>
            </SelectField>
            {(type === "all" || type === "follow_up") && (
              <SelectField label="Follow-up status" value={status} onChange={setStatus}>
                {STATUS_OPTIONS.map((s) => (
                  <option key={s.id || "any"} value={s.id}>{s.label}</option>
                ))}
              </SelectField>
            )}
            <SelectField
              label="Date range"
              value={datePreset}
              onChange={(v) => {
                setDatePreset(v);
                if (v) {
                  setDateFrom("");
                  setDateTo("");
                }
              }}
            >
              {DATE_PRESETS.map((p) => (
                <option key={p.id || "all"} value={p.id}>{p.label}</option>
              ))}
            </SelectField>
            {!datePreset ? (
              <>
                <label className="block min-w-0">
                  <span className="mb-0.5 block text-[9px] font-bold uppercase tracking-wide text-zinc-400">From</span>
                  <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-full rounded-md border border-zinc-200 bg-white px-2 py-1.5 text-xs dark:border-border dark:bg-zinc-900" />
                </label>
                <label className="block min-w-0">
                  <span className="mb-0.5 block text-[9px] font-bold uppercase tracking-wide text-zinc-400">To</span>
                  <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-full rounded-md border border-zinc-200 bg-white px-2 py-1.5 text-xs dark:border-border dark:bg-zinc-900" />
                </label>
              </>
            ) : null}
          </div>
        ) : null}

        {activeFilterCount > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 mt-2 pt-2 border-t border-zinc-200/60 dark:border-border/60">
            {debouncedSearch ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] border border-zinc-200 dark:bg-zinc-900 dark:border-border">
                “{debouncedSearch}” <button type="button" onClick={() => setSearch("")}><X className="size-3" /></button>
              </span>
            ) : null}
            {assignedSalesId ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200">
                <Users className="size-3" /> Sales: {salesStaff.find((s) => String(s.id) === assignedSalesId)?.name || assignedSalesId}
                <button type="button" onClick={() => setAssignedSalesId("")}><X className="size-3" /></button>
              </span>
            ) : null}
            {assignedRmId ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[10px] text-violet-800 dark:bg-violet-950/40 dark:text-violet-200">
                <UserCircle2 className="size-3" /> RM: {rmStaff.find((s) => String(s.id) === assignedRmId)?.name || assignedRmId}
                <button type="button" onClick={() => setAssignedRmId("")}><X className="size-3" /></button>
              </span>
            ) : null}
            {authorId ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] text-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
                Author: {staff.find((s) => String(s.id) === authorId)?.name || authorId}
                <button type="button" onClick={() => setAuthorId("")}><X className="size-3" /></button>
              </span>
            ) : null}
            <button type="button" onClick={clearAllFilters} className="text-[10px] font-semibold text-primary hover:underline ml-auto">
              Clear all
            </button>
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="shrink-0 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
      ) : null}

      {/* Scrollable results only */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-zinc-200 bg-card shadow-sm dark:border-border">
        {loading && items.length === 0 ? (
          <div className="flex flex-1 justify-center items-center py-12">
            <Loader2 className="size-6 animate-spin text-primary" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
            <MessageSquare className="size-8 text-zinc-300" />
            <p className="mt-2 text-sm font-semibold text-zinc-600">No CRM notes found</p>
            <p className="text-xs text-zinc-400">Adjust filters or search</p>
          </div>
        ) : view === "table" ? (
          <div className="min-h-0 flex-1 overflow-auto [scrollbar-width:thin]">
            <table className="w-full min-w-[900px] text-left">
            <thead className="sticky top-0 z-10 bg-zinc-50 text-[9px] font-bold uppercase tracking-wide text-zinc-500 dark:bg-zinc-900/90">
              <tr>
                <th className="px-2 py-1.5">Type</th>
                <th className="px-2 py-1.5">Client</th>
                <th className="px-2 py-1.5">Note</th>
                <th className="px-2 py-1.5">Author</th>
                <th className="px-2 py-1.5">Assignment</th>
                <th className="px-2 py-1.5 text-right">When</th>
                <th className="px-2 py-1.5 w-8" />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const rowKey = `${item.kind}-${item.itemId}-${item.createdAt}`;
                const actKey = `${item.userId}-${item.followUpId}`;
                return (
                  <NoteRow
                    key={rowKey}
                    item={item}
                    expanded={expandedKey === actKey}
                    activity={activityMap[actKey]}
                    activityLoading={activityLoadingId === actKey}
                    onToggle={toggleActivity}
                  />
                );
              })}
            </tbody>
          </table>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-auto p-2 [scrollbar-width:thin]">
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => {
            const { date, time } = formatDateTimeParts(item.createdAt);
            const actKey = `${item.userId}-${item.followUpId}`;
            return (
              <article key={`${item.kind}-${item.itemId}`} className="rounded-lg border border-zinc-200 bg-white p-2.5 dark:border-border dark:bg-card">
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <KindBadge item={item} />
                  <span className="text-[10px] text-zinc-400 whitespace-nowrap">{date} {time}</span>
                </div>
                <Link href={`/admin/users/${item.userId}?tab=crm`} className="text-xs font-semibold text-zinc-900 hover:text-primary dark:text-foreground">
                  {item.clientName || `#${item.userId}`}
                </Link>
                <p className="text-[10px] text-zinc-400 truncate">{item.clientEmail}</p>
                <p className="mt-1.5 text-xs text-zinc-700 dark:text-zinc-300 line-clamp-3">{item.body || item.summary}</p>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-zinc-500">
                  <span>{item.authorName} · {item.authorRole}</span>
                  {(() => {
                    const a = assignmentLabels(item);
                    return (
                      <>
                        <span>S: {a.sales}</span>
                        <span className={a.rmAssigned ? "text-indigo-600" : ""}>RM: {a.rm}</span>
                      </>
                    );
                  })()}
                  {item.clientHasDeposited ? <span className="text-emerald-600 font-semibold">Deposited</span> : null}
                </div>
                {item.followUpId && kindKey(item) !== "comment" ? (
                  <button type="button" onClick={() => toggleActivity(item)} className="mt-1 text-[10px] font-semibold text-primary">
                    {expandedKey === actKey ? "Hide timeline" : "Timeline"}
                  </button>
                ) : null}
              </article>
            );
          })}
          </div>
          </div>
        )}

        <div ref={loadMoreRef} className="shrink-0 flex justify-center border-t border-zinc-100 py-2 dark:border-border">
        {loadingMore ? (
          <Loader2 className="size-4 animate-spin text-primary" />
        ) : hasMore && !loading ? (
          <button type="button" onClick={() => fetchPage(page + 1, true)} className="text-[11px] font-semibold text-primary hover:underline">
            Load more ({items.length}/{total})
          </button>
        ) : items.length > 0 && !hasMore ? (
          <p className="text-[10px] text-zinc-400">All {total} notes loaded</p>
        ) : null}
        </div>
      </div>
    </div>
  );
}

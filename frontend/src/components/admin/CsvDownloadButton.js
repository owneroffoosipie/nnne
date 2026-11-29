"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, Loader2, X } from "lucide-react";

function csvCell(value) {
  if (value == null) return "";
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function downloadCsv({ rows, columns, filename }) {
  const header = columns.map((column) => csvCell(column.label)).join(",");
  const body = rows.map((row) =>
    columns
      .map((column) => {
        const value =
          typeof column.value === "function"
            ? column.value(row)
            : row[column.value ?? column.key];
        return csvCell(value);
      })
      .join(",")
  );
  const csv = `\uFEFF${[header, ...body].join("\r\n")}`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function parseRowDate(row, getDate) {
  if (!getDate) return null;
  const raw = typeof getDate === "function" ? getDate(row) : row?.[getDate];
  if (!raw) return null;
  const d = raw instanceof Date ? raw : new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function inDateRange(d, dateFrom, dateTo) {
  if (!d) return !(dateFrom || dateTo);
  if (dateFrom) {
    const from = new Date(`${dateFrom}T00:00:00`);
    if (d < from) return false;
  }
  if (dateTo) {
    const to = new Date(`${dateTo}T23:59:59.999`);
    if (d > to) return false;
  }
  return true;
}

function applyLocalFilters(rows, { status, role, dateFrom, dateTo }, accessors) {
  const { getDate, getStatus, getRole } = accessors;
  return (rows || []).filter((row) => {
    if (status) {
      const rowStatus = typeof getStatus === "function" ? getStatus(row) : row?.[getStatus || "status"];
      if (String(rowStatus || "") !== String(status)) return false;
    }
    if (role) {
      const rowRole = typeof getRole === "function" ? getRole(row) : row?.[getRole || "role"];
      if (String(rowRole || "") !== String(role)) return false;
    }
    if (dateFrom || dateTo) {
      const d = parseRowDate(row, getDate);
      if (!inDateRange(d, dateFrom, dateTo)) return false;
    }
    return true;
  });
}

function buildFilename(base, { status, role, dateFrom, dateTo }) {
  const parts = [
    base || "export",
    role || null,
    status || null,
    dateFrom ? `from-${dateFrom}` : null,
    dateTo ? `to-${dateTo}` : null,
  ].filter(Boolean);
  return parts.join("-");
}

/**
 * Download CSV with optional export filters (dates / status / role).
 *
 * @param {object} props
 * @param {Array} props.rows - Fallback / currently loaded rows
 * @param {Array} props.columns - CSV columns
 * @param {string} props.filename - Base filename
 * @param {Array<{id:string,label:string}>} [props.statusOptions]
 * @param {Array<{id:string,label:string}>} [props.roleOptions]
 * @param {string} [props.initialStatus]
 * @param {string} [props.initialRole]
 * @param {string|function} [props.getDate='createdAt']
 * @param {string|function} [props.getStatus='status']
 * @param {string|function} [props.getRole='role']
 * @param {function} [props.resolveRows] - async ({status,role,dateFrom,dateTo}) => rows
 * @param {boolean} [props.enableDateFilter=true]
 */
export default function CsvDownloadButton({
  rows,
  columns,
  filename,
  label = "Download CSV",
  className = "",
  statusOptions = null,
  roleOptions = null,
  initialStatus = "",
  initialRole = "",
  getDate = "createdAt",
  getStatus = "status",
  getRole = "role",
  resolveRows = null,
  enableDateFilter = true,
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(initialStatus || "");
  const [role, setRole] = useState(initialRole || "");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [previewCount, setPreviewCount] = useState(null);

  useEffect(() => {
    if (!open) return;
    setStatus(initialStatus || "");
    setRole(initialRole || "");
    setDateFrom("");
    setDateTo("");
    setError("");
    setPreviewCount(null);
  }, [open, initialStatus, initialRole]);

  const hasFilterUi = enableDateFilter || !!statusOptions?.length || !!roleOptions?.length;

  const filters = useMemo(
    () => ({ status, role, dateFrom, dateTo }),
    [status, role, dateFrom, dateTo]
  );

  const localPreview = useMemo(() => {
    if (resolveRows) return null;
    return applyLocalFilters(rows, filters, { getDate, getStatus, getRole }).length;
  }, [rows, filters, getDate, getStatus, getRole, resolveRows]);

  const shownCount = previewCount ?? localPreview ?? rows?.length ?? 0;

  const runExport = async () => {
    setExporting(true);
    setError("");
    try {
      let exportRows = rows || [];
      if (typeof resolveRows === "function") {
        exportRows = (await resolveRows(filters)) || [];
        exportRows = applyLocalFilters(exportRows, filters, { getDate, getStatus, getRole });
      } else {
        exportRows = applyLocalFilters(exportRows, filters, { getDate, getStatus, getRole });
      }
      setPreviewCount(exportRows.length);
      if (!exportRows.length) {
        setError("No rows match these filters.");
        return;
      }
      downloadCsv({
        rows: exportRows,
        columns,
        filename: buildFilename(filename, filters),
      });
      setOpen(false);
    } catch (e) {
      setError(e.message || "Export failed");
    } finally {
      setExporting(false);
    }
  };

  const openOrDownload = () => {
    if (!hasFilterUi) {
      if (!rows?.length) return;
      downloadCsv({ rows, columns, filename });
      return;
    }
    setOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={openOrDownload}
        disabled={!hasFilterUi && !rows?.length}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-border dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 ${className}`}
        title={
          hasFilterUi
            ? "Download CSV with date / status / role filters"
            : rows?.length
              ? `Export ${rows.length} rows`
              : "No rows to export"
        }
      >
        <Download className="size-4" />
        {label}
      </button>

      {open && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" onClick={() => !exporting && setOpen(false)}>
          <div
            className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-4 shadow-xl dark:border-border dark:bg-zinc-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-foreground">Download CSV</h3>
                <p className="mt-0.5 text-xs text-zinc-500">Choose filters, then export matching rows.</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={exporting}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
                title="Close"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="space-y-3">
              {enableDateFilter && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-300">
                    From date
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-950"
                    />
                  </label>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-300">
                    To date
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-950"
                    />
                  </label>
                </div>
              )}

              {statusOptions?.length > 0 && (
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-300">
                  Status
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-950"
                  >
                    {statusOptions.map((opt) => (
                      <option key={opt.id || "all"} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {roleOptions?.length > 0 && (
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-300">
                  Role
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-sm outline-none focus:border-primary dark:border-border dark:bg-zinc-950"
                  >
                    {roleOptions.map((opt) => (
                      <option key={opt.id || "all-roles"} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <p className="text-xs text-zinc-500">
                {resolveRows
                  ? "Export will fetch rows using these filters."
                  : `Matching loaded rows: ${shownCount}`}
              </p>

              {error && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                  {error}
                </p>
              )}
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={exporting}
                className="rounded-lg border border-zinc-200 px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-50 dark:border-border dark:text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={runExport}
                disabled={exporting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
                Export CSV
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

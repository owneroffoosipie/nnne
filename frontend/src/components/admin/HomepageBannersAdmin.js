"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ImageIcon, Loader2, Plus, Save, Trash2, X } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getImageUrl } from "@/lib/imageUrl";
import { getClientApiBase } from "@/lib/apiBase";
import { Toast, useToast } from "@/components/Toast";

const EMPTY = {
  title: "",
  subtitle: "",
  imageUrl: "",
  buttonText: "",
  linkUrl: "",
  sortOrder: 0,
  isActive: true,
};

function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{label}</span>
      {hint ? <p className="mt-0.5 text-xs text-zinc-400">{hint}</p> : null}
      <div className="mt-1">{children}</div>
    </label>
  );
}

const inputCls =
  "w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 dark:border-border dark:bg-zinc-900/80 dark:text-foreground";

function BannerImageUpload({ token, currentUrl, onUploaded }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef();

  const handleFile = async (file) => {
    if (!file) return;
    if (!token) {
      setError("Session expired — refresh and log in again");
      return;
    }
    if (!file.type?.startsWith("image/")) {
      setError("Only image files allowed");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError("Max 8 MB");
      return;
    }
    setError("");
    setUploading(true);
    const apiBase = getClientApiBase();
    const uploadEndpoints = [
      "/api/admin/upload/homepage-banner",
      "/api/admin/notifications/upload",
    ];
    try {
      let lastError = "Upload failed";
      for (const endpoint of uploadEndpoints) {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch(`${apiBase}${endpoint}`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
        const data = await safeJson(res, {});
        if (res.status === 404) {
          lastError = "Upload endpoint not found — restart the backend server";
          continue;
        }
        if (!res.ok) {
          setError(data.error || data.message || `Upload failed (${res.status})`);
          return;
        }
        if (!data.url) {
          setError("Upload succeeded but no image URL returned");
          return;
        }
        onUploaded(data.url);
        return;
      }
      setError(lastError);
    } catch {
      setError("Upload failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const preview = getImageUrl(currentUrl);

  return (
    <div className="space-y-2">
      <div className="relative aspect-[16/9] max-w-md overflow-hidden rounded-xl border border-dashed border-zinc-300 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900/40">
        {preview ? (
          <img src={preview} alt="" className="size-full object-cover" />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-2 text-zinc-400">
            <ImageIcon className="size-8" />
            <span className="text-xs">Upload banner image</span>
          </div>
        )}
        {uploading ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40">
            <Loader2 className="size-6 animate-spin text-white" />
          </div>
        ) : null}
      </div>
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={(e) => handleFile(e.target.files?.[0])} />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-border dark:text-zinc-200"
      >
        <ImageIcon className="size-3.5" />
        {preview ? "Change image" : "Upload image"}
      </button>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </div>
  );
}

export default function HomepageBannersAdmin() {
  const { toast, showToast, clearToast } = useToast();
  const [token, setToken] = useState("");
  const [banners, setBanners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);

  useEffect(() => {
    setToken(typeof window !== "undefined" ? localStorage.getItem("token") : "");
  }, []);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const apiBase = getClientApiBase();
      const res = await fetch(`${apiBase}/api/admin/homepage-banners`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeJson(res, { banners: [] });
      setBanners(data.banners || []);
    } catch {
      showToast("error", "Failed to load banners");
    } finally {
      setLoading(false);
    }
  }, [token, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setSaveError("");
    setEditing("new");
    setForm({ ...EMPTY, sortOrder: banners.length });
  };

  const openEdit = (banner) => {
    setSaveError("");
    setEditing(banner.id);
    setForm({
      title: banner.title || "",
      subtitle: banner.subtitle || "",
      imageUrl: banner.imageUrl || "",
      buttonText: banner.buttonText || "",
      linkUrl: banner.linkUrl || "",
      sortOrder: banner.sortOrder ?? 0,
      isActive: banner.isActive !== 0 && banner.isActive !== false,
    });
  };

  const closeEditor = () => {
    setEditing(null);
    setForm(EMPTY);
    setSaveError("");
  };

  const save = async () => {
    if (!token) {
      showToast("error", "Session expired — refresh and log in again");
      return;
    }
    if (!form.imageUrl?.trim()) {
      const msg = "Upload a banner image before saving";
      setSaveError(msg);
      showToast("error", msg);
      return;
    }
    setSaving(true);
    setSaveError("");
    try {
      const body = {
        title: form.title.trim(),
        subtitle: form.subtitle.trim(),
        imageUrl: form.imageUrl.trim(),
        buttonText: form.buttonText.trim(),
        linkUrl: form.linkUrl.trim(),
        sortOrder: Number(form.sortOrder) || 0,
        isActive: form.isActive,
      };
      const isNew = editing === "new";
      const apiBase = getClientApiBase();
      const res = await fetch(
        `${apiBase}/api/admin/homepage-banners${isNew ? "" : `/${editing}`}`,
        {
          method: isNew ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        }
      );
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Save failed");
      showToast("success", isNew ? "Banner created" : "Banner updated");
      closeEditor();
      load();
    } catch (e) {
      const msg = e.message || "Save failed";
      setSaveError(msg);
      showToast("error", msg);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id) => {
    if (!token || !confirm("Delete this banner?")) return;
    try {
      const apiBase = getClientApiBase();
      const res = await fetch(`${apiBase}/api/admin/homepage-banners/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Delete failed");
      showToast("success", "Banner deleted");
      if (editing === id) closeEditor();
      load();
    } catch (e) {
      showToast("error", e.message || "Delete failed");
    }
  };

  return (
    <div className="space-y-6">
      <Toast msg={toast} onClear={clearToast} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">Homepage banners</h2>
          <p className="mt-1 text-sm text-zinc-500">
            Promotional carousel on the user dashboard home screen. Recommended size 1200×600 or similar landscape ratio.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
        >
          <Plus className="size-4" />
          Add banner
        </button>
      </div>

      {editing ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-border dark:bg-card">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-foreground">
              {editing === "new" ? "New banner" : "Edit banner"}
            </h3>
            <button type="button" onClick={closeEditor} className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100">
              <X className="size-4" />
            </button>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <BannerImageUpload
              token={token}
              currentUrl={form.imageUrl}
              onUploaded={(url) => setForm((f) => ({ ...f, imageUrl: url }))}
            />
            <div className="space-y-3">
              <Field label="Title" hint="Optional">
                <input className={inputCls} value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="Rakhi special offer" />
              </Field>
              <Field label="Subtitle" hint="Optional — short line under the title">
                <input className={inputCls} value={form.subtitle} onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value }))} placeholder="upto 20% off on selected models" />
              </Field>
              <Field label="Button text" hint="Optional — leave empty to hide the button">
                <input className={inputCls} value={form.buttonText} onChange={(e) => setForm((f) => ({ ...f, buttonText: e.target.value }))} placeholder="Explore" />
              </Field>
              <Field label="Link URL" hint="Optional — e.g. /dashboard/live-market or https://…">
                <input className={inputCls} value={form.linkUrl} onChange={(e) => setForm((f) => ({ ...f, linkUrl: e.target.value }))} placeholder="/dashboard/live-market" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Sort order">
                  <input type="number" className={inputCls} value={form.sortOrder} onChange={(e) => setForm((f) => ({ ...f, sortOrder: e.target.value }))} />
                </Field>
                <Field label="Active">
                  <label className="mt-2 flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} />
                    Show on homepage
                  </label>
                </Field>
              </div>
              <button
                type="button"
                onClick={save}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              >
                {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                Save banner
              </button>
              {saveError ? <p className="text-sm text-red-600">{saveError}</p> : null}
            </div>
          </div>
        </div>
      ) : null}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      ) : banners.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 px-6 py-12 text-center text-sm text-zinc-500 dark:border-zinc-700">
          No banners yet. Add one to show the carousel on the dashboard home.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {banners.map((b) => (
            <div key={b.id} className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-border dark:bg-card">
              <div className="relative aspect-[16/9] bg-zinc-100 dark:bg-zinc-900">
                {b.imageUrl ? (
                  <img src={getImageUrl(b.imageUrl)} alt="" className="size-full object-cover" />
                ) : null}
                {!b.isActive ? (
                  <span className="absolute left-2 top-2 rounded bg-zinc-900/70 px-2 py-0.5 text-[10px] font-semibold text-white">Hidden</span>
                ) : null}
              </div>
              <div className="p-3">
                <p className="truncate text-sm font-semibold text-zinc-900 dark:text-foreground">{b.title || "Untitled"}</p>
                {b.subtitle ? <p className="mt-0.5 truncate text-xs text-zinc-500">{b.subtitle}</p> : null}
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => openEdit(b)} className="flex-1 rounded-lg border border-zinc-200 py-1.5 text-xs font-semibold dark:border-border">
                    Edit
                  </button>
                  <button type="button" onClick={() => remove(b.id)} className="rounded-lg border border-red-200 px-2 py-1.5 text-red-600 dark:border-red-900/50">
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

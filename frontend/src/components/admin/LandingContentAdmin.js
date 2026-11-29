"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ImageIcon, Loader2, Save, X } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getImageUrl } from "@/lib/imageUrl";
import { Toast, useToast } from "@/components/Toast";
import LandingFaqsAdmin from "@/components/admin/LandingFaqsAdmin";
import LandingChatRepliesAdmin from "@/components/admin/LandingChatRepliesAdmin";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

function parseSegmentFeatures(segment) {
  if (!segment) return [];
  return String(segment).split(/[·,|]/).map((s) => s.trim()).filter(Boolean);
}

function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold tracking-wide text-zinc-500 uppercase">{label}</span>
      {hint && <p className="mt-0.5 text-xs text-zinc-400">{hint}</p>}
      <div className="mt-1">{children}</div>
    </label>
  );
}

const inputCls =
  "w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 dark:border-border dark:bg-zinc-900/80 dark:text-foreground";

const LANDING_MAX_UPLOAD_MB = 25;
const LANDING_MAX_UPLOAD_BYTES = LANDING_MAX_UPLOAD_MB * 1024 * 1024;
const LANDING_UPLOAD_TIMEOUT_MS = 90_000;

function ImageSlotUploader({ token, slot, label, currentUrl, onUploaded }) {
  const [preview, setPreview] = useState(currentUrl || "");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef();

  useEffect(() => {
    setPreview(currentUrl || "");
  }, [currentUrl]);

  const handleFile = async (file) => {
    if (!file || !token) return;

    if (!file.type?.startsWith("image/")) {
      setError("Only image files are allowed (JPG, PNG, WebP, etc.)");
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    if (file.size > LANDING_MAX_UPLOAD_BYTES) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      setError(`Image is ${sizeMb} MB. Max allowed is ${LANDING_MAX_UPLOAD_MB} MB — compress/resize and try again.`);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    setError("");
    setUploading(true);
    const form = new FormData();
    form.append("file", file);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LANDING_UPLOAD_TIMEOUT_MS);

    try {
      const res = await fetch(`${API_URL}/api/admin/upload/landing/${slot}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
        signal: controller.signal,
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        setError(data?.error || "Upload failed");
        return;
      }
      setPreview(data.url);
      onUploaded?.(data.url, data.content);
    } catch (err) {
      if (err?.name === "AbortError") {
        setError("Upload timed out. Try a smaller image (under 5 MB works best).");
      } else {
        setError("Network error — check connection and try again.");
      }
    } finally {
      clearTimeout(timer);
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div>
      <div
        onClick={() => !uploading && inputRef.current?.click()}
        className={`relative flex min-h-[120px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 bg-zinc-50 p-4 hover:border-primary hover:bg-primary/5 ${
          uploading ? "pointer-events-none" : ""
        }`}
      >
        {preview ? (
          <img src={getImageUrl(preview)} alt={label} className="max-h-28 max-w-full rounded-lg object-contain" />
        ) : (
          <div className="flex flex-col items-center gap-2 text-zinc-400">
            <ImageIcon className="size-7" />
            <p className="text-sm font-medium">{label}</p>
            <p className="text-[11px] text-zinc-400">Max {LANDING_MAX_UPLOAD_MB} MB</p>
          </div>
        )}

        {preview && !uploading && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPreview("");
              setError("");
            }}
            className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-full bg-white text-zinc-400 shadow hover:text-red-500"
          >
            <X className="size-3.5" />
          </button>
        )}

        {uploading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-xl bg-white/85 backdrop-blur-[1px]">
            <Loader2 className="size-7 animate-spin text-primary" />
            <p className="text-sm font-medium text-zinc-700">Uploading…</p>
          </div>
        )}

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          disabled={uploading}
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section className="rounded-xl border border-zinc-200 bg-card p-6 shadow-sm">
      <h3 className="mb-4 text-base font-bold text-zinc-900">{title}</h3>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export default function LandingContentAdmin({ token }) {
  const { toast, showToast, clearToast } = useToast();
  const [content, setContent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/landing-content`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await safeJson(res, {});
      if (!res.ok) throw new Error(d.error || "Failed to load");
      setContent(d.content);
    } catch (e) {
      showToast("error", e.message || "Failed to load landing content");
    } finally {
      setLoading(false);
    }
  }, [token, showToast]);

  useEffect(() => {
    load();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per token
  }, [token]);

  const set = (path, value) => {
    setContent((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      let ref = next;
      const keys = path.split(".");
      for (let i = 0; i < keys.length - 1; i++) {
        const k = keys[i];
        if (Array.isArray(ref[k])) ref[k] = [...ref[k]];
        ref = ref[k];
      }
      ref[keys[keys.length - 1]] = value;
      return next;
    });
  };

  const save = async () => {
    if (!content) return;
    setSaving(true);
    try {
      const payload = JSON.parse(JSON.stringify(content));
      if (Array.isArray(payload.stats)) {
        payload.stats = payload.stats.map((stat, i) => ({
          ...stat,
          end: Number(stat.end ?? content.stats?.[i]?.end ?? 0) || 0,
        }));
      }
      const res = await fetch(`${API_URL}/api/admin/landing-content`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ content: payload }),
      });
      const d = await safeJson(res, {});
      if (!res.ok) throw new Error(d.error || "Save failed");
      setContent(d.content);
      showToast("success", "Landing page saved");
    } catch (e) {
      showToast("error", e.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const onImageUploaded = (_url, fullContent) => {
    if (fullContent) setContent(fullContent);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="size-8 animate-spin text-zinc-400" />
      </div>
    );
  }

  if (!content) return null;

  return (
    <div className="space-y-8">
      <Toast msg={toast} onClear={clearToast} />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-zinc-900">Landing page content</h2>
          <p className="text-sm text-zinc-500">Edit homepage text and images. FAQs are managed below.</p>
        </div>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          {saving ? "Saving…" : "Save landing page"}
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Hero">
          <Field label="Eyebrow">
            <input className={inputCls} value={content.hero?.eyebrow || ""} onChange={(e) => set("hero.eyebrow", e.target.value)} />
          </Field>
          <Field label="Headline">
            <input className={inputCls} value={content.hero?.headline || ""} onChange={(e) => set("hero.headline", e.target.value)} />
          </Field>
          <Field label="Subheadline">
            <textarea className={inputCls} rows={3} value={content.hero?.subheadline || ""} onChange={(e) => set("hero.subheadline", e.target.value)} />
          </Field>
          <Field label="Brand word (optional watermark)" hint="Leave blank to use app name">
            <input className={inputCls} value={content.hero?.brandWord || ""} onChange={(e) => set("hero.brandWord", e.target.value)} />
          </Field>
          <Field label="Hero background image">
            <ImageSlotUploader token={token} slot="hero_bg" label="Upload hero background" currentUrl={content.hero?.bgImageUrl} onUploaded={onImageUploaded} />
          </Field>
          <Field label="Phone mockup image">
            <ImageSlotUploader token={token} slot="hero_phone" label="Upload phone image" currentUrl={content.hero?.phoneImageUrl} onUploaded={onImageUploaded} />
          </Field>
        </Section>

        <Section title="Mission banner">
          <Field label="Eyebrow">
            <input className={inputCls} value={content.mission?.eyebrow || ""} onChange={(e) => set("mission.eyebrow", e.target.value)} />
          </Field>
          <Field label="Title">
            <input className={inputCls} value={content.mission?.title || ""} onChange={(e) => set("mission.title", e.target.value)} />
          </Field>
          <Field label="Paragraph 1">
            <textarea className={inputCls} rows={3} value={content.mission?.body1 || ""} onChange={(e) => set("mission.body1", e.target.value)} />
          </Field>
          <Field label="Paragraph 2">
            <textarea className={inputCls} rows={3} value={content.mission?.body2 || ""} onChange={(e) => set("mission.body2", e.target.value)} />
          </Field>
          <Field label="Background image">
            <ImageSlotUploader token={token} slot="mission" label="Upload mission image" currentUrl={content.mission?.imageUrl} onUploaded={onImageUploaded} />
          </Field>
        </Section>

        <Section title="Stats">
          {(content.stats || []).slice(0, 3).map((stat, i) => (
            <div key={i} className="grid grid-cols-3 gap-2">
              <Field label={`Stat ${i + 1} number`}>
                <input
                  type="number"
                  min={0}
                  className={inputCls}
                  value={stat.end ?? ""}
                  onChange={(e) => {
                    const raw = e.target.value;
                    set(`stats.${i}.end`, raw === "" ? "" : Number(raw));
                  }}
                />
              </Field>
              <Field label="Suffix">
                <input className={inputCls} value={stat.suffix || ""} onChange={(e) => set(`stats.${i}.suffix`, e.target.value)} />
              </Field>
              <Field label="Label">
                <input className={inputCls} value={stat.label || ""} onChange={(e) => set(`stats.${i}.label`, e.target.value)} />
              </Field>
            </div>
          ))}
        </Section>

        <Section title="Services">
          <Field label="Section title">
            <input className={inputCls} value={content.services?.title || ""} onChange={(e) => set("services.title", e.target.value)} />
          </Field>
          <Field label="Subtitle">
            <textarea className={inputCls} rows={2} value={content.services?.subtitle || ""} onChange={(e) => set("services.subtitle", e.target.value)} />
          </Field>
          {(content.services?.items || []).map((item, i) => (
            <div key={i} className="rounded-lg border border-zinc-100 p-3 space-y-2">
              <p className="text-xs font-semibold text-zinc-500">Service {i + 1}</p>
              <input className={inputCls} placeholder="Title" value={item.title || ""} onChange={(e) => set(`services.items.${i}.title`, e.target.value)} />
              <textarea className={inputCls} rows={2} placeholder="Description" value={item.description || ""} onChange={(e) => set(`services.items.${i}.description`, e.target.value)} />
            </div>
          ))}
        </Section>

        <Section title="Features">
          <Field label="Title">
            <input className={inputCls} value={content.features?.title || ""} onChange={(e) => set("features.title", e.target.value)} />
          </Field>
          <Field label="Subtitle">
            <textarea className={inputCls} rows={2} value={content.features?.subtitle || ""} onChange={(e) => set("features.subtitle", e.target.value)} />
          </Field>
          {(content.features?.bullets || []).map((b, i) => (
            <Field key={i} label={`Bullet ${i + 1}`}>
              <input className={inputCls} value={b} onChange={(e) => set(`features.bullets.${i}`, e.target.value)} />
            </Field>
          ))}
        </Section>

        <Section title="Featured markets">
          <Field label="Section title">
            <input className={inputCls} value={content.markets?.title || ""} onChange={(e) => set("markets.title", e.target.value)} />
          </Field>
          <Field label="Subtitle (optional)">
            <textarea className={inputCls} rows={2} value={content.markets?.subtitle || ""} onChange={(e) => set("markets.subtitle", e.target.value)} />
          </Field>
          {(content.markets?.items || []).slice(0, 4).map((item, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-zinc-100 p-3">
              <p className="text-xs font-semibold text-zinc-500">Market {i + 1}</p>
              <input className={inputCls} placeholder="Badge name (e.g. NSE)" value={item.name || ""} onChange={(e) => set(`markets.items.${i}.name`, e.target.value)} />
              <Field label="Features (one per line)" hint="Shown as checklist on the amber bar">
                <textarea
                  className={inputCls}
                  rows={3}
                  value={(item.features || parseSegmentFeatures(item.segment)).join("\n")}
                  onChange={(e) =>
                    set(
                      `markets.items.${i}.features`,
                      e.target.value.split("\n").map((s) => s.trim()).filter(Boolean)
                    )
                  }
                />
              </Field>
              <ImageSlotUploader token={token} slot={`market_${i}`} label={`Upload market ${i + 1} illustration`} currentUrl={item.imageUrl} onUploaded={onImageUploaded} />
            </div>
          ))}
        </Section>

        <Section title="Call to action">
          <Field label="Title">
            <input className={inputCls} value={content.cta?.title || ""} onChange={(e) => set("cta.title", e.target.value)} />
          </Field>
          <Field label="Subtitle">
            <textarea className={inputCls} rows={2} value={content.cta?.subtitle || ""} onChange={(e) => set("cta.subtitle", e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Primary button">
              <input className={inputCls} value={content.cta?.primaryLabel || ""} onChange={(e) => set("cta.primaryLabel", e.target.value)} />
            </Field>
            <Field label="Secondary button">
              <input className={inputCls} value={content.cta?.secondaryLabel || ""} onChange={(e) => set("cta.secondaryLabel", e.target.value)} />
            </Field>
          </div>
          {["stat1", "stat2", "stat3"].map((key, i) => (
            <div key={key} className="grid grid-cols-2 gap-2">
              <Field label={`Stat ${i + 1} value`}>
                <input className={inputCls} value={content.cta?.[key]?.value || ""} onChange={(e) => set(`cta.${key}.value`, e.target.value)} />
              </Field>
              <Field label="Label">
                <input className={inputCls} value={content.cta?.[key]?.label || ""} onChange={(e) => set(`cta.${key}.label`, e.target.value)} />
              </Field>
            </div>
          ))}
        </Section>

        <Section title="Testimonials">
          <Field label="Section title">
            <input className={inputCls} value={content.testimonials?.title || ""} onChange={(e) => set("testimonials.title", e.target.value)} />
          </Field>
          {(content.testimonials?.items || []).map((item, i) => (
            <div key={i} className="rounded-lg border border-zinc-100 p-3 space-y-2">
              <p className="text-xs font-semibold text-zinc-500">Testimonial {i + 1}</p>
              <input className={inputCls} placeholder="Name" value={item.name || ""} onChange={(e) => set(`testimonials.items.${i}.name`, e.target.value)} />
              <input className={inputCls} placeholder="Role" value={item.role || ""} onChange={(e) => set(`testimonials.items.${i}.role`, e.target.value)} />
              <textarea className={inputCls} rows={2} placeholder="Quote" value={item.content || ""} onChange={(e) => set(`testimonials.items.${i}.content`, e.target.value)} />
              <Field label="Avatar URL" hint="Paste image URL or upload elsewhere and paste path">
                <input className={inputCls} value={item.avatar || ""} onChange={(e) => set(`testimonials.items.${i}.avatar`, e.target.value)} />
              </Field>
            </div>
          ))}
        </Section>

        <Section title="Footer & FAQ headings">
          <Field label="Footer tagline">
            <input className={inputCls} value={content.footer?.tagline || ""} onChange={(e) => set("footer.tagline", e.target.value)} />
          </Field>
          <Field label="Footer background image">
            <ImageSlotUploader token={token} slot="footer_bg" label="Upload footer background" currentUrl={content.footer?.bgImageUrl} onUploaded={onImageUploaded} />
          </Field>
          <Field label="FAQ title">
            <input className={inputCls} value={content.faq?.title || ""} onChange={(e) => set("faq.title", e.target.value)} />
          </Field>
          <Field label="FAQ subtitle">
            <textarea className={inputCls} rows={2} value={content.faq?.subtitle || ""} onChange={(e) => set("faq.subtitle", e.target.value)} />
          </Field>
        </Section>
      </div>

      <div className="border-t border-zinc-200 pt-8">
        <LandingFaqsAdmin token={token} />
      </div>

      <div className="border-t border-zinc-200 pt-8">
        <LandingChatRepliesAdmin token={token} />
      </div>
    </div>
  );
}

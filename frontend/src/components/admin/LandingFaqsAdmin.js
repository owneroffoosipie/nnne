"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Loader2, Plus, Trash2 } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { Toast, useToast } from "@/components/Toast";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

const inputCls =
  "w-full rounded-lg border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900/80 px-3 py-2.5 text-sm text-zinc-900 dark:text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20";

export default function LandingFaqsAdmin({ token }) {
  const { toast, showToast, clearToast } = useToast();
  const [faqs, setFaqs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [draft, setDraft] = useState({ question: "", answer: "", isActive: true });

  const loadFaqs = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/faqs`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await safeJson(res, {});
      if (!res.ok) throw new Error(d.error || "Failed to load FAQs");
      setFaqs(d.faqs || []);
    } catch (e) {
      showToast("error", e.message || "Failed to load FAQs");
    } finally {
      setLoading(false);
    }
  }, [token, showToast]);

  useEffect(() => {
    loadFaqs();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per token
  }, [token]);

  const createFaq = async () => {
    const question = draft.question.trim();
    const answer = draft.answer.trim();
    if (!question || !answer) {
      showToast("error", "Question and answer are required");
      return;
    }
    setSavingId("new");
    try {
      const res = await fetch(`${API_URL}/api/admin/faqs`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ question, answer, isActive: draft.isActive, sortOrder: faqs.length + 1 }),
      });
      const d = await safeJson(res, {});
      if (!res.ok) throw new Error(d.error || "Failed to create FAQ");
      setDraft({ question: "", answer: "", isActive: true });
      showToast("success", "FAQ added");
      await loadFaqs();
    } catch (e) {
      showToast("error", e.message || "Failed to create FAQ");
    } finally {
      setSavingId(null);
    }
  };

  const updateFaq = async (faq) => {
    setSavingId(faq.id);
    try {
      const res = await fetch(`${API_URL}/api/admin/faqs/${faq.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          question: faq.question,
          answer: faq.answer,
          isActive: !!faq.isActive,
          sortOrder: Number(faq.sortOrder) || 0,
        }),
      });
      const d = await safeJson(res, {});
      if (!res.ok) throw new Error(d.error || "Failed to update FAQ");
      showToast("success", "FAQ saved");
    } catch (e) {
      showToast("error", e.message || "Failed to update FAQ");
    } finally {
      setSavingId(null);
    }
  };

  const deleteFaq = async (id) => {
    if (!confirm("Delete this FAQ?")) return;
    setSavingId(id);
    try {
      const res = await fetch(`${API_URL}/api/admin/faqs/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await safeJson(res, {});
      if (!res.ok) throw new Error(d.error || "Failed to delete FAQ");
      showToast("success", "FAQ deleted");
      await loadFaqs();
    } catch (e) {
      showToast("error", e.message || "Failed to delete FAQ");
    } finally {
      setSavingId(null);
    }
  };

  const moveFaq = async (index, dir) => {
    const next = index + dir;
    if (next < 0 || next >= faqs.length) return;
    const reordered = [...faqs];
    const tmp = reordered[index];
    reordered[index] = reordered[next];
    reordered[next] = tmp;
    setFaqs(reordered);
    try {
      await fetch(`${API_URL}/api/admin/faqs/reorder`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ order: reordered.map((f) => f.id) }),
      });
    } catch {
      showToast("error", "Failed to reorder");
      loadFaqs();
    }
  };

  const patchLocal = (id, key, val) => {
    setFaqs((prev) => prev.map((f) => (f.id === id ? { ...f, [key]: val } : f)));
  };

  return (
    <div className="w-full max-w-3xl space-y-6">
      <Toast msg={toast} onClear={clearToast} />

      <section className="rounded-xl border border-zinc-200 dark:border-border bg-card p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">Landing page FAQs</h2>
          <p className="text-sm text-zinc-500 mt-1">
            Manage questions shown on the public homepage FAQ section. Only active items are visible to visitors.
          </p>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="size-6 animate-spin text-primary" />
          </div>
        ) : (
          <div className="space-y-4">
            {faqs.length === 0 && (
              <p className="text-sm text-zinc-400 text-center py-6">No FAQs yet. Add one below.</p>
            )}
            {faqs.map((faq, idx) => (
              <div key={faq.id} className="rounded-lg border border-zinc-200 dark:border-border p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!!faq.isActive}
                      onChange={(e) => patchLocal(faq.id, "isActive", e.target.checked ? 1 : 0)}
                      className="rounded border-zinc-300 text-primary"
                    />
                    Active on landing page
                  </label>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => moveFaq(idx, -1)} disabled={idx === 0} className="p-1.5 rounded text-zinc-400 hover:bg-zinc-100 disabled:opacity-30">
                      <ChevronUp className="size-4" />
                    </button>
                    <button type="button" onClick={() => moveFaq(idx, 1)} disabled={idx === faqs.length - 1} className="p-1.5 rounded text-zinc-400 hover:bg-zinc-100 disabled:opacity-30">
                      <ChevronDown className="size-4" />
                    </button>
                    <button type="button" onClick={() => deleteFaq(faq.id)} className="p-1.5 rounded text-red-500 hover:bg-red-50">
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
                <Field label="Question">
                  <input className={inputCls} value={faq.question} onChange={(e) => patchLocal(faq.id, "question", e.target.value)} />
                </Field>
                <Field label="Answer">
                  <textarea
                    className={`${inputCls} min-h-[88px] resize-y`}
                    value={faq.answer}
                    onChange={(e) => patchLocal(faq.id, "answer", e.target.value)}
                  />
                </Field>
                <button
                  type="button"
                  onClick={() => updateFaq(faq)}
                  disabled={savingId === faq.id}
                  className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
                >
                  {savingId === faq.id ? <Loader2 className="size-4 animate-spin" /> : null}
                  Save FAQ
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-dashed border-zinc-300 dark:border-border bg-card p-6 shadow-sm space-y-4">
        <h3 className="text-sm font-bold text-zinc-900 dark:text-foreground">Add new FAQ</h3>
        <Field label="Question">
          <input className={inputCls} value={draft.question} onChange={(e) => setDraft((p) => ({ ...p, question: e.target.value }))} placeholder="What markets can I trade?" />
        </Field>
        <Field label="Answer">
          <textarea
            className={`${inputCls} min-h-[100px] resize-y`}
            value={draft.answer}
            onChange={(e) => setDraft((p) => ({ ...p, answer: e.target.value }))}
            placeholder="Full answer shown when the user expands the question…"
          />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={draft.isActive} onChange={(e) => setDraft((p) => ({ ...p, isActive: e.target.checked }))} />
          Active on landing page
        </label>
        <button
          type="button"
          onClick={createFaq}
          disabled={savingId === "new"}
          className="flex items-center gap-2 rounded-lg border border-primary bg-primary/5 px-4 py-2.5 text-sm font-semibold text-primary hover:bg-primary/10 disabled:opacity-60"
        >
          {savingId === "new" ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          Add FAQ
        </button>
      </section>
    </div>
  );
}

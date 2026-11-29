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

export default function LandingChatRepliesAdmin({ token }) {
  const { toast, showToast, clearToast } = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [draft, setDraft] = useState({ question: "", answer: "", isActive: true });

  const loadItems = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/landing-chat-replies`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await safeJson(res, {});
      if (!res.ok) throw new Error(d.error || "Failed to load chat replies");
      setItems(d.items || []);
    } catch (e) {
      showToast("error", e.message || "Failed to load chat replies");
    } finally {
      setLoading(false);
    }
  }, [token, showToast]);

  useEffect(() => {
    loadItems();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per token
  }, [token]);

  const createItem = async () => {
    const question = draft.question.trim();
    const answer = draft.answer.trim();
    if (!question || !answer) {
      showToast("error", "Question and answer are required");
      return;
    }
    setSavingId("new");
    try {
      const res = await fetch(`${API_URL}/api/admin/landing-chat-replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          question,
          answer,
          isActive: draft.isActive,
          sortOrder: items.length + 1,
        }),
      });
      const d = await safeJson(res, {});
      if (!res.ok) throw new Error(d.error || "Failed to create reply");
      setDraft({ question: "", answer: "", isActive: true });
      showToast("success", "Chat reply added");
      await loadItems();
    } catch (e) {
      showToast("error", e.message || "Failed to create reply");
    } finally {
      setSavingId(null);
    }
  };

  const updateItem = async (item) => {
    setSavingId(item.id);
    try {
      const res = await fetch(`${API_URL}/api/admin/landing-chat-replies/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          question: item.question,
          answer: item.answer,
          isActive: !!item.isActive,
          sortOrder: Number(item.sortOrder) || 0,
        }),
      });
      const d = await safeJson(res, {});
      if (!res.ok) throw new Error(d.error || "Failed to update reply");
      showToast("success", "Chat reply saved");
    } catch (e) {
      showToast("error", e.message || "Failed to update reply");
    } finally {
      setSavingId(null);
    }
  };

  const deleteItem = async (id) => {
    if (!confirm("Delete this chat reply?")) return;
    setSavingId(id);
    try {
      const res = await fetch(`${API_URL}/api/admin/landing-chat-replies/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await safeJson(res, {});
      if (!res.ok) throw new Error(d.error || "Failed to delete reply");
      showToast("success", "Chat reply deleted");
      await loadItems();
    } catch (e) {
      showToast("error", e.message || "Failed to delete reply");
    } finally {
      setSavingId(null);
    }
  };

  const moveItem = async (index, dir) => {
    const next = index + dir;
    if (next < 0 || next >= items.length) return;
    const reordered = [...items];
    const tmp = reordered[index];
    reordered[index] = reordered[next];
    reordered[next] = tmp;
    setItems(reordered);
    try {
      await fetch(`${API_URL}/api/admin/landing-chat-replies/reorder`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ order: reordered.map((f) => f.id) }),
      });
    } catch {
      showToast("error", "Failed to reorder");
      loadItems();
    }
  };

  const patchLocal = (id, key, val) => {
    setItems((prev) => prev.map((f) => (f.id === id ? { ...f, [key]: val } : f)));
  };

  return (
    <div className="w-full max-w-3xl space-y-6">
      <Toast msg={toast} onClear={clearToast} />

      <section className="rounded-xl border border-zinc-200 bg-card p-6 shadow-sm space-y-4 dark:border-border">
        <div>
          <h2 className="text-base font-bold text-zinc-900 dark:text-foreground">
            Landing help chat (premade Q&amp;A)
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            Questions shown in the floating chat bubble on the homepage. Visitors can browse these first,
            then request a live agent (opens support chat after login).
          </p>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="size-6 animate-spin text-primary" />
          </div>
        ) : (
          <div className="space-y-4">
            {items.length === 0 && (
              <p className="py-6 text-center text-sm text-zinc-400">No chat replies yet. Add one below.</p>
            )}
            {items.map((item, idx) => (
              <div key={item.id} className="space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-border">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      checked={!!item.isActive}
                      onChange={(e) => patchLocal(item.id, "isActive", e.target.checked ? 1 : 0)}
                      className="rounded border-zinc-300 text-primary"
                    />
                    Active in help chat
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveItem(idx, -1)}
                      disabled={idx === 0}
                      className="rounded p-1.5 text-zinc-400 hover:bg-zinc-100 disabled:opacity-30"
                    >
                      <ChevronUp className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveItem(idx, 1)}
                      disabled={idx === items.length - 1}
                      className="rounded p-1.5 text-zinc-400 hover:bg-zinc-100 disabled:opacity-30"
                    >
                      <ChevronDown className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteItem(item.id)}
                      className="rounded p-1.5 text-red-500 hover:bg-red-50"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
                <Field label="Question">
                  <input
                    className={inputCls}
                    value={item.question}
                    onChange={(e) => patchLocal(item.id, "question", e.target.value)}
                  />
                </Field>
                <Field label="Answer">
                  <textarea
                    className={`${inputCls} min-h-[88px] resize-y`}
                    value={item.answer}
                    onChange={(e) => patchLocal(item.id, "answer", e.target.value)}
                  />
                </Field>
                <button
                  type="button"
                  onClick={() => updateItem(item)}
                  disabled={savingId === item.id}
                  className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
                >
                  {savingId === item.id ? <Loader2 className="size-4 animate-spin" /> : null}
                  Save reply
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4 rounded-xl border border-dashed border-zinc-300 bg-card p-6 shadow-sm dark:border-border">
        <h3 className="text-sm font-bold text-zinc-900 dark:text-foreground">Add new chat reply</h3>
        <Field label="Question">
          <input
            className={inputCls}
            value={draft.question}
            onChange={(e) => setDraft((p) => ({ ...p, question: e.target.value }))}
            placeholder="How do I open an account?"
          />
        </Field>
        <Field label="Answer">
          <textarea
            className={`${inputCls} min-h-[100px] resize-y`}
            value={draft.answer}
            onChange={(e) => setDraft((p) => ({ ...p, answer: e.target.value }))}
            placeholder="Short answer shown in the help chat popup…"
          />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={draft.isActive}
            onChange={(e) => setDraft((p) => ({ ...p, isActive: e.target.checked }))}
          />
          Active in help chat
        </label>
        <button
          type="button"
          onClick={createItem}
          disabled={savingId === "new"}
          className="flex items-center gap-2 rounded-lg border border-primary bg-primary/5 px-4 py-2.5 text-sm font-semibold text-primary hover:bg-primary/10 disabled:opacity-60"
        >
          {savingId === "new" ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          Add reply
        </button>
      </section>
    </div>
  );
}

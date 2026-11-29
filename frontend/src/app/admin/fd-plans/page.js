"use client";

import { useEffect, useState, useRef } from "react";
import {
  Plus,
  X,
  Loader2,
  ChevronUp,
  ChevronDown,
  Pencil,
  Trash2,
  ToggleLeft,
  ToggleRight,
  Upload,
  ImageIcon,
} from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getImageUrl } from "@/lib/imageUrl";

const API_BASE = "";
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num) ? "—" : "₹" + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const FREQ_LABELS = { daily: "Daily", weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" };

function ImageUploader({ value, onChange }) {
  const [preview, setPreview] = useState(value || "");
  const inputRef = useRef();
  const pick = (file) => {
    if (!file) return;
    setPreview(URL.createObjectURL(file));
    onChange(file);
  };
  return (
    <div className="flex items-center gap-3">
      <div
        onClick={() => inputRef.current?.click()}
        className="flex size-16 shrink-0 cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 bg-zinc-50 hover:border-primary hover:bg-primary/5 overflow-hidden"
      >
        {preview ? (
          <img src={preview.startsWith("blob:") ? preview : getImageUrl(preview)} alt="Plan" className="size-full object-cover" />
        ) : (
          <ImageIcon className="size-6 text-zinc-300" />
        )}
      </div>
      <div className="flex flex-col gap-1">
        <button type="button" onClick={() => inputRef.current?.click()} className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50">
          <Upload className="size-3.5" /> Upload
        </button>
        {preview && (
          <button type="button" onClick={() => { setPreview(""); onChange(null); }} className="text-xs text-red-500 hover:underline text-left">Remove</button>
        )}
      </div>
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}

function PlanModal({ onClose, onSaved, plan }) {
  const isEdit = !!plan;
  const [name, setName] = useState(plan?.name || "");
  const [minInvestment, setMinInvestment] = useState(plan?.minInvestment ?? "");
  const [maxInvestment, setMaxInvestment] = useState(plan?.maxInvestment ?? "");
  const [returnPercentage, setReturnPercentage] = useState(plan?.returnPercentage ?? "");
  const [returnFrequency, setReturnFrequency] = useState(plan?.returnFrequency || "monthly");
  const [imageFile, setImageFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setName(plan?.name || "");
    setMinInvestment(plan?.minInvestment ?? "");
    setMaxInvestment(plan?.maxInvestment ?? "");
    setReturnPercentage(plan?.returnPercentage ?? "");
    setReturnFrequency(plan?.returnFrequency || "monthly");
    setImageFile(null);
  }, [plan?.id]);

  const handleSave = async () => {
    const nameVal = String(name || "").trim();
    const minVal = Number(minInvestment);
    const maxVal = Number(maxInvestment);
    const pctVal = Number(returnPercentage);
    if (!nameVal) {
      setError("Name is required");
      return;
    }
    if (!Number.isFinite(minVal) || minVal < 0) {
      setError("Enter valid minimum investment");
      return;
    }
    if (!Number.isFinite(maxVal) || maxVal < minVal) {
      setError("Maximum must be ≥ minimum");
      return;
    }
    if (!Number.isFinite(pctVal) || pctVal < 0) {
      setError("Enter valid return %");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const url = isEdit ? `${API_BASE}/api/admin/fd-plans/${plan.id}` : `${API_BASE}/api/admin/fd-plans`;
      const method = isEdit ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({
          name: nameVal,
          minInvestment: minVal,
          maxInvestment: maxVal,
          returnPercentage: pctVal,
          returnFrequency: returnFrequency,
        }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) {
        setError(data.error || "Save failed");
        return;
      }
      let savedPlan = data.plan;
      if (imageFile && savedPlan?.id) {
        const form = new FormData();
        form.append("image", imageFile);
        const uploadRes = await fetch(`${API_BASE}/api/admin/fd-plans/${savedPlan.id}/image`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token()}` },
          body: form,
        });
        const uploadData = await safeJson(uploadRes, {});
        if (uploadRes.ok && uploadData.plan) savedPlan = uploadData.plan;
      }
      onSaved(savedPlan, isEdit);
    } catch {
      setError("Network error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-100 px-6 py-4">
          <h2 className="text-base font-bold text-zinc-900">{isEdit ? "Edit algo bot" : "Create algo bot"}</h2>
          <button onClick={onClose} className="flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600">
            <X className="size-5" />
          </button>
        </div>
        <div className="px-6 py-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</div>
          )}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Plan image</label>
            <ImageUploader value={plan?.imageUrl} onChange={setImageFile} />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Name <span className="text-red-500">*</span></label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Momentum Bot"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Min investment (₹) <span className="text-red-500">*</span></label>
              <input
                type="number"
                min="0"
                step="1"
                value={minInvestment}
                onChange={(e) => setMinInvestment(e.target.value)}
                placeholder="1000"
                className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Max investment (₹) <span className="text-red-500">*</span></label>
              <input
                type="number"
                min="0"
                step="1"
                value={maxInvestment}
                onChange={(e) => setMaxInvestment(e.target.value)}
                placeholder="500000"
                className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Return % (per period) <span className="text-red-500">*</span></label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={returnPercentage}
              onChange={(e) => setReturnPercentage(e.target.value)}
              placeholder="e.g. 2.8"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-500 uppercase tracking-wide">Return frequency <span className="text-red-500">*</span></label>
            <select
              value={returnFrequency}
              onChange={(e) => setReturnFrequency(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </select>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 border-t border-zinc-100 px-6 py-4">
          <button onClick={onClose} className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-50">
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {saving ? "Saving…" : isEdit ? "Update" : "Create"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ToggleBtn({ active, onClick, loading }) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      title={active ? "Deactivate" : "Activate"}
      className={`relative flex items-center gap-2 rounded-full px-2 py-1 text-xs font-semibold transition-colors ${
        active ? "bg-emerald-100 text-emerald-700" : "bg-zinc-100 text-zinc-500"
      } ${loading ? "opacity-50 pointer-events-none" : ""}`}
    >
      {active ? <ToggleRight className="size-5 text-emerald-600" /> : <ToggleLeft className="size-5 text-zinc-400" />}
      {active ? "Active" : "Inactive"}
    </button>
  );
}

export default function FdPlansPage() {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editPlan, setEditPlan] = useState(null);
  const [toggling, setToggling] = useState({});
  const [deleting, setDeleting] = useState({});
  const [reordering, setReordering] = useState(false);

  const fetchPlans = () => {
    setLoading(true);
    fetch(`${API_BASE}/api/admin/fd-plans`, { headers: { Authorization: `Bearer ${token()}` } })
      .then((r) => safeJson(r, { plans: [] }))
      .then((d) => setPlans(d.plans || []))
      .catch(() => setPlans([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchPlans();
  }, []);

  const handleSaved = (plan, isEdit) => {
    if (!plan) return;
    setPlans((prev) => (isEdit ? prev.map((p) => (p.id === plan.id ? plan : p)) : [plan, ...prev]));
    setShowModal(false);
    setEditPlan(null);
  };

  const handleToggle = async (p) => {
    setToggling((prev) => ({ ...prev, [p.id]: true }));
    try {
      const res = await fetch(`${API_BASE}/api/admin/fd-plans/${p.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ isActive: !p.isActive }),
      });
      const data = await safeJson(res, {});
      if (res.ok) setPlans((prev) => prev.map((x) => (x.id === p.id ? { ...x, isActive: data.plan.isActive } : x)));
    } catch {}
    setToggling((prev) => ({ ...prev, [p.id]: false }));
  };

  const handleDelete = async (p) => {
    if (!window.confirm(`Delete plan "${p.name}"?`)) return;
    setDeleting((prev) => ({ ...prev, [p.id]: true }));
    try {
      const res = await fetch(`${API_BASE}/api/admin/fd-plans/${p.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token()}` },
      });
      if (res.ok) setPlans((prev) => prev.filter((x) => x.id !== p.id));
    } catch {}
    setDeleting((prev) => ({ ...prev, [p.id]: false }));
  };

  const movePlan = async (index, direction) => {
    if (direction === "up" && index === 0) return;
    if (direction === "down" && index === plans.length - 1) return;
    const newOrder = [...plans];
    const swapIndex = direction === "up" ? index - 1 : index + 1;
    [newOrder[index], newOrder[swapIndex]] = [newOrder[swapIndex], newOrder[index]];
    const orderIds = newOrder.map((x) => x.id);
    setReordering(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/fd-plans/reorder`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ order: orderIds }),
      });
      const data = await safeJson(res, {});
      if (res.ok) setPlans(data.plans || newOrder);
    } catch {}
    setReordering(false);
  };

  return (
    <div>
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">Algo Trading Plans</h1>
          <p className="text-sm text-zinc-500 mt-0.5">Create and manage algo bot strategies. Order determines display sequence.</p>
        </div>
        <button
          onClick={() => {
            setEditPlan(null);
            setShowModal(true);
          }}
          className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
        >
          <Plus className="size-4" />
          Create plan
        </button>
      </div>

      <div className="rounded-xl bg-card border border-zinc-200 dark:border-border shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : plans.length === 0 ? (
          <div className="py-16 text-center text-zinc-500">
            <p>No algo bots yet</p>
            <button
              onClick={() => setShowModal(true)}
              className="mt-3 text-sm font-medium text-primary hover:underline"
            >
              Create first plan
            </button>
          </div>
        ) : (
          <>
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/80">
                  <th className="w-12 px-3 py-3 font-semibold text-zinc-700">#</th>
                  <th className="w-10 px-3 py-3"></th>
                  <th className="w-14 px-3 py-3 font-semibold text-zinc-700">Image</th>
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">Name</th>
                  <th className="text-right px-4 py-3 font-semibold text-zinc-700">Min</th>
                  <th className="text-right px-4 py-3 font-semibold text-zinc-700">Max</th>
                  <th className="text-right px-4 py-3 font-semibold text-zinc-700">Return</th>
                  <th className="text-left px-4 py-3 font-semibold text-zinc-700">Frequency</th>
                  <th className="text-center px-4 py-3 font-semibold text-zinc-700">Status</th>
                  <th className="text-right px-4 py-3 font-semibold text-zinc-700">Actions</th>
                </tr>
              </thead>
              <tbody>
                {plans.map((p, i) => (
                  <tr key={p.id} className="border-b border-zinc-100 hover:bg-zinc-50/50">
                    <td className="px-3 py-3 font-medium text-zinc-500">{i + 1}</td>
                    <td className="px-2 py-3">
                      <div className="flex flex-col gap-0.5">
                        <button
                          onClick={() => movePlan(i, "up")}
                          disabled={reordering || i === 0}
                          className="p-1 rounded hover:bg-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <ChevronUp className="size-4 text-zinc-500" />
                        </button>
                        <button
                          onClick={() => movePlan(i, "down")}
                          disabled={reordering || i === plans.length - 1}
                          className="p-1 rounded hover:bg-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <ChevronDown className="size-4 text-zinc-500" />
                        </button>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      {p.imageUrl ? (
                        <img src={getImageUrl(p.imageUrl)} alt={p.name} className="size-12 rounded-lg object-cover border border-zinc-200" />
                      ) : (
                        <div className="size-12 rounded-lg bg-zinc-100 flex items-center justify-center">
                          <ImageIcon className="size-5 text-zinc-300" />
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-medium text-zinc-900">{p.name}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmt(p.minInvestment)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmt(p.maxInvestment)}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-emerald-700">{Number(p.returnPercentage || 0).toFixed(2)}%</td>
                    <td className="px-4 py-3 text-zinc-600">{FREQ_LABELS[p.returnFrequency] || p.returnFrequency}</td>
                    <td className="px-4 py-3 text-center">
                      <ToggleBtn active={p.isActive} onClick={() => handleToggle(p)} loading={toggling[p.id]} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => {
                            setEditPlan(p);
                            setShowModal(true);
                          }}
                          className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700"
                          title="Edit"
                        >
                          <Pencil className="size-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(p)}
                          disabled={deleting[p.id]}
                          className="p-2 rounded-lg text-red-500 hover:bg-red-50 disabled:opacity-50"
                          title="Delete"
                        >
                          {deleting[p.id] ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="md:hidden divide-y divide-zinc-100">
            {plans.map((p, i) => (
              <div key={p.id} className="p-4 space-y-3">
                <div className="flex items-start gap-3">
                  {p.imageUrl ? (
                    <img src={getImageUrl(p.imageUrl)} alt={p.name} className="size-14 rounded-lg object-cover border border-zinc-200 shrink-0" />
                  ) : (
                    <div className="size-14 rounded-lg bg-zinc-100 flex items-center justify-center shrink-0">
                      <ImageIcon className="size-5 text-zinc-300" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-zinc-900">{p.name}</p>
                    <p className="text-xs text-zinc-500">#{i + 1} · {FREQ_LABELS[p.returnFrequency]}</p>
                    <p className="text-sm font-semibold text-emerald-700 mt-1">{Number(p.returnPercentage || 0).toFixed(2)}% return</p>
                  </div>
                  <ToggleBtn active={p.isActive} onClick={() => handleToggle(p)} loading={toggling[p.id]} />
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-zinc-50 px-2.5 py-2"><p className="text-zinc-500">Min</p><p className="font-medium">{fmt(p.minInvestment)}</p></div>
                  <div className="rounded-lg bg-zinc-50 px-2.5 py-2"><p className="text-zinc-500">Max</p><p className="font-medium">{fmt(p.maxInvestment)}</p></div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => movePlan(i, "up")} disabled={reordering || i === 0} className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs disabled:opacity-40">Move up</button>
                  <button onClick={() => movePlan(i, "down")} disabled={reordering || i === plans.length - 1} className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs disabled:opacity-40">Move down</button>
                  <button onClick={() => { setEditPlan(p); setShowModal(true); }} className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium">Edit</button>
                  <button onClick={() => handleDelete(p)} disabled={deleting[p.id]} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 disabled:opacity-50">Delete</button>
                </div>
              </div>
            ))}
          </div>
          </>
        )}
      </div>

      {showModal && (
        <PlanModal
          plan={editPlan}
          onClose={() => {
            setShowModal(false);
            setEditPlan(null);
          }}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
}

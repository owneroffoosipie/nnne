"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, XCircle, X } from "lucide-react";

export function Toast({ msg, onClear }) {
  useEffect(() => {
    if (!msg?.text) return;
    const t = setTimeout(onClear, 4000);
    return () => clearTimeout(t);
  }, [msg, onClear]);

  if (!msg?.text) return null;

  const ok = msg.type === "success";
  return (
    <div
      role="status"
      className={`fixed bottom-6 right-6 z-[200] flex max-w-sm items-start gap-2.5 rounded-xl px-4 py-3 text-sm font-medium shadow-xl ring-1 ${
        ok
          ? "bg-emerald-600 text-white ring-emerald-500/30"
          : "bg-red-600 text-white ring-red-500/30"
      }`}
    >
      {ok ? <CheckCircle2 className="size-4 shrink-0 mt-0.5" /> : <XCircle className="size-4 shrink-0 mt-0.5" />}
      <span className="flex-1 leading-snug">{msg.text}</span>
      <button
        type="button"
        onClick={onClear}
        className="shrink-0 rounded p-0.5 opacity-80 hover:opacity-100"
        aria-label="Dismiss"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

export function useToast() {
  const [toast, setToast] = useState({ type: "", text: "" });

  const showToast = useCallback((type, text) => setToast({ type, text }), []);
  const clearToast = useCallback(() => setToast({ type: "", text: "" }), []);

  return { toast, showToast, clearToast };
}

"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/**
 * Shows a client ID (e.g. TB…) with a one-click copy button.
 */
export default function ClientIdBadge({
  clientId,
  className = "",
  textClassName = "font-mono text-[11px] font-semibold tracking-wide text-primary",
  stopPropagation = true,
  label = null,
}) {
  const [copied, setCopied] = useState(false);
  const value = clientId != null ? String(clientId).trim() : "";
  if (!value) return null;

  const copy = async (e) => {
    if (stopPropagation) {
      e?.preventDefault?.();
      e?.stopPropagation?.();
    }
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <span className={`inline-flex items-center gap-1 max-w-full ${className}`}>
      {label ? <span className="text-xs text-zinc-500 shrink-0">{label}</span> : null}
      <span className={`${textClassName} truncate`}>{value}</span>
      <button
        type="button"
        onClick={copy}
        title={copied ? "Copied" : "Copy client ID"}
        aria-label={copied ? "Copied" : "Copy client ID"}
        className="inline-flex shrink-0 items-center justify-center rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 transition-colors"
      >
        {copied ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
      </button>
    </span>
  );
}

"use client";

import { Delete } from "lucide-react";
import { useRef } from "react";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"];

/**
 * On-screen 4-digit PIN pad — no system keyboard.
 * Calls onComplete once when the 4th digit is entered.
 */
export default function PinPad({
  value = "",
  onChange,
  onComplete,
  maxLength = 4,
  disabled = false,
  error = "",
  title = "Enter MPIN",
  subtitle = "",
}) {
  const lastCompleteRef = useRef("");
  const digits = String(value || "").replace(/\D/g, "").slice(0, maxLength);

  const push = (key) => {
    if (disabled) return;
    if (key === "del") {
      lastCompleteRef.current = "";
      onChange?.(digits.slice(0, -1));
      return;
    }
    if (!key || digits.length >= maxLength) return;
    const next = digits + key;
    onChange?.(next);
    if (next.length >= maxLength && onComplete && lastCompleteRef.current !== next) {
      lastCompleteRef.current = next;
      onComplete(next);
    }
  };

  return (
    <div className="mx-auto w-full max-w-xs select-none">
      {(title || subtitle) && (
        <div className="mb-6 text-center">
          {title ? <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">{title}</h2> : null}
          {subtitle ? <p className="mt-1 text-sm text-zinc-500 dark:text-muted-foreground">{subtitle}</p> : null}
        </div>
      )}

      <div className="mb-2 flex items-center justify-center gap-3" aria-label={`${digits.length} of ${maxLength} digits entered`}>
        {Array.from({ length: maxLength }).map((_, i) => (
          <span
            key={i}
            className={`size-3.5 rounded-full border-2 transition-colors ${
              i < digits.length
                ? "border-primary bg-primary"
                : "border-zinc-300 bg-transparent dark:border-zinc-600"
            } ${error ? "border-red-500" : ""}`}
          />
        ))}
      </div>

      <p className={`mb-6 min-h-[1.25rem] text-center text-sm ${error ? "text-red-500" : disabled ? "text-zinc-400" : "text-transparent"}`}>
        {error || (disabled ? "Please wait…" : ".")}
      </p>

      <div className="grid grid-cols-3 gap-3">
        {KEYS.map((key, idx) => {
          if (key === "") {
            return <div key={`empty-${idx}`} className="h-14" aria-hidden />;
          }
          if (key === "del") {
            return (
              <button
                key="del"
                type="button"
                disabled={disabled || !digits.length}
                onClick={() => push("del")}
                className="flex h-14 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-700 transition active:scale-95 disabled:opacity-40 dark:bg-zinc-800 dark:text-zinc-200"
                aria-label="Delete"
              >
                <Delete className="size-5" />
              </button>
            );
          }
          return (
            <button
              key={key}
              type="button"
              disabled={disabled || digits.length >= maxLength}
              onClick={() => push(key)}
              className="flex h-14 items-center justify-center rounded-2xl bg-zinc-100 text-xl font-semibold text-zinc-900 transition active:scale-95 disabled:opacity-40 dark:bg-zinc-800 dark:text-foreground"
            >
              {key}
            </button>
          );
        })}
      </div>
    </div>
  );
}

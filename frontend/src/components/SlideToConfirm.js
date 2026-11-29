"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronRight, Loader2 } from "lucide-react";

function playConfirmSound() {
  if (typeof window === "undefined") return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const tone = (freq, start, duration) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      osc.type = "sine";
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.01, start + duration);
      osc.start(start);
      osc.stop(start + duration);
    };
    tone(523.25, 0, 0.12);
    tone(659.25, 0.12, 0.16);
  } catch {
    /* ignore */
  }
}

/**
 * Circular mobile slide-to-confirm.
 * On complete: fills track, shows check in the thumb, plays sound.
 */
export default function SlideToConfirm({
  label = "Slide to confirm",
  loadingLabel = "Processing…",
  successLabel = "Done",
  side = "buy",
  disabled = false,
  loading = false,
  success = false,
  onConfirm,
  className = "",
}) {
  const trackRef = useRef(null);
  const dragging = useRef(false);
  const startX = useRef(0);
  const startOffset = useRef(0);
  const offsetRef = useRef(0);
  const confirmedRef = useRef(false);
  const [offset, setOffset] = useState(0);
  const [maxTravel, setMaxTravel] = useState(0);
  const [confirmed, setConfirmed] = useState(false);

  const thumbSize = 52;
  const pad = 3;

  const measure = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setMaxTravel(Math.max(0, el.clientWidth - thumbSize - pad * 2));
  }, []);

  useEffect(() => {
    measure();
    const el = trackRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  const setThumb = useCallback((value) => {
    offsetRef.current = value;
    setOffset(value);
  }, []);

  useEffect(() => {
    if (success) {
      confirmedRef.current = true;
      setConfirmed(true);
      if (maxTravel > 0) setThumb(maxTravel);
      return;
    }
    if (disabled && !loading && !confirmedRef.current) {
      setThumb(0);
      setConfirmed(false);
      confirmedRef.current = false;
    }
  }, [disabled, loading, success, maxTravel, setThumb]);

  useEffect(() => {
    if (!success && !loading && confirmedRef.current) {
      // Order finished without staying on success — allow reset next open
      const t = window.setTimeout(() => {
        confirmedRef.current = false;
        setConfirmed(false);
        setThumb(0);
      }, 400);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [success, loading, setThumb]);

  const finish = useCallback(() => {
    if (confirmedRef.current) return;
    confirmedRef.current = true;
    setConfirmed(true);
    setThumb(maxTravel);
    playConfirmSound();
    onConfirm?.();
  }, [maxTravel, onConfirm, setThumb]);

  const onPointerDown = (e) => {
    if (disabled || loading || success || confirmed || maxTravel <= 0) return;
    dragging.current = true;
    startX.current = e.clientX;
    startOffset.current = offsetRef.current;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e) => {
    if (!dragging.current) return;
    const delta = e.clientX - startX.current;
    const next = Math.min(maxTravel, Math.max(0, startOffset.current + delta));
    setThumb(next);
  };

  const onPointerUp = () => {
    if (!dragging.current) return;
    dragging.current = false;
    const threshold = maxTravel * 0.82;
    if (offsetRef.current >= threshold) finish();
    else setThumb(0);
  };

  const isBuy = side === "buy";
  const isSuccess = success || confirmed;
  const trackBg = isSuccess
    ? "bg-emerald-500/20 dark:bg-emerald-500/25"
    : isBuy
      ? "bg-buy/20 dark:bg-buy/25 ring-1 ring-buy/25"
      : "bg-sell/20 dark:bg-sell/25 ring-1 ring-sell/25";
  const fillBg = isSuccess ? "bg-emerald-500" : isBuy ? "bg-buy" : "bg-sell";
  const thumbBg = isSuccess
    ? "bg-emerald-500 text-white"
    : isBuy
      ? "bg-buy text-buy-foreground"
      : "bg-sell text-sell-foreground";
  const labelColor = isSuccess
    ? "text-emerald-600 dark:text-emerald-400"
    : isBuy
      ? "text-buy"
      : "text-sell";

  const progress = maxTravel > 0 ? offset / maxTravel : 0;
  /** Highlight ends at the thumb’s trailing edge — never past the circular handle. */
  const fillWidth = pad + offset + thumbSize;

  return (
    <div
      ref={trackRef}
      className={`relative h-14 w-full select-none overflow-hidden rounded-full ${trackBg} ${
        disabled && !isSuccess && !loading ? "opacity-60 saturate-75" : ""
      } ${className}`}
      aria-disabled={disabled || loading || isSuccess}
    >
      <div
        className={`absolute left-0 ${fillBg} rounded-full opacity-35 transition-[width] duration-75 dark:opacity-30 ${
          isSuccess ? "inset-y-0" : "top-[3px] h-[52px]"
        }`}
        style={{ width: isSuccess ? "100%" : `${fillWidth}px` }}
        aria-hidden
      />

      <p
        className={`pointer-events-none absolute inset-0 flex items-center justify-center px-16 text-[13px] font-bold tracking-[-0.01em] transition-opacity ${
          progress > 0.3 || loading || isSuccess ? "opacity-0" : "opacity-100"
        } ${labelColor}`}
      >
        {label}
      </p>

      {(loading || isSuccess) && (
        <p
          className={`pointer-events-none absolute inset-0 flex items-center justify-center gap-2 px-16 text-[13px] font-bold ${labelColor}`}
        >
          {loading && !success ? <Loader2 className="size-4 animate-spin" /> : null}
          {success ? successLabel : loading ? loadingLabel : "Confirmed"}
        </p>
      )}

      <button
        type="button"
        disabled={disabled || loading || isSuccess}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={`absolute top-[3px] z-[1] flex size-[52px] items-center justify-center rounded-full shadow-md ring-1 ring-black/5 transition-[left,background-color] duration-75 touch-none disabled:cursor-default dark:ring-white/10 ${thumbBg}`}
        style={{ left: `${pad + (isSuccess && maxTravel ? maxTravel : offset)}px` }}
        aria-label={label}
      >
        {loading && !success ? (
          <Loader2 className="size-5 animate-spin" />
        ) : isSuccess ? (
          <Check className="size-6" strokeWidth={3} />
        ) : (
          <ChevronRight className="size-5" strokeWidth={2.75} />
        )}
      </button>
    </div>
  );
}

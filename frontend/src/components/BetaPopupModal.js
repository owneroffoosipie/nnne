"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { useAppSettings, useAppSettingsLoaded } from "@/context/AppSettingsContext";
import {
  dismissBetaPopup,
  getBetaPopupContent,
  isBetaPopupDismissed,
  parseBetaPopupEnabled,
} from "@/lib/betaPopup";

export default function BetaPopupModal() {
  const settings = useAppSettings();
  const settingsLoaded = useAppSettingsLoaded();
  const enabled = parseBetaPopupEnabled(settings.beta_popup_enabled);
  const { title, message, version } = useMemo(() => getBetaPopupContent(settings), [settings]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!settingsLoaded) {
      setOpen(false);
      return;
    }
    if (!enabled) {
      setOpen(false);
      return;
    }
    setOpen(!isBetaPopupDismissed(version));
  }, [settingsLoaded, enabled, version]);

  if (!settingsLoaded || !open || !enabled) return null;

  const close = () => {
    dismissBetaPopup(version);
    setOpen(false);
  };

  return (
    <div className="fixed inset-0 z-[210] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
        aria-label="Close beta notice"
        onClick={close}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="beta-popup-title"
        className="relative w-full max-w-md rounded-2xl border border-amber-200 bg-white p-6 shadow-xl dark:border-amber-900/50 dark:bg-card"
      >
        <button
          type="button"
          onClick={close}
          className="absolute right-4 top-4 flex size-8 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800"
          aria-label="Close"
        >
          <X className="size-4" />
        </button>

        <div className="flex size-12 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
          <AlertTriangle className="size-6" />
        </div>

        <h2 id="beta-popup-title" className="mt-4 text-lg font-bold text-zinc-900 dark:text-foreground">
          {title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-muted-foreground whitespace-pre-wrap">
          {message}
        </p>

        <div className="mt-6">
          <button
            type="button"
            onClick={close}
            className="inline-flex w-full items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}

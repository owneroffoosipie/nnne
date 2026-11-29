"use client";

import { useCallback, useEffect, useState } from "react";
import { getChatFloatingEnabled, setChatFloatingEnabled } from "@/lib/chatFloatingPref";

export function useChatFloatingPref() {
  const [enabled, setEnabledState] = useState(false);

  useEffect(() => {
    setEnabledState(getChatFloatingEnabled());
    const onChange = (e) => setEnabledState(!!e.detail);
    window.addEventListener("chat-floating-pref-change", onChange);
    return () => window.removeEventListener("chat-floating-pref-change", onChange);
  }, []);

  const setEnabled = useCallback((value) => {
    setChatFloatingEnabled(!!value);
    setEnabledState(!!value);
  }, []);

  return { enabled, setEnabled };
}

"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { syncBrowserChrome } from "@/lib/browserChrome";

const STORAGE_KEY = "app-theme";

const ThemeContext = createContext({
  theme: "light",
  isDark: false,
  setTheme: () => {},
  toggleTheme: () => {},
});

function isLandingPath(pathname) {
  return pathname === "/" || pathname === "";
}

export function ThemeProvider({ children }) {
  const pathname = usePathname() || "/";
  const [theme, setThemeState] = useState("light");
  const [ready, setReady] = useState(false);

  const applyTheme = useCallback((next, path = pathname) => {
    const root = document.documentElement;
    const preferred = next === "dark" ? "dark" : "light";
    const forceLight = isLandingPath(path);

    if (forceLight) {
      root.setAttribute("data-force-light", "1");
    } else {
      root.removeAttribute("data-force-light");
    }

    const effective = forceLight ? "light" : preferred;

    if (effective === "dark") {
      root.classList.add("dark");
      root.setAttribute("data-theme", "dark");
    } else {
      root.classList.remove("dark");
      root.setAttribute("data-theme", "light");
    }

    syncBrowserChrome(effective);

    try {
      localStorage.setItem(STORAGE_KEY, preferred);
    } catch {}
  }, [pathname]);

  // Read stored theme once — do not re-run when applyTheme identity changes with pathname.
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      const next = stored === "dark" ? "dark" : "light";
      setThemeState(next);
      applyTheme(next);
    } catch {
      applyTheme("light");
    } finally {
      setReady(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only init
  }, []);

  useEffect(() => {
    if (!ready) return;
    applyTheme(theme, pathname);
  }, [pathname, ready, theme, applyTheme]);

  useEffect(() => {
    if (!ready) return;
    const resync = () => {
      if (document.visibilityState && document.visibilityState !== "visible") return;
      applyTheme(theme, window.location.pathname || "/");
    };
    document.addEventListener("visibilitychange", resync);
    window.addEventListener("pageshow", resync);
    return () => {
      document.removeEventListener("visibilitychange", resync);
      window.removeEventListener("pageshow", resync);
    };
  }, [ready, theme, applyTheme]);

  const setTheme = useCallback(
    (next) => {
      const value = next === "dark" ? "dark" : "light";
      setThemeState(value);
      applyTheme(value);
    },
    [applyTheme]
  );

  const toggleTheme = useCallback(() => {
    const root = document.documentElement;
    root.classList.add("theme-switching");
    const next = theme === "dark" ? "light" : "dark";
    applyTheme(next);
    setThemeState(next);
    requestAnimationFrame(() => {
      root.classList.remove("theme-switching");
    });
  }, [theme, applyTheme]);

  return (
    <ThemeContext.Provider value={{ theme, isDark: theme === "dark", setTheme, toggleTheme, ready }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

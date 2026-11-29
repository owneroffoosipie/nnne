"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "@/context/ThemeContext";

/**
 * TradingView advanced chart.
 * Prefer fill=true inside a sized flex parent so height changes don't remount the widget
 * (remounting resets pan/zoom and blocks free sliding).
 */
export default function TradingViewWidget({ symbol, height = 480, fill = false }) {
  const containerRef = useRef(null);
  const { isDark, ready } = useTheme();

  useEffect(() => {
    if (!symbol || !containerRef.current || !ready) return;

    const container = containerRef.current;
    container.innerHTML = "";

    const widget = document.createElement("div");
    widget.className = "tradingview-widget-container__widget";
    widget.style.height = "100%";
    widget.style.width = "100%";

    const script = document.createElement("script");
    script.type = "text/javascript";
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
    script.async = true;
    // Theme is snapshotted at mount — remounting on theme/focus resets pan/zoom and feels like a full refresh.
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol,
      interval: "15",
      timezone: "Etc/UTC",
      theme: isDark ? "dark" : "light",
      style: "1",
      locale: "en",
      allow_symbol_change: false,
      calendar: false,
      support_host: "https://www.tradingview.com",
      hide_top_toolbar: false,
      hide_legend: false,
      save_image: false,
    });

    container.appendChild(widget);
    container.appendChild(script);

    const enableIframePointer = () => {
      container.querySelectorAll("iframe").forEach((iframe) => {
        iframe.style.pointerEvents = "auto";
        iframe.style.touchAction = "none";
        iframe.setAttribute("scrolling", "no");
      });
    };
    const mo = new MutationObserver(enableIframePointer);
    mo.observe(container, { childList: true, subtree: true });
    enableIframePointer();

    return () => {
      mo.disconnect();
      container.innerHTML = "";
    };
    // Intentionally omit height/isDark — remounting kills free pan/zoom and can look like a page refresh
  }, [symbol, ready]);

  return (
    <div
      ref={containerRef}
      className="tradingview-widget-container isolate h-full w-full rounded-xl border border-zinc-200 bg-card dark:border-border"
      style={
        fill
          ? { height: "100%", minHeight: 0, touchAction: "none", overscrollBehavior: "none" }
          : { height, minHeight: height, touchAction: "none", overscrollBehavior: "none" }
      }
    />
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "@/context/ThemeContext";

/**
 * TradingView embed — solid themed background (never transparent by default)
 * so text stays readable in light and dark mode.
 */
export default function TradingViewEmbed({
  scriptSrc,
  config = {},
  className = "",
  style,
  height,
  allowInteraction = true,
  lazy = false,
}) {
  const containerRef = useRef(null);
  const [inView, setInView] = useState(!lazy);
  const { isDark, ready } = useTheme();
  const configKey = useMemo(() => JSON.stringify(config), [config]);
  const theme = ready && isDark ? "dark" : "light";

  useEffect(() => {
    if (!lazy || inView || !containerRef.current) return;
    const node = containerRef.current;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [lazy, inView]);

  useEffect(() => {
    if (!scriptSrc || !containerRef.current || !ready || !inView) return;
    const container = containerRef.current;
    container.innerHTML = "";

    const parsed = JSON.parse(configKey);
    const solid = parsed.isTransparent !== true;

    const widget = document.createElement("div");
    widget.className = "tradingview-widget-container__widget";
    if (height != null) {
      widget.style.height = typeof height === "number" ? `${height}px` : String(height);
      widget.style.width = "100%";
    }

    const script = document.createElement("script");
    script.type = "text/javascript";
    script.src = scriptSrc;
    script.async = true;
    script.innerHTML = JSON.stringify({
      ...parsed,
      colorTheme: theme,
      // Opaque background avoids light text on white / dark text on black clashes
      isTransparent: !solid ? true : false,
    });

    const enableIframeTouch = () => {
      container.querySelectorAll("iframe").forEach((iframe) => {
        iframe.style.pointerEvents = allowInteraction ? "auto" : "none";
        iframe.style.touchAction = allowInteraction ? "auto" : "manipulation";
        iframe.setAttribute("scrolling", "yes");
        iframe.setAttribute("allowtransparency", "true");
      });
    };

    const observer = new MutationObserver(enableIframeTouch);
    observer.observe(container, { childList: true, subtree: true });

    container.appendChild(widget);
    container.appendChild(script);
    enableIframeTouch();

    return () => {
      observer.disconnect();
      container.innerHTML = "";
    };
  }, [scriptSrc, configKey, theme, ready, height, allowInteraction, inView]);

  const hStyle =
    height != null
      ? {
          height: typeof height === "number" ? `${height}px` : height,
          minHeight: typeof height === "number" ? `${height}px` : height,
        }
      : {};

  return (
    <div
      ref={containerRef}
      className={`tradingview-widget-container isolate ${
        theme === "dark" ? "bg-[#131722]" : "bg-white"
      } ${className}`}
      style={{
        ...hStyle,
        ...style,
        pointerEvents: allowInteraction ? "auto" : "none",
        touchAction: allowInteraction ? "auto" : "manipulation",
        WebkitOverflowScrolling: "touch",
        overscrollBehavior: "contain",
      }}
    />
  );
}

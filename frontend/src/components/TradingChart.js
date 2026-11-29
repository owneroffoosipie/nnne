"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { createChart, CandlestickSeries, TickMarkType } from "lightweight-charts";
import { getSocket } from "@/lib/socket";
import { safeJson } from "@/lib/safeJson";
import { useTheme } from "@/context/ThemeContext";
import { chartDaysForInterval } from "@/lib/chartConfig";

const INTERVALS = [
  { key: "1", label: "1m" },
  { key: "5", label: "5m" },
  { key: "15", label: "15m" },
  { key: "60", label: "1h" },
];

const INTERVAL_SECONDS = {
  1: 60,
  5: 300,
  15: 900,
  60: 3600,
};

/** How many bars to show initially so candle bodies stay readable. */
function visibleBarCount(isMobile, immersive) {
  if (immersive) return isMobile ? 48 : 90;
  return isMobile ? 70 : 100;
}

function applyChartViewport(chart, realBars, intervalKey, isMobile, immersive = false) {
  if (!realBars.length) return;

  const last = realBars[realBars.length - 1];
  const step = INTERVAL_SECONDS[intervalKey] || 900;
  const targetBars = visibleBarCount(isMobile, immersive);
  const fromIdx = Math.max(0, realBars.length - targetBars);
  const rightPad = 4;

  chart.timeScale().applyOptions({
    barSpacing: immersive ? (isMobile ? 13 : 14) : isMobile ? 10 : 12,
    rightOffset: 8,
    lockVisibleTimeRangeOnResize: false,
    shiftVisibleRangeOnNewBar: false,
  });

  try {
    chart.timeScale().setVisibleLogicalRange({
      from: fromIdx - 0.5,
      to: realBars.length - 1 + rightPad,
    });
  } catch {
    chart.timeScale().setVisibleRange({
      from: realBars[fromIdx].time,
      to: last.time + step * rightPad,
    });
  }
}

function scheduleViewport(chart, realBars, intervalKey, isMobile, disposedRef, immersive = false) {
  const run = () => {
    if (disposedRef.current) return;
    applyChartViewport(chart, realBars, intervalKey, isMobile, immersive);
  };

  requestAnimationFrame(() => {
    requestAnimationFrame(run);
  });
  window.setTimeout(run, 150);
}

function parseChartTime(time) {
  if (time == null) return null;
  if (typeof time === "number" && Number.isFinite(time)) {
    return new Date(time * 1000);
  }
  if (typeof time === "string") {
    const d = new Date(time.includes("T") ? time : `${time}T12:00:00+05:30`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof time === "object") {
    if (typeof time.timestamp === "number") return new Date(time.timestamp * 1000);
    if (time.year != null && time.month != null && time.day != null) {
      return new Date(Date.UTC(time.year, time.month - 1, time.day));
    }
  }
  return null;
}

function formatISTDateTime(time) {
  const d = parseChartTime(time);
  if (!d) return "";
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatTickMark(time, tickMarkType) {
  const d = parseChartTime(time);
  if (!d) return null;

  const ist = { timeZone: "Asia/Kolkata" };
  switch (tickMarkType) {
    case TickMarkType.Year:
      return d.toLocaleDateString("en-IN", { ...ist, year: "2-digit" });
    case TickMarkType.Month:
      return d.toLocaleDateString("en-IN", { ...ist, month: "short" });
    case TickMarkType.DayOfMonth:
      return d.toLocaleDateString("en-IN", { ...ist, day: "numeric", month: "short" });
    case TickMarkType.Time:
      return d.toLocaleString("en-IN", {
        ...ist,
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
    case TickMarkType.TimeWithSeconds:
      return d.toLocaleString("en-IN", {
        ...ist,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      });
    default:
      return null;
  }
}

function mergeBars(existing, older) {
  const map = new Map();
  for (const b of [...older, ...existing]) {
    map.set(b.time, b);
  }
  return [...map.values()].sort((a, b) => a.time - b.time);
}

function getChartTheme(isDark) {
  if (isDark) {
    return {
      background: "#18181b",
      textColor: "#a1a1aa",
      grid: "#27272a",
      border: "#3f3f46",
    };
  }
  return {
    background: "#ffffff",
    textColor: "#3f3f46",
    grid: "#f4f4f5",
    border: "#e4e4e7",
  };
}

function applyChartTheme(chart, isDark) {
  const theme = getChartTheme(isDark);
  chart.applyOptions({
    layout: {
      background: { color: theme.background },
      textColor: theme.textColor,
    },
    grid: {
      vertLines: { color: theme.grid },
      horzLines: { color: theme.grid },
    },
    rightPriceScale: { borderColor: theme.border },
    timeScale: { borderColor: theme.border },
  });
}

function formatSessionDate(dateStr) {
  if (!dateStr) return "";
  const d = new Date(`${dateStr}T12:00:00+05:30`);
  return d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  });
}

function sessionLabelForDays(sessionsWithBars, newestDate, oldestDate, fallbackLabel) {
  if (sessionsWithBars > 1 && oldestDate && newestDate) {
    return `${formatSessionDate(oldestDate)} – ${formatSessionDate(newestDate)} · ${sessionsWithBars} trading days`;
  }
  if (sessionsWithBars === 1 && newestDate) {
    return fallbackLabel || formatSessionDate(newestDate);
  }
  return fallbackLabel || "";
}

async function fetchChartDays(fetchHistory, fetchHistoryBulk, token, interval, { onProgress } = {}) {
  const targetDays = chartDaysForInterval(interval);

  if (fetchHistoryBulk) {
    try {
      const data = await fetchHistoryBulk(token, interval);
      if (data?.bars?.length) {
        const result = {
          bars: data.bars,
          sessionLabel: data.sessionLabel || "",
          isLiveAllowed: !!data.isLiveAllowed,
          daysLoaded: data.daysLoaded || targetDays,
          targetDays,
        };
        if (onProgress) {
          onProgress({
            bars: result.bars,
            sessionLabel: result.sessionLabel,
            isLiveAllowed: result.isLiveAllowed,
            daysLoaded: result.daysLoaded,
            targetDays,
            done: true,
          });
        }
        return result;
      }
    } catch {
      // Fallback to per-session loading below.
    }
  }

  const loadedDates = new Set();
  let merged = [];
  let sessionLabel = "";
  let isLiveAllowed = false;
  let sessionsWithBars = 0;
  let newestDate = null;
  let oldestDate = null;
  let mcxBatch = null;

  const emitProgress = (done) => {
    if (!onProgress || !merged.length) return;
    const label = sessionLabelForDays(sessionsWithBars, newestDate, oldestDate, sessionLabel);
    onProgress({
      bars: merged,
      sessionLabel: label,
      isLiveAllowed,
      daysLoaded: sessionsWithBars,
      targetDays,
      done,
    });
  };

  let data = await fetchHistory(token, interval);
  sessionLabel = data.sessionLabel || "";
  isLiveAllowed = !!data.isLiveAllowed;
  if (data.mcxBatch) mcxBatch = data.mcxBatch;

  let attempts = 0;
  const maxAttempts = targetDays + 4;
  const dayCap = Number(data.maxDays) > 0 ? Math.min(targetDays, Number(data.maxDays)) : targetDays;
  const deadline = Date.now() + 45_000 + targetDays * 15_000;

  while (sessionsWithBars < dayCap && attempts < maxAttempts) {
    if (Date.now() > deadline) {
      if (merged.length) break;
      throw new Error("Chart history is taking too long. Verify Kite access token in admin settings.");
    }
    attempts += 1;

    if (data.bars?.length) {
      merged = mergeBars(merged, data.bars);
      if (data.sessionDate) {
        loadedDates.add(data.sessionDate);
        if (!newestDate) newestDate = data.sessionDate;
        oldestDate = data.sessionDate;
      }
      sessionsWithBars += 1;
      if (!sessionLabel) sessionLabel = data.sessionLabel || "";
      if (data.isLiveAllowed) isLiveAllowed = true;
      if (data.mcxBatch) mcxBatch = data.mcxBatch;
      emitProgress(false);
    }

    if (sessionsWithBars >= dayCap) break;

    const prev = data.previousSessionDate;
    if (!prev || loadedDates.has(prev)) break;

    data = await fetchHistory(token, interval, prev, mcxBatch);
    const nextDate = data.previousSessionDate;
    if (!data.bars?.length && (!nextDate || nextDate === prev)) break;
  }

  sessionLabel = sessionLabelForDays(sessionsWithBars, newestDate, oldestDate, sessionLabel);
  emitProgress(true);

  return { bars: merged, sessionLabel, isLiveAllowed, daysLoaded: sessionsWithBars, targetDays };
}

export default function TradingChart({ token, title, initialInterval = "15", isMcx = false, variant = "default" }) {
  const immersive = variant === "immersive";
  const containerRef = useRef(null);
  const chartRef = useRef(null);
  const seriesRef = useRef(null);
  const disposedRef = useRef(false);
  const barsForScaleRef = useRef([]);
  const isMcxRef = useRef(isMcx);
  const touchingRef = useRef(false);
  const { isDark, ready } = useTheme();

  const [interval, setIntervalKey] = useState(initialInterval);
  const [loading, setLoading] = useState(true);
  const [loadingMoreHistory, setLoadingMoreHistory] = useState(false);
  const [historyDays, setHistoryDays] = useState({ loaded: 0, target: 0 });
  const [error, setError] = useState("");
  const [live, setLive] = useState(false);
  const [sessionLabel, setSessionLabel] = useState("");
  const [isLiveAllowed, setIsLiveAllowed] = useState(false);

  isMcxRef.current = Boolean(isMcx);

  const chartFetch = useCallback(
    async (url, timeoutMs = 28000) => {
      const auth = localStorage.getItem("token");
      if (!auth) throw new Error("Not logged in");
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      let res;
      try {
        res = await fetch(url, { headers: { Authorization: `Bearer ${auth}` }, signal: ctrl.signal });
      } catch (e) {
        if (e?.name === "AbortError") {
          throw new Error("Chart request timed out. Check Kite API token or retry in a moment.");
        }
        throw e;
      } finally {
        clearTimeout(timer);
      }
      const data = await safeJson(res, { bars: [], error: "Request failed" });
      if (!res.ok) throw new Error(data.error || "Failed to load chart");
      return data;
    },
    []
  );

  const fetchHistoryBulk = useCallback(
    (tok, intv) => {
      let url = `/api/chart/history/bulk?token=${encodeURIComponent(tok)}&interval=${intv}`;
      if (isMcxRef.current) url += "&mcx=1";
      const days = chartDaysForInterval(intv);
      return chartFetch(url, Math.min(120_000, 35_000 + days * 8_000));
    },
    [chartFetch]
  );

  const fetchHistory = useCallback(
    async (tok, intv, sessionDate = null, mcxBatch = null) => {
      let url = `/api/chart/history?token=${encodeURIComponent(tok)}&interval=${intv}`;
      if (isMcxRef.current) url += "&mcx=1";
      if (sessionDate) url += `&sessionDate=${encodeURIComponent(sessionDate)}`;
      if (mcxBatch === 1 || mcxBatch === 2) url += `&mcxBatch=${mcxBatch}`;
      return chartFetch(url, 28000);
    },
    [chartFetch]
  );

  // Create chart once — never tear down on theme / isMcx / focus (that looked like a full refresh).
  useEffect(() => {
    if (!containerRef.current) return;

    disposedRef.current = false;
    const container = containerRef.current;
    const isMobile = typeof window !== "undefined" && window.innerWidth < 640;
    const theme = getChartTheme(Boolean(ready && isDark));

    const chart = createChart(container, {
      width: container.clientWidth || 300,
      height: Math.max(container.clientHeight || 0, 120),
      layout: {
        background: { color: theme.background },
        textColor: theme.textColor,
        fontSize: isMobile ? 11 : 12,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: theme.grid },
        horzLines: { color: theme.grid },
      },
      rightPriceScale: {
        borderColor: theme.border,
        scaleMargins: { top: 0.08, bottom: 0.04 },
        autoScale: true,
      },
      timeScale: {
        borderColor: theme.border,
        timeVisible: true,
        secondsVisible: false,
        ticksVisible: true,
        minimumHeight: isMobile ? 48 : 40,
        tickMarkMaxCharacterLength: 16,
        rightOffset: 12,
        barSpacing: isMobile ? 11 : 14,
        fixLeftEdge: false,
        fixRightEdge: false,
        lockVisibleTimeRangeOnResize: false,
        shiftVisibleRangeOnNewBar: false,
        tickMarkFormatter: (time, tickMarkType) => formatTickMark(time, tickMarkType),
      },
      crosshair: { mode: 1 },
      handleScroll: {
        horzTouchDrag: true,
        // Vertical touch drag fights mobile pull-to-refresh and feels like a page reload.
        vertTouchDrag: false,
        mouseWheel: true,
        pressedMouseMove: true,
      },
      handleScale: {
        axisPressedMouseMove: { time: true, price: true },
        axisDoubleClickReset: { time: true, price: true },
        mouseWheel: true,
        pinch: true,
      },
      localization: {
        locale: "en-IN",
        timeFormatter: formatISTDateTime,
        dateFormat: "dd MMM",
      },
    });

    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#10b981",
      downColor: "#ef4444",
      borderVisible: true,
      borderUpColor: "#10b981",
      borderDownColor: "#ef4444",
      wickUpColor: "#10b981",
      wickDownColor: "#ef4444",
    });

    chartRef.current = chart;
    seriesRef.current = series;

    const ro = new ResizeObserver(() => {
      if (!container || !chartRef.current || disposedRef.current) return;
      const w = container.clientWidth;
      const h = Math.max(container.clientHeight || 0, 120);
      if (w < 2) return; // ignore transient 0-size during layout thrash
      chartRef.current.applyOptions({ width: w, height: h });
    });
    ro.observe(container);

    // Only block pull-to-refresh while the finger is on THIS chart — never freeze the whole app.
    const onTouchMove = (e) => {
      if (!container.contains(e.target)) return;
      if (e.cancelable) e.preventDefault();
    };
    container.addEventListener("touchmove", onTouchMove, { passive: false });

    return () => {
      disposedRef.current = true;
      touchingRef.current = false;
      ro.disconnect();
      container.removeEventListener("touchmove", onTouchMove);
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount once; theme applied separately
  }, []);

  useEffect(() => {
    if (!chartRef.current || !ready) return;
    applyChartTheme(chartRef.current, isDark);
  }, [isDark, ready]);

  // Load / reload candle data without destroying the chart instance.
  // isMcx is read via ref so late MCX detection does not flash a full reload overlay.
  useEffect(() => {
    if (!token) return;

    let cancelled = false;
    const socket = getSocket();
    let subscribed = false;
    const isLiveAllowedLocal = { current: false };
    const isMobile = typeof window !== "undefined" && window.innerWidth < 640;
    const hadBars = barsForScaleRef.current.length > 0;

    const onSocketConnect = () => {
      if (cancelled || subscribed || !isLiveAllowedLocal.current) return;
      subscribed = true;
      socket.emit("chart_subscribe", { token: Number(token), interval }, () => {
        if (!cancelled) setLive(true);
      });
    };

    const subscribeLive = (allowed) => {
      if (!allowed || !socket || subscribed) return;
      isLiveAllowedLocal.current = true;
      if (socket.connected) onSocketConnect();
      else socket.once("connect", onSocketConnect);
    };

    const onBar = (payload) => {
      if (cancelled || !seriesRef.current) return;
      if (String(payload?.token) !== String(token)) return;
      if (String(payload?.interval) !== String(interval)) return;
      const bar = payload?.bar;
      if (!bar?.time) return;
      const updated = {
        time: bar.time,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
      };
      seriesRef.current.update(updated);

      const bars = barsForScaleRef.current;
      const lastIdx = bars.length - 1;
      if (lastIdx >= 0 && bars[lastIdx].time === updated.time) {
        bars[lastIdx] = { ...bars[lastIdx], ...updated };
      } else {
        bars.push(updated);
      }
    };

    if (socket) socket.on("chart_bar", onBar);

    let viewportSet = false;

    (async () => {
      // Only show blocking loader on first load / interval change — not silent isMcx flips.
      if (!hadBars) setLoading(true);
      setLoadingMoreHistory(false);
      setHistoryDays({ loaded: 0, target: chartDaysForInterval(interval) });
      setError("");
      setLive(false);
      setIsLiveAllowed(false);

      const onProgress = (partial) => {
        if (cancelled) return;
        setSessionLabel(partial.sessionLabel);
        setIsLiveAllowed(partial.isLiveAllowed);
        setHistoryDays({ loaded: partial.daysLoaded, target: partial.targetDays });
        setLoadingMoreHistory(!partial.done && partial.daysLoaded < partial.targetDays);

        if (partial.bars.length) {
          barsForScaleRef.current = [...partial.bars];
          if (seriesRef.current) seriesRef.current.setData(partial.bars);
          if (chartRef.current && !viewportSet) {
            viewportSet = true;
            scheduleViewport(chartRef.current, partial.bars, interval, isMobile, disposedRef, immersive);
          }
          setLoading(false);
          subscribeLive(partial.isLiveAllowed);
        }
      };

      try {
        const result = await fetchChartDays(fetchHistory, fetchHistoryBulk, token, interval, { onProgress });
        if (cancelled) return;

        setSessionLabel(result.sessionLabel);
        setIsLiveAllowed(result.isLiveAllowed);
        setLoadingMoreHistory(false);
        setHistoryDays({ loaded: result.daysLoaded, target: result.targetDays });

        if (result.bars.length === 0) {
          setError("No chart data available.");
          return;
        }

        barsForScaleRef.current = [...result.bars];
        if (seriesRef.current) seriesRef.current.setData(result.bars);
        if (chartRef.current && !viewportSet) {
          viewportSet = true;
          scheduleViewport(chartRef.current, result.bars, interval, isMobile, disposedRef, immersive);
        }
        subscribeLive(result.isLiveAllowed);
      } catch (e) {
        if (!cancelled) setError(e.message || "Chart failed to load");
      } finally {
        if (!cancelled) {
          setLoading(false);
          setLoadingMoreHistory(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (socket) {
        socket.off("chart_bar", onBar);
        socket.off("connect", onSocketConnect);
        socket.emit("chart_unsubscribe", { token: Number(token), interval });
      }
    };
  }, [token, interval, fetchHistory, fetchHistoryBulk, immersive]);

  const changeInterval = (key) => {
    if (key === interval) return;
    setIntervalKey(key);
  };

  const statusLabel = live
    ? "Live"
    : isLiveAllowed
      ? "Connecting"
      : sessionLabel
        ? "Market closed"
        : "Loading";

  const statusTone = live
    ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400"
    : isLiveAllowed
      ? "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-400"
      : loading
        ? "border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-border dark:bg-zinc-800/50 dark:text-muted-foreground"
        : "border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-border dark:bg-zinc-800/50 dark:text-zinc-300";

  const shellClass = immersive
    ? "flex h-full min-h-0 flex-col overflow-hidden bg-[var(--dash-bg)] dark:bg-background"
    : "flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-zinc-200 bg-card shadow-sm dark:border-border";

  const toolbar = (
    <div
      className={`flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 px-3 py-2 dark:border-zinc-800 ${
        immersive ? "bg-[var(--dash-bg)] dark:bg-background" : ""
      }`}
    >
      <div className="inline-flex rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
        {INTERVALS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => changeInterval(item.key)}
            className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-all sm:px-3 sm:text-xs ${
              interval === item.key
                ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-50"
                : "text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
        {immersive && sessionLabel ? (
          <p className="hidden min-w-0 max-w-[45%] truncate text-[10px] text-zinc-500 sm:block">{sessionLabel}</p>
        ) : null}
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusTone}`}
        >
          {live && (
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
            </span>
          )}
          {statusLabel}
        </span>
      </div>
    </div>
  );

  return (
    <div className={shellClass} style={{ overscrollBehavior: "none", touchAction: "manipulation" }}>
      {toolbar}

      {!immersive ? (
        <div className="flex items-center gap-2 border-b border-zinc-100 bg-zinc-50/80 px-3 py-2 dark:border-border dark:bg-zinc-900/40 sm:px-4">
          <span className="shrink-0 rounded-md bg-card px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-400 ring-1 ring-zinc-200 dark:ring-border sm:text-[11px]">
            Session
          </span>
          <p className="min-w-0 truncate text-xs text-zinc-600 dark:text-zinc-300 sm:text-sm">
            {sessionLabel ||
              (loadingMoreHistory && historyDays.target
                ? `Loading older sessions (${historyDays.loaded}/${historyDays.target})…`
                : `Loading last ${chartDaysForInterval(interval)} trading days…`)}
          </p>
        </div>
      ) : null}

      <div
        className={`relative min-h-0 flex-1 ${immersive ? "bg-[var(--dash-bg)] dark:bg-background" : "bg-card"}`}
        style={{ overscrollBehavior: "none", touchAction: "none" }}
      >
        {loading && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-card/90 backdrop-blur-[1px]">
            <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            <p className="text-xs font-medium text-zinc-500 dark:text-muted-foreground">
              {historyDays.target && historyDays.loaded > 0
                ? `Loading chart… (${historyDays.loaded}/${historyDays.target} days)`
                : "Loading chart data…"}
            </p>
          </div>
        )}
        {error && !loading && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-card p-6 text-center">
            <p className="text-sm font-semibold text-red-600 dark:text-red-400">{error}</p>
            <p className="text-xs text-zinc-500 dark:text-muted-foreground">Try another interval or reopen the chart.</p>
          </div>
        )}
        <div
          ref={containerRef}
          className="h-full w-full min-h-0 touch-none overscroll-none"
          style={{ touchAction: "none", overscrollBehavior: "none" }}
        />
      </div>
    </div>
  );
}

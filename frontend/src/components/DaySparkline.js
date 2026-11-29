"use client";

import { useMemo } from "react";
import { DASH_DOWN, DASH_DOWN_FILL, DASH_FLAT, DASH_UP, DASH_UP_FILL } from "@/lib/dashboardUi";

/**
 * Deterministic pseudo-random in [0, 1) from a string seed.
 * Same token → same fake sparkline (doesn't jump on re-render).
 */
function hashSeed(str) {
  let h = 2166136261;
  const s = String(str || "spark");
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a) {
  return function next() {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth up/down shaped series that matches the mock look. */
function synthesizeSparkline(seedKey, basePrice, upBias, count = 28) {
  const rnd = mulberry32(hashSeed(seedKey));
  const base =
    basePrice != null && Number.isFinite(Number(basePrice)) && Number(basePrice) > 0
      ? Number(basePrice)
      : 100 + (hashSeed(seedKey) % 900);
  const drift = upBias == null ? (rnd() > 0.42 ? 1 : -1) : upBias ? 1 : -1;
  const vol = Math.max(base * 0.0022, 0.03);
  const out = [];
  // Start opposite the drift so the arc reads clearly as up or down
  let v = base * (1 - drift * 0.012 - rnd() * 0.004);
  for (let i = 0; i < count; i += 1) {
    const t = i / (count - 1);
    const curve = Math.sin(t * Math.PI) * vol * 2.4 * drift;
    const noise = (rnd() - 0.5) * vol * 0.9;
    const trend = drift * vol * t * 3.2;
    v = Math.max(0.0001, base * (1 - drift * 0.012) + trend + curve + noise);
    out.push(v);
  }
  out[out.length - 1] = base * (1 + drift * 0.004);
  return out;
}

/** Catmull-Rom → cubic bezier path for a smooth chart stroke. */
function smoothPath(coords) {
  if (coords.length < 2) return "";
  if (coords.length === 2) {
    return `M ${coords[0][0].toFixed(1)} ${coords[0][1].toFixed(1)} L ${coords[1][0].toFixed(1)} ${coords[1][1].toFixed(1)}`;
  }
  let d = `M ${coords[0][0].toFixed(1)} ${coords[0][1].toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i += 1) {
    const p0 = coords[i === 0 ? 0 : i - 1];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[i + 2] || p2;
    const cp1x = p1[0] + (p2[0] - p0[0]) / 6;
    const cp1y = p1[1] + (p2[1] - p0[1]) / 6;
    const cp2x = p2[0] - (p3[0] - p1[0]) / 6;
    const cp2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

/**
 * Mini sparkline — magenta when up, rose when down (matches watchlist mock).
 * `trend` forces color to match the % label next to the chart.
 */
export default function DaySparkline({
  points,
  ohlc,
  ltp,
  seed,
  /** Force color: true = up/magenta, false = down/red, null = derive */
  trend = null,
  width = 88,
  height = 32,
  className = "",
  allowSynthetic = true,
}) {
  const { path, area, up } = useMemo(() => {
    const prevClose = ohlc?.close != null ? Number(ohlc.close) : null;
    const cur = ltp != null ? Number(ltp) : null;

    let series = Array.isArray(points)
      ? points.map(Number).filter((n) => Number.isFinite(n) && n > 0)
      : [];

    if (cur != null && cur > 0) {
      if (!series.length) series = [cur];
      else series = [...series.slice(0, -1), cur];
    }

    let synthetic = false;
    let forcedUp =
      trend == null ? null : !!trend;

    if (series.length < 2 && allowSynthetic) {
      const seedKey = seed || String(cur || prevClose || "x");
      let upBias = forcedUp;
      if (upBias == null && cur != null && prevClose != null && prevClose > 0) {
        upBias = cur >= prevClose;
      }
      series = synthesizeSparkline(seedKey, cur || prevClose, upBias);
      synthetic = true;
      if (forcedUp == null) forcedUp = upBias != null ? upBias : series[series.length - 1] >= series[0];
    }

    if (series.length < 2) {
      return { path: "", area: "", up: true };
    }

    const maxPts = 32;
    if (series.length > maxPts) {
      const step = (series.length - 1) / (maxPts - 1);
      const sampled = [];
      for (let i = 0; i < maxPts; i += 1) {
        sampled.push(series[Math.round(i * step)]);
      }
      series = sampled;
    }

    const hi = Math.max(...series);
    const lo = Math.min(...series);
    const span = hi - lo || Math.abs(series[series.length - 1]) * 0.002 || 1;
    const padY = 3;
    const padX = 1;

    const coords = series.map((v, i) => {
      const x = padX + (i / (series.length - 1)) * (width - padX * 2);
      const t = (v - lo) / span;
      const y = height - padY - t * (height - padY * 2);
      return [x, y];
    });

    const d = smoothPath(coords);
    const last = coords[coords.length - 1];
    const areaD = `${d} L ${last[0].toFixed(1)} ${height} L ${coords[0][0].toFixed(1)} ${height} Z`;

    const end = series[series.length - 1];
    const baseline = Number.isFinite(prevClose) && prevClose > 0 ? prevClose : series[0];
    let isUp = end >= baseline;
    if (forcedUp != null) isUp = forcedUp;
    else if (cur != null && prevClose != null && prevClose > 0) isUp = cur >= prevClose;
    else if (synthetic) isUp = end >= series[0];

    return { path: d, area: areaD, up: isUp };
  }, [points, ohlc, ltp, seed, trend, width, height, allowSynthetic]);

  if (!path) {
    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className={`w-full opacity-30 ${className}`}
        style={{ height }}
        aria-hidden
      >
        <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke={DASH_FLAT} strokeWidth="1.5" strokeDasharray="3 3" />
      </svg>
    );
  }

  const stroke = up ? DASH_UP : DASH_DOWN;
  const fill = up ? DASH_UP_FILL : DASH_DOWN_FILL;
  const gradId = `spark-${up ? "up" : "dn"}-${hashSeed(String(seed || width))}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={`w-full ${className}`}
      style={{ height }}
      aria-hidden
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradId})`} stroke="none" />
      <path
        d={path}
        fill="none"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

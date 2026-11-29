"use client";

export default function PrismBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden>
      <div className="prism-aurora-blob prism-aurora-blob--1" />
      <div className="prism-aurora-blob prism-aurora-blob--2" />
      <div className="prism-aurora-blob prism-aurora-blob--3" />
      <div className="prism-grid-floor" />
    </div>
  );
}

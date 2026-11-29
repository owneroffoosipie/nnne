"use client";

import { useEffect } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { playAuthSuccessSound } from "@/lib/authSuccessSound";
import "./auth.css";

const PARTICLES = Array.from({ length: 24 }, (_, i) => ({
  id: i,
  angle: (i / 24) * Math.PI * 2,
  dist: 48 + (i % 5) * 14,
  size: 4 + (i % 3) * 2,
  delay: 0.15 + (i % 6) * 0.03,
  color: ["#6366f1", "#8b5cf6", "#3b82f6", "#10b981", "#f59e0b"][i % 5],
}));

export default function AuthSuccessScreen({
  title = "Success!",
  message,
  primaryHref,
  primaryLabel = "Continue",
  secondaryHref = "/",
  secondaryLabel = "Back to home",
  onComplete,
  autoRedirectMs,
}) {
  useEffect(() => {
    playAuthSuccessSound();
  }, []);

  useEffect(() => {
    if (!autoRedirectMs || !onComplete) return;
    const t = window.setTimeout(onComplete, autoRedirectMs);
    return () => window.clearTimeout(t);
  }, [autoRedirectMs, onComplete]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="auth-success-screen"
    >
      <div className="auth-success-glow" aria-hidden />

      <div className="auth-success-content">
        <div className="auth-success-icon-wrap">
          {PARTICLES.map((p) => (
            <motion.span
              key={p.id}
              className="auth-success-particle"
              style={{
                width: p.size,
                height: p.size,
                background: p.color,
              }}
              initial={{ opacity: 0, scale: 0, x: 0, y: 0 }}
              animate={{
                opacity: [0, 1, 0],
                scale: [0, 1.2, 0.4],
                x: Math.cos(p.angle) * p.dist,
                y: Math.sin(p.angle) * p.dist,
              }}
              transition={{ duration: 0.75, delay: p.delay, ease: "easeOut" }}
            />
          ))}

          <motion.div
            className="auth-success-ring"
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: [0.6, 1.15, 1], opacity: 1 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          />

          <motion.svg
            viewBox="0 0 52 52"
            className="auth-success-check-svg"
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 260, damping: 18, delay: 0.12 }}
          >
            <motion.circle
              cx="26"
              cy="26"
              r="24"
              fill="none"
              stroke="#6366f1"
              strokeWidth="2.5"
              initial={{ pathLength: 0, opacity: 0.4 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.45, ease: "easeOut" }}
            />
            <motion.path
              fill="none"
              stroke="#6366f1"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M14 27l8 8 16-18"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.35, delay: 0.35, ease: "easeOut" }}
            />
          </motion.svg>
        </div>

        <motion.h2
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.45 }}
          className="auth-success-title"
        >
          {title}
        </motion.h2>

        {message && (
          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.55 }}
            className="auth-success-message"
          >
            {message}
          </motion.p>
        )}

        {(primaryHref || secondaryHref) && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.65 }}
            className="auth-success-actions"
          >
            {primaryHref && (
              <Link href={primaryHref} className="auth-success-btn auth-success-btn-primary">
                {primaryLabel}
              </Link>
            )}
            {secondaryHref && (
              <Link href={secondaryHref} className="auth-success-btn auth-success-btn-secondary">
                {secondaryLabel}
              </Link>
            )}
          </motion.div>
        )}
      </div>
    </motion.div>
  );
}

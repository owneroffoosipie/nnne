"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import { AppLogo } from "@/components/AppLogo";
import { useAppDisplayName } from "@/context/AppSettingsContext";
import { PaperTradingNotice } from "@/components/PaperTradingNotice";
import DynamicAppTitle from "@/components/DynamicAppTitle";
import { APP_VERSION } from "@/lib/appVersion";
import "./auth.css";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  backHref = "/",
  showBack = false,
  notice,
  showVersion = true,
}) {
  const displayName = useAppDisplayName();

  return (
    <div className="auth-root">
      <div className="auth-glow" aria-hidden />
      <DynamicAppTitle suffix={title} />

      {showBack ? (
        <Link href={backHref} className="auth-back" aria-label="Go back">
          <ArrowLeft className="size-5" />
        </Link>
      ) : null}

      <div className="auth-container">
        <div className="auth-brand">
          <Link href="/" className="flex flex-col items-center" aria-label="Home">
            <AppLogo size="lg" className="h-12 max-w-[200px]" />
          </Link>
          {displayName ? <span className="auth-brand-name">{displayName}</span> : null}
        </div>

        <div className="auth-heading">
          <motion.h1
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="auth-title"
          >
            {title}
          </motion.h1>
          {subtitle ? (
            <motion.p
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05 }}
              className="auth-subtitle"
            >
              {subtitle}
            </motion.p>
          ) : null}
        </div>

        {notice || <PaperTradingNotice className="auth-notice" />}

        {children}

        {footer ? <div className="auth-footer-link">{footer}</div> : null}

        {showVersion ? (
          <p className="auth-version">App version {APP_VERSION}</p>
        ) : null}
      </div>
    </div>
  );
}

export function AuthSegment({ options, value, onChange, className = "" }) {
  return (
    <div className={`auth-segment ${className}`} role="tablist" aria-label="Sign-in method">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          role="tab"
          aria-selected={value === opt.id}
          className="auth-segment-btn"
          onClick={() => onChange(opt.id)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function AuthField({
  id,
  label,
  required = false,
  type = "text",
  value,
  onChange,
  trailing,
  leading,
  prefix,
  autoComplete,
  placeholder,
  minLength,
  maxLength,
  className = "",
  hideLabel = false,
  inputMode,
}) {
  const inputProps = {
    id,
    type,
    value,
    onChange,
    autoComplete,
    placeholder,
    required,
    minLength,
    maxLength,
    inputMode,
  };

  const trailingPad = trailing ? { paddingRight: "2.75rem" } : undefined;

  return (
    <div className={`auth-field ${className}`}>
      {label && !hideLabel ? (
        <label htmlFor={id} className={`auth-label ${required ? "auth-label-required" : ""}`}>
          {label}
        </label>
      ) : null}
      {prefix ? (
        <div className="auth-input-prefix-wrap">
          <span className="auth-input-prefix">{prefix}</span>
          <input {...inputProps} className="auth-input" />
        </div>
      ) : leading ? (
        <div className="auth-input-icon-wrap">
          <span className="auth-input-leading">{leading}</span>
          <input {...inputProps} className="auth-input" style={trailingPad} />
          {trailing ? <span className="auth-input-trailing">{trailing}</span> : null}
        </div>
      ) : (
        <div className={`auth-input-wrap ${leading ? "auth-has-leading" : ""}`}>
          <input {...inputProps} className="auth-input" style={trailingPad} />
          {trailing ? <span className="auth-input-trailing">{trailing}</span> : null}
        </div>
      )}
    </div>
  );
}

export function AuthError({ message }) {
  if (!message) return null;
  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      className="auth-error"
    >
      {message}
    </motion.div>
  );
}

export function AuthSubmitButton({ loading, loadingText, children, disabled = false }) {
  return (
    <button type="submit" disabled={loading || disabled} className="auth-submit">
      {loading ? (
        <span className="inline-flex items-center justify-center gap-2">
          <motion.span
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 0.9, ease: "linear" }}
            className="size-4 rounded-full border-2 border-white border-t-transparent"
          />
          {loadingText}
        </span>
      ) : (
        children
      )}
    </button>
  );
}

export function AuthFooterLink({ href, children }) {
  return <Link href={href}>{children}</Link>;
}
"use client";

export default function GradientText({ children, className = "" }) {
  return (
    <span className={`rb-gradient-text inline-block bg-clip-text text-transparent ${className}`}>
      {children}
    </span>
  );
}

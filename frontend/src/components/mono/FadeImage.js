"use client";

import { useEffect, useRef, useState } from "react";

export default function FadeImage({ src, alt = "", className = "", fadeDelay = 0, ...props }) {
  const [isVisible, setIsVisible] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setTimeout(() => setIsVisible(true), fadeDelay);
          observer.disconnect();
        }
      },
      { threshold: 0.1, rootMargin: "50px" }
    );

    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [fadeDelay]);

  if (!src) return null;

  return (
    <div ref={ref} className="relative h-full w-full">
      <img
        src={src}
        alt={alt}
        onLoad={() => setIsLoaded(true)}
        className={`h-full w-full object-cover transition-all duration-700 ease-out ${
          isVisible && isLoaded ? "scale-100 opacity-100" : "scale-[1.02] opacity-0"
        } ${className || ""}`}
        {...props}
      />
    </div>
  );
}

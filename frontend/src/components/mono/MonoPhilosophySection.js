"use client";

import { useRef, useState } from "react";
import { useAppDisplayName } from "@/context/AppSettingsContext";
import { getWordRevealProgress, useScrollRaf, WordBlurText } from "./useScrollRaf";

const DEFAULT_TITLES = ["Trade Every Market.", "Built for Speed.", "One Wallet. All Segments."];

export default function MonoPhilosophySection({ mission }) {
  const displayName = useAppDisplayName();
  const sectionRef = useRef(null);
  const descriptionRef = useRef(null);
  const [titleProgress, setTitleProgress] = useState(0);
  const [descriptionProgress, setDescriptionProgress] = useState(0);

  const titles = mission?.title
    ? [mission.title, "Built for Speed.", "One Platform."]
    : DEFAULT_TITLES;

  const description = [mission?.body1, mission?.body2].filter(Boolean).join(" ") ||
    `We built ${displayName} so you never need five apps to follow the markets you care about. Every segment shares the same wallet, margin view, and order book.`;

  useScrollRaf(() => {
    if (!sectionRef.current) return;
    const rect = sectionRef.current.getBoundingClientRect();
    const scrollableRange = sectionRef.current.offsetHeight - window.innerHeight;
    const scrolled = -rect.top;
    const progress = Math.max(0, Math.min(1, scrolled / scrollableRange));
    setTitleProgress(progress);

    if (descriptionRef.current) {
      setDescriptionProgress(getWordRevealProgress(descriptionRef.current));
    }
  });

  return (
    <section id="philosophy" className="bg-white">
      <div ref={sectionRef} className="relative" style={{ height: "200vh" }}>
        <div className="sticky top-0 flex h-screen items-center justify-center overflow-hidden">
          <div className="relative w-full max-w-7xl px-4">
            <div className="pointer-events-none flex items-center justify-center" style={{ perspective: "1000px" }}>
              <div className="relative w-full" style={{ transformStyle: "preserve-3d", minHeight: "150px" }}>
                {titles.map((title, index) => {
                  const segmentSize = 1 / titles.length;
                  const startProgress = index * segmentSize;
                  const endProgress = (index + 1) * segmentSize;
                  const isLast = index === titles.length - 1;

                  let rotateX = 0;
                  let opacity = 0;

                  if (titleProgress >= startProgress && titleProgress < endProgress) {
                    const local = (titleProgress - startProgress) / segmentSize;
                    rotateX = 90 - local * 90;
                    opacity = local < 0.5 ? local * 2 : 1;
                  } else if (titleProgress >= endProgress && !isLast) {
                    const local = (titleProgress - endProgress) / segmentSize;
                    rotateX = -local * 90;
                    opacity = 1 - local;
                  } else if (isLast && titleProgress >= startProgress) {
                    rotateX = 0;
                    opacity = 1;
                  }

                  return (
                    <h2
                      key={index}
                      className="absolute inset-x-0 text-center text-4xl font-bold tracking-tighter text-[#0A0A0A] md:text-6xl lg:text-7xl"
                      style={{
                        transform: `rotateX(${rotateX}deg)`,
                        opacity,
                        transformOrigin: "center center",
                      }}
                    >
                      {title}
                    </h2>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div ref={descriptionRef} className="mx-auto max-w-4xl px-6 pb-24 pt-8 md:px-12 md:pb-32">
        <p className="mb-4 text-xs font-medium tracking-[0.2em] text-[#737373] uppercase">
          {mission?.eyebrow || `Why ${displayName}`}
        </p>
        <WordBlurText
          text={description}
          progress={descriptionProgress}
          className="text-2xl leading-relaxed text-[#0A0A0A] md:text-3xl lg:text-4xl"
        />
      </div>
    </section>
  );
}
